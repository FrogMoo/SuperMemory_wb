#!/usr/bin/env node
/**
 * 解析 ~/.workbuddy/sm-hook-probe/events.jsonl 并生成结构化能力探测报告。
 *
 * 用法:
 *   node scripts/wb-hook-probe/report.mjs [--log=<path>] [--json]
 */
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const ALL_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'UserPromptExpansion',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'Stop',
  'StopFailure',
  'SessionEnd',
  'SubagentStart',
  'SubagentStop',
  'PreCompact',
  'Notification',
  'PermissionRequest',
  'TaskCreated',
  'TaskCompleted',
]

const logArg = process.argv.find((a) => a.startsWith('--log='))
const asJson = process.argv.includes('--json')
const LOG_FILE = logArg
  ? logArg.slice('--log='.length)
  : (process.env.SM_PROBE_LOG || join(homedir(), '.workbuddy', 'sm-hook-probe', 'events.jsonl'))

if (!existsSync(LOG_FILE)) {
  console.error(`未找到探针日志文件: ${LOG_FILE}`)
  console.error('请先安装探针并在 WorkBuddy 中运行一次探针测试对话。')
  process.exit(1)
}

const lines = readFileSync(LOG_FILE, 'utf8').split(/\r?\n/).filter((l) => l.trim().length > 0)
const records = []
for (const line of lines) {
  try { records.push(JSON.parse(line)) } catch {}
}

const byEvent = new Map()
const sourcesSeen = new Set()
const envVarsSeen = new Set()
const mcpEvents = []
let transcriptSample = null
let hasSessionId = false
let hasCwd = false
let preToolDenySent = false
let postToolInjectSent = false
let userPromptInjectSent = false
let sessionStartInjectSent = false

for (const rec of records) {
  sourcesSeen.add(rec.sourceMode)
  if (rec.env && typeof rec.env === 'object') {
    for (const [k, v] of Object.entries(rec.env)) {
      if (v) envVarsSeen.add(k)
    }
  }
  if (rec.sourceMode === 'mcp') {
    mcpEvents.push(rec)
    continue
  }

  const ev = rec.effectiveEvent || rec.argEvent
  if (!byEvent.has(ev)) {
    byEvent.set(ev, {
      count: 0,
      sources: new Set(),
      payloadKeys: new Set(),
      toolNames: new Set(),
      toolOutputFields: new Set(),
      responsesSent: 0,
    })
  }
  const stat = byEvent.get(ev)
  stat.count += 1
  stat.sources.add(rec.sourceMode)
  if (Array.isArray(rec.summary?.keys)) {
    for (const k of rec.summary.keys) stat.payloadKeys.add(k)
  }
  if (rec.summary?.tool_name) stat.toolNames.add(rec.summary.tool_name)
  if (rec.summary?.tool_output_field) stat.toolOutputFields.add(rec.summary.tool_output_field)
  if (rec.summary?.session_id) hasSessionId = true
  if (rec.summary?.cwd) hasCwd = true
  if (rec.summary?.transcript && !transcriptSample) transcriptSample = rec.summary.transcript
  if (rec.responseSent) {
    stat.responsesSent += 1
    const hso = rec.responseSent.hookSpecificOutput
    if (hso?.hookEventName === 'SessionStart' && hso.additionalContext) sessionStartInjectSent = true
    if (hso?.hookEventName === 'UserPromptSubmit' && hso.additionalContext) userPromptInjectSent = true
    if (hso?.hookEventName === 'PostToolUse' && hso.additionalContext) postToolInjectSent = true
    if (hso?.hookEventName === 'PreToolUse' && hso.permissionDecision === 'deny') preToolDenySent = true
  }
}

