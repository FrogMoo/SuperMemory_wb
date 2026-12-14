#!/usr/bin/env node
/**
 * 本地自检脚本：不修改 ~/.workbuddy，在临时目录验证 probe-hook / probe-mcp / report 端到端正确性。
 */
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'sm-wb-probe-selftest-'))

try {
  const probeDir = join(tmp, 'probe')
  const logFile = join(probeDir, 'events.jsonl')
  const transcriptFile = join(tmp, 'session.jsonl')
  writeFileSync(
    transcriptFile,
    JSON.stringify({ role: 'user', content: 'SM_PROBE hello', ts: Date.now() }) + '\n',
    'utf8',
  )

  const env = {
    ...process.env,
    SM_PROBE_DIR: probeDir,
    SM_PROBE_LOG: logFile,
    CODEBUDDY_PLUGIN_ROOT: __dirname,
  }

  function runHook(eventName, payload, source = 'plugin') {
    const res = spawnSync(
      process.execPath,
      [join(__dirname, 'probe-hook.mjs'), eventName, `--source=${source}`],
      { input: JSON.stringify(payload), encoding: 'utf8', env },
    )
    assert.equal(res.status, 0, `${eventName} exited with ${res.status}: ${res.stderr}`)
    return JSON.parse(res.stdout)
  }

  // 1. SessionStart
  const r1 = runHook('SessionStart', {
    hook_event_name: 'SessionStart',
    session_id: 'sess-1',
    cwd: tmp,
    source: 'startup',
  })
  assert.match(r1.hookSpecificOutput.additionalContext, /WB-PROBE-SESSION-OK\(plugin\)/)

  // 2. Normal prompt (should NOT inject)
  const rNormal = runHook('UserPromptSubmit', {
    hook_event_name: 'UserPromptSubmit',
    session_id: 'sess-1',
    cwd: tmp,
    prompt: '普通问题，不应该触发探针注入',
  })
  assert.deepEqual(rNormal, {})

  // 3. Probe prompt (should inject & activate session)
  const r2 = runHook('UserPromptSubmit', {
    hook_event_name: 'UserPromptSubmit',
    session_id: 'sess-1',
    cwd: tmp,
    prompt: 'SM_PROBE 开始检查',
  })
  assert.match(r2.hookSpecificOutput.additionalContext, /WB-PROBE-PROMPT-OK\(plugin\)/)

  // 4. PreToolUse normal vs sentinel
  const rPreNormal = runHook('PreToolUse', {
    hook_event_name: 'PreToolUse',
    session_id: 'sess-1',
    tool_name: 'Read',
    tool_input: { file_path: 'README.md' },
  })
  assert.deepEqual(rPreNormal, {})

  const rPreDeny = runHook('PreToolUse', {
    hook_event_name: 'PreToolUse',
    session_id: 'sess-1',
    tool_name: 'Read',
    tool_input: { file_path: '__SM_PROBE_DENY_SENTINEL__' },
  })
  assert.equal(rPreDeny.hookSpecificOutput.permissionDecision, 'deny')

  // 5. PostToolUse (active probe session -> should inject)
  const rPost = runHook('PostToolUse', {
    hook_event_name: 'PostToolUse',
    session_id: 'sess-1',
    tool_name: 'Glob',
    tool_input: { pattern: '*' },
    tool_response: { files: ['a.ts'] },
  })
  assert.match(rPost.hookSpecificOutput.additionalContext, /WB-PROBE-POSTTOOL-OK\(plugin\)/)

  // 6. Stop with transcript_path
  const rStop = runHook('Stop', {
    hook_event_name: 'Stop',
    session_id: 'sess-1',
    cwd: tmp,
    transcript_path: transcriptFile,
  })
  assert.deepEqual(rStop, {})

  // 7. MCP probe stdio handshake + tools/list + tools/call
  const mcpInput = [
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', clientInfo: { name: 'selftest' } } }),
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'sm_probe_ping', arguments: { note: 'hi' } } }),
  ].join('\n') + '\n'
  const mcpRes = spawnSync(process.execPath, [join(__dirname, 'probe-mcp.mjs')], {
    input: mcpInput,
    encoding: 'utf8',
    env,
  })
  assert.equal(mcpRes.status, 0, `probe-mcp failed: ${mcpRes.stderr}`)
  const mcpMsgs = mcpRes.stdout.trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(mcpMsgs.length, 3)
  assert.equal(mcpMsgs[1].result.tools[0].name, 'sm_probe_ping')
  assert.match(mcpMsgs[2].result.content[0].text, /WB-PROBE-MCP-OK/)

  // 8. Report JSON verification
  const reportOut = execFileSync(
    process.execPath,
    [join(__dirname, 'report.mjs'), `--log=${logFile}`, '--json'],
    { encoding: 'utf8', env },
  )
  const report = JSON.parse(reportOut)
  assert.equal(report.metadataObserved.hasSessionId, true)
  assert.equal(report.metadataObserved.hasCwd, true)
  assert.equal(report.metadataObserved.transcriptSample.format, 'jsonl')
  assert.equal(report.activeProbesSent.sessionStartAdditionalContext, true)
  assert.equal(report.activeProbesSent.userPromptAdditionalContext, true)
  assert.equal(report.activeProbesSent.postToolAdditionalContext, true)
  assert.equal(report.activeProbesSent.preToolDenyDecision, true)
  assert.equal(report.mcp.pingCalled, true)

  console.log('SELF-TEST OK: all hook, MCP, transcript, and report assertions passed.')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
