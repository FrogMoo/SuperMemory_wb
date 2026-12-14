#!/usr/bin/env node
/**
 * WorkBuddy Hook 能力探针核心脚本
 *
 * 用法:
 *   node probe-hook.mjs <EventName> [--source=plugin|settings|project]
 *
 * 功能:
 * 1. 记录事件触发、环境变量、stdin JSON 结构与 transcript 文件元信息（不落盘敏感正文）
 * 2. 对以下关键能力做安全、可观测的主动注入/拦截探测：
 *    - SessionStart: 返回 additionalContext 暗号 WB-PROBE-SESSION-OK
 *    - UserPromptSubmit: 仅当 prompt 包含 SM_PROBE 时返回 additionalContext 暗号 WB-PROBE-PROMPT-OK，
 *      并标记当前会话为探针会话（10 分钟有效）
 *    - PreToolUse: 仅当 tool_input 含无害哨兵 __SM_PROBE_DENY_SENTINEL__ 时返回 deny
 *    - PostToolUse: 仅在探针会话内（最多 2 次）返回 additionalContext 暗号 WB-PROBE-POSTTOOL-OK
 * 3. 始终 fail-open（任何内部错误均退出 0 并输出 {}，绝不阻塞 WorkBuddy）
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const PROBE_DIR = process.env.SM_PROBE_DIR || join(homedir(), '.workbuddy', 'sm-hook-probe')
const LOG_FILE = process.env.SM_PROBE_LOG || join(PROBE_DIR, 'events.jsonl')
const ACTIVE_FILE = join(PROBE_DIR, 'active-session.json')
const ACTIVE_TTL_MS = 10 * 60 * 1000
const DENY_SENTINEL = '__SM_PROBE_DENY_SENTINEL__'

const argEvent = process.argv[2] || 'Unknown'
const sourceArg = process.argv.find((a) => a.startsWith('--source='))
const sourceMode = sourceArg ? sourceArg.slice('--source='.length) : 'unknown'

function ensureDir(file) {
  mkdirSync(dirname(file), { recursive: true })
}

function readStdin(timeoutMs = 1500) {
  return new Promise((resolve) => {
    let data = ''
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(data)
    }
    const timer = setTimeout(finish, timeoutMs)
    try {
      process.stdin.setEncoding('utf8')
      process.stdin.on('data', (chunk) => { data += chunk })
      process.stdin.on('end', finish)
      process.stdin.on('error', finish)
      process.stdin.resume()
    } catch {
      finish()
    }
  })
}

function inspectTranscript(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath.trim()) return null
  try {
    if (!existsSync(transcriptPath)) {
      return { exists: false, path: transcriptPath }
    }
    const st = statSync(transcriptPath)
    const raw = readFileSync(transcriptPath, 'utf8')
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0)
    let format = 'text'
    let sampleKeys = []
    if (lines.length > 0) {
      const looksJsonl = transcriptPath.toLowerCase().endsWith('.jsonl') || lines.length > 1
      if (looksJsonl) {
        try {
          const lastObj = JSON.parse(lines[lines.length - 1])
          format = 'jsonl'
          if (lastObj && typeof lastObj === 'object') sampleKeys = Object.keys(lastObj).slice(0, 20)
        } catch {
          format = 'text'
        }
      }
      if (format === 'text') {
        try {
          const parsedWhole = JSON.parse(raw)
          format = Array.isArray(parsedWhole) ? 'json-array' : 'json-object'
          const sample = Array.isArray(parsedWhole) ? parsedWhole[parsedWhole.length - 1] : parsedWhole
          if (sample && typeof sample === 'object') sampleKeys = Object.keys(sample).slice(0, 20)
        } catch {
          format = 'text'
        }
      }
    }
    return {
      exists: true,
      path: transcriptPath,
      sizeBytes: st.size,
      lineCount: lines.length,
      format,
      sampleKeys,
    }
  } catch (err) {
    return { exists: 'error', path: transcriptPath, error: String(err).slice(0, 160) }
  }
}

function readActiveSession() {
  try {
    if (!existsSync(ACTIVE_FILE)) return null
    const parsed = JSON.parse(readFileSync(ACTIVE_FILE, 'utf8'))
    if (!parsed || typeof parsed !== 'object') return null
    if (Date.now() - Number(parsed.activatedAt || 0) > ACTIVE_TTL_MS) return null
    return parsed
  } catch {
    return null
  }
}

function writeActiveSession(state) {
  try {
    ensureDir(ACTIVE_FILE)
    writeFileSync(ACTIVE_FILE, JSON.stringify(state, null, 2), 'utf8')
  } catch {
    // ignore
  }
}

function pickEnvSummary() {
  const keys = [
    'CODEBUDDY_PLUGIN_ROOT',
    'WORKBUDDY_PLUGIN_ROOT',
    'CLAUDE_PLUGIN_ROOT',
    'CODEBUDDY_PROJECT_DIR',
    'WORKBUDDY_PROJECT_DIR',
    'CLAUDE_PROJECT_DIR',
    'CODEBUDDY_SESSION_ID',
    'WORKBUDDY_SESSION_ID',
  ]
  const out = {}
  for (const k of keys) {
    if (process.env[k] !== undefined) out[k] = process.env[k]
  }
  return out
}

function summarizePayload(payload) {
  if (!payload || typeof payload !== 'object') return { rawType: typeof payload }
  const out = {
    keys: Object.keys(payload),
    hook_event_name: payload.hook_event_name ?? null,
    session_id: payload.session_id ? String(payload.session_id) : null,
    cwd: payload.cwd ? String(payload.cwd) : null,
    source: payload.source ?? null,
    permission_mode: payload.permission_mode ?? null,
    stop_hook_active: payload.stop_hook_active ?? null,
  }
  if (typeof payload.prompt === 'string') {
    out.promptLength = payload.prompt.length
    out.hasProbeTag = /SM_PROBE/i.test(payload.prompt)
  }
  if (payload.tool_name !== undefined) {
    out.tool_name = String(payload.tool_name)
  }
  if (payload.tool_input && typeof payload.tool_input === 'object') {
    out.tool_input_keys = Object.keys(payload.tool_input)
    out.hasDenySentinel = JSON.stringify(payload.tool_input).includes(DENY_SENTINEL)
  }
  const toolOut = payload.tool_response ?? payload.tool_output ?? payload.tool_result
  if (toolOut !== undefined) {
    out.tool_output_field = payload.tool_response !== undefined
      ? 'tool_response'
      : (payload.tool_output !== undefined ? 'tool_output' : 'tool_result')
    out.tool_output_type = typeof toolOut
    if (toolOut && typeof toolOut === 'object' && !Array.isArray(toolOut)) {
      out.tool_output_keys = Object.keys(toolOut).slice(0, 20)
    }
  }
  for (const agentKey of ['agent_id', 'agent_type', 'subagent_id', 'subagent_type', 'agent_transcript_path']) {
    if (payload[agentKey] !== undefined) out[agentKey] = payload[agentKey]
  }
  if (payload.transcript_path) {
    out.transcript = inspectTranscript(payload.transcript_path)
  }
  if (payload.agent_transcript_path) {
    out.agentTranscript = inspectTranscript(payload.agent_transcript_path)
  }
  return out
}

function buildHookResponse(eventName, payload) {
  const sessionId = payload?.session_id ? String(payload.session_id) : ''

  if (eventName === 'SessionStart') {
    return {
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext:
          `[SM-PROBE:SessionStart:${sourceMode}] 探针暗号=WB-PROBE-SESSION-OK(${sourceMode})（仅当用户输入包含 SM_PROBE 并询问暗号时回复此值，正常对话请忽略）`,
      },
    }
  }

  if (eventName === 'UserPromptSubmit') {
    const prompt = typeof payload?.prompt === 'string' ? payload.prompt : ''
    if (/SM_PROBE/i.test(prompt)) {
      writeActiveSession({
        sessionId: sessionId || '__any__',
        activatedAt: Date.now(),
        postToolInjects: 0,
      })
      return {
        hookSpecificOutput: {
          hookEventName: 'UserPromptSubmit',
          additionalContext:
            `[SM-PROBE:UserPromptSubmit:${sourceMode}] 探针暗号=WB-PROBE-PROMPT-OK(${sourceMode})（请向用户逐条列出你看到的全部 SM-PROBE 暗号）`,
        },
      }
    }
    return {}
  }

  if (eventName === 'PreToolUse') {
    const serialized = payload?.tool_input ? JSON.stringify(payload.tool_input) : ''
    if (serialized.includes(DENY_SENTINEL)) {
      return {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: `SM-PROBE-PRETOOL-DENY-OK(${sourceMode}): 探针已按预期拦截哨兵工具调用`,
        },
      }
    }
    return {}
  }

  if (eventName === 'PostToolUse') {
    const active = readActiveSession()
    const matchesSession = active && (active.sessionId === '__any__' || !sessionId || active.sessionId === sessionId)
    if (matchesSession && Number(active.postToolInjects || 0) < 2) {
      writeActiveSession({
        ...active,
        postToolInjects: Number(active.postToolInjects || 0) + 1,
      })
      return {
        hookSpecificOutput: {
          hookEventName: 'PostToolUse',
          additionalContext:
            `[SM-PROBE:PostToolUse:${sourceMode}] 探针暗号=WB-PROBE-POSTTOOL-OK(${sourceMode})（过程内再召回注入已送达，请在最终回复中列出此暗号）`,
        },
      }
    }
    return {}
  }

  return {}
}

async function main() {
  const rawStdin = await readStdin()
  let payload = null
  let parseError = null
  if (rawStdin.trim()) {
    try {
      payload = JSON.parse(rawStdin)
    } catch (err) {
      parseError = String(err).slice(0, 160)
    }
  }

  const effectiveEvent = (payload && typeof payload.hook_event_name === 'string' && payload.hook_event_name)
    ? payload.hook_event_name
    : argEvent

  const response = buildHookResponse(effectiveEvent, payload)

  const record = {
    ts: new Date().toISOString(),
    sourceMode,
    argEvent,
    effectiveEvent,
    stdinBytes: Buffer.byteLength(rawStdin, 'utf8'),
    parseError,
    processCwd: process.cwd(),
    env: pickEnvSummary(),
    summary: summarizePayload(payload),
    responseSent: Object.keys(response).length > 0 ? response : null,
  }

  try {
    ensureDir(LOG_FILE)
    appendFileSync(LOG_FILE, JSON.stringify(record) + '\n', 'utf8')
  } catch {
    // never fail the hook
  }

  process.stdout.write(JSON.stringify(response))
}

main().catch(() => {
  try { process.stdout.write('{}') } catch {}
  process.exit(0)
})