const report = {
  logFile: LOG_FILE,
  totalRecords: records.length,
  sourcesSeen: [...sourcesSeen],
  envVarsSeen: [...envVarsSeen],
  metadataObserved: {
    hasSessionId,
    hasCwd,
    transcriptSample,
  },
  activeProbesSent: {
    sessionStartAdditionalContext: sessionStartInjectSent,
    userPromptAdditionalContext: userPromptInjectSent,
    postToolAdditionalContext: postToolInjectSent,
    preToolDenyDecision: preToolDenySent,
  },
  mcp: {
    spawned: mcpEvents.some((e) => e.argEvent === 'MCP:spawn'),
    initialized: mcpEvents.some((e) => e.argEvent === 'MCP:initialize'),
    toolsListed: mcpEvents.some((e) => e.argEvent === 'MCP:tools/list'),
    pingCalled: mcpEvents.some((e) => e.argEvent === 'MCP:tools/call' && e.toolName === 'sm_probe_ping'),
  },
  events: ALL_EVENTS.map((ev) => {
    const s = byEvent.get(ev)
    return {
      event: ev,
      fired: Boolean(s),
      count: s?.count ?? 0,
      sources: s ? [...s.sources] : [],
      payloadKeys: s ? [...s.payloadKeys] : [],
      toolNames: s ? [...s.toolNames] : [],
      toolOutputFields: s ? [...s.toolOutputFields] : [],
      responsesSent: s?.responsesSent ?? 0,
    }
  }),
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2))
  process.exit(0)
}

console.log('============================================================')
console.log('WorkBuddy Hook & MCP 能力探针报告')
console.log('============================================================')
console.log(`日志文件: ${report.logFile}（共 ${report.totalRecords} 条记录）`)
console.log(`生效来源: ${report.sourcesSeen.join(', ') || '（无）'}`)
console.log(`环境变量: ${report.envVarsSeen.join(', ') || '（无）'}`)
console.log(`关键字段: session_id=${hasSessionId ? '有' : '无'} | cwd=${hasCwd ? '有' : '无'} | transcript=${transcriptSample ? `${transcriptSample.exists} (${transcriptSample.format || 'n/a'}, lines=${transcriptSample.lineCount ?? 0})` : '无'}`)
if (transcriptSample?.sampleKeys?.length) {
  console.log(`Transcript 字段样本: ${transcriptSample.sampleKeys.join(', ')}`)
}
console.log('')
console.log('--- 1. Hook 事件触发矩阵 ---')
for (const row of report.events) {
  const status = row.fired ? `✅ 触发 ${row.count} 次 [${row.sources.join('+')}]` : '⬜ 未触发'
  const extra = row.fired
    ? ` | keys: ${row.payloadKeys.join(',') || '(empty)'}${row.toolNames.length ? ` | tools: ${row.toolNames.join(',')}` : ''}`
    : ''
  console.log(`  ${row.event.padEnd(22)} ${status}${extra}`)
}
console.log('')
console.log('--- 2. 主动语义注入 / 拦截探测（请对照 WorkBuddy 回复中的暗号二次确认）---')
console.log(`  SessionStart additionalContext 已发送:     ${sessionStartInjectSent ? '✅ 是（检查回复是否含 WB-PROBE-SESSION-OK）' : '❌ 否'}`)
console.log(`  UserPromptSubmit additionalContext 已发送: ${userPromptInjectSent ? '✅ 是（检查回复是否含 WB-PROBE-PROMPT-OK）' : '❌ 否'}`)
console.log(`  PostToolUse additionalContext 已发送:      ${postToolInjectSent ? '✅ 是（检查回复是否含 WB-PROBE-POSTTOOL-OK）' : '❌ 否'}`)
console.log(`  PreToolUse permissionDecision=deny 已发送: ${preToolDenySent ? '✅ 是（检查哨兵读取是否被拦）' : '❌ 否'}`)
console.log('')
console.log('--- 3. 插件 MCP 探针 ---')
console.log(`  spawn=${report.mcp.spawned ? '✅' : '❌'} | initialize=${report.mcp.initialized ? '✅' : '❌'} | tools/list=${report.mcp.toolsListed ? '✅' : '❌'} | sm_probe_ping=${report.mcp.pingCalled ? '✅' : '❌'}`)
