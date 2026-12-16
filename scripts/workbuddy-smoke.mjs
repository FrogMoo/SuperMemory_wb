#!/usr/bin/env node
/**
 * End-to-end smoke suite for the built WorkBuddy plugin (`dist/workbuddy-plugin/`).
 *
 * Covers Phase 1 + Phase 2 + Phase 3 + Phase 4 + parity fixes (17 checks):
 *  1. Assembled plugin shape (plugin.json inline mcpServers/hooks/commands/skills/agents, lib/*, web/*)
 *  2. MCP stdio handshake & tools/list (17 tools)
 *  3. `memory_remember` (v1 -> v2 upgrade) & `memory_history` (incl. limit)
 *  4. `memory_recall` & workspace isolation
 *  5. `memory_new_topicset`, `memory_topicsets`, `memory_status`, `memory_doctor`, `memory_organize`
 *  6. `memory_scan` & `memory_export`
 *  7. Unified capabilities: `memory_toolize` -> `.workbuddy/capabilities/*.md`, `sm_cap_doc`, `sm_cap_run` (dry-run / needs-confirm / confirm / workspace isolation)
 *  8. Hook CLI `SessionStart` (`[supermemory-plugin-prompt]`)
 *  9. Hook CLI `UserPromptSubmit` (R63 opening recall + `@topic` activation + capability index + lowercase drive + `<system-reminder>` stripping)
 * 10. Hook CLI `PostToolUse` (in-request repeat recall on tool error + dedupe)
 * 11. Hook CLI `Stop` + JSONL transcript incremental maintenance + anti-leak + cursor idempotency
 * 12. Hook CLI `SubagentStop` archiving into `dispatches` & `episodes` + idempotency
 * 13. Hook CLI `PreToolUse` optional `guard.hubReadonly` (default allow; enabled -> deny main write, allow subagent & read)
 * 14. `memory_ui` -> live standalone WebUI HTTP/API (incl. capability toggle without DSH ctx) + Hook CLI fail-open
 * 15. External LLM bridge: live settings -> OpenAI-compatible topic shape + key clearing
 * 16. FileStore persistence & clean daemon shutdown
 * 17. DSH <-> WorkBuddy store sync (dry-run / apply / idempotent)
 */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const PLUGIN_DIR = join(ROOT, 'dist', 'workbuddy-plugin')

function assertPluginShape() {
  const required = [
    '.codebuddy-plugin/plugin.json',
    '.mcp.json',
    'hooks/hooks.json',
    'skills/supermemory/SKILL.md',
    'commands/memory-status.md',
    'commands/memory-switch.md',
    'commands/memory-doctor.md',
    'commands/memory-ui.md',
    'commands/memory-export.md',
    'commands/memory-organize.md',
    'commands/memory-tools.md',
    'commands/memory-merge.md',
    'commands/memory-reqs.md',
    'commands/memory-wrap.md',
    'commands/memory-new.md',
    'commands/memory-topicsets.md',
    'commands/memory-scan.md',
    'commands/memory-help.md',
    'agents/sm-executor.md',
    'agents/sm-reviewer.md',
    'lib/daemon.js',
    'lib/mcp-server.js',
    'lib/hook-cli.js',
    'web/index.html',
    'web/app.js',
    'web/style.css',
  ]
  for (const rel of required) {
    assert.ok(existsSync(join(PLUGIN_DIR, rel)), `missing built plugin file: ${rel}`)
  }
  const manifest = JSON.parse(readFileSync(join(PLUGIN_DIR, '.codebuddy-plugin', 'plugin.json'), 'utf8'))
  assert.equal(manifest.name, 'supermemory')
  assert.equal(manifest.hooks, './hooks/hooks.json')
  assert.equal(manifest.commands, undefined, 'plugin.json omits commands so installer places concise /memory-* under ~/.workbuddy/commands/')
  assert.ok(Array.isArray(manifest.agents) && manifest.agents.length === 2, 'plugin.json must declare 2 agents')
  assert.ok(manifest.mcpServers?.supermemory, 'plugin.json must declare inline mcpServers.supermemory')
}

function runHookCli(eventName, payload, env, cwd) {
  const res = spawnSync(
    process.execPath,
    [join(PLUGIN_DIR, 'lib', 'hook-cli.js'), eventName],
    {
      cwd,
      env,
      input: JSON.stringify(payload),
      encoding: 'utf8',
      timeout: 8000,
    },
  )
  assert.equal(res.status, 0, `hook-cli ${eventName} exited ${res.status}: ${res.stderr}`)
  return JSON.parse(res.stdout)
}

function createMcpClient(env, cwd) {
  const child = spawn(process.execPath, [join(PLUGIN_DIR, 'lib', 'mcp-server.js')], {
    cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  let stderr = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { stderr += chunk })

  let buffer = ''
  let nextId = 1
  const pending = new Map()

  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    for (;;) {
      const idx = buffer.indexOf('\n')
      if (idx < 0) break
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (!line) continue
      const msg = JSON.parse(line)
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve: res } = pending.get(msg.id)
        pending.delete(msg.id)
        res(msg)
      }
    }
  })

  const request = (method, params = {}, timeoutMs = 15_000) => {
    const id = nextId++
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        rej(new Error(`MCP request ${method} timed out; stderr=${stderr}`))
      }, timeoutMs)
      pending.set(id, {
        resolve: (val) => { clearTimeout(timer); res(val) },
      })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  const notify = (method, params = {}) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n')
  }

  const callTool = async (name, args = {}) => {
    const resp = await request('tools/call', { name, arguments: args })
    assert.ok(!resp.error, `tools/call ${name} JSON-RPC error: ${JSON.stringify(resp.error)}`)
    assert.ok(!resp.result.isError, `tools/call ${name} returned isError: ${JSON.stringify(resp.result)}`)
    return JSON.parse(resp.result.content[0].text)
  }

  const close = () => new Promise((res) => {
    child.once('exit', () => res())
    child.stdin.end()
    setTimeout(() => { try { child.kill() } catch {} res() }, 1500)
  })

  return { request, notify, callTool, close, getStderr: () => stderr }
}

async function shutdownDataDirDaemon(dir) {
  try {
    const infoPath = join(dir, 'daemon.json')
    if (existsSync(infoPath)) {
      const info = JSON.parse(readFileSync(infoPath, 'utf8'))
      await fetch(`http://127.0.0.1:${info.port}/bridge/shutdown`, {
        method: 'POST',
        headers: { 'x-sm-daemon-token': info.token },
      }).catch(() => {})
      const deadline = Date.now() + 3000
      while (Date.now() < deadline && existsSync(infoPath)) {
        await new Promise((r) => setTimeout(r, 60))
      }
    }
  } catch { /* ignore */ }
}

async function main() {
  assertPluginShape()
  console.log('[1/17] plugin shape OK (hooks + 14 commands + 2 agents + skill + inline mcpServers + web)')

  const tmp = mkdtempSync(join(tmpdir(), 'sm-wb-smoke-'))
  const dataDir = join(tmp, 'data')
  const guardDataDir = join(tmp, 'guard-data')
  const wsA = join(tmp, 'ws-alpha')
  const wsB = join(tmp, 'ws-beta')
  mkdirSync(join(wsA, '.git'), { recursive: true })
  mkdirSync(wsB, { recursive: true })
  writeFileSync(join(wsA, 'README.md'), '# Alpha Project\n', 'utf8')
  writeFileSync(join(wsA, 'index.ts'), 'export const alpha = 1\n', 'utf8')

  const env = {
    ...process.env,
    SUPERMEMORY_WB_DATA_DIR: dataDir,
    SUPERMEMORY_WB_HOME: join(tmp, 'wb-home'),
    SUPERMEMORY_DAEMON_IDLE_MS: '0',
    SUPERMEMORY_NO_OPEN_BROWSER: '1',
    CODEBUDDY_PROJECT_DIR: wsA,
    CODEBUDDY_SESSION_ID: 'wb-smoke-sess-1',
  }

  const mcp = createMcpClient(env, wsA)
  try {
    // 2. Handshake + tools/list (14 tools)
    const init = await mcp.request('initialize', {
      protocolVersion: '2024-11-05',
      clientInfo: { name: 'wb-smoke', version: '1.0.0' },
    })
    assert.equal(init.result.serverInfo.name, 'supermemory')
    mcp.notify('notifications/initialized')

    const listed = await mcp.request('tools/list')
    const names = listed.result.tools.map((t) => t.name)
    for (const expected of [
      'memory_remember',
      'memory_recall',
      'memory_history',
      'memory_topicsets',
      'memory_new_topicset',
      'memory_scan',
      'memory_export',
      'memory_ui',
      'memory_status',
      'memory_doctor',
      'memory_organize',
      'memory_merge',
      'memory_reqs',
      'memory_wrap',
      'memory_toolize',
      'sm_cap_doc',
      'sm_cap_run',
    ]) {
      assert.ok(names.includes(expected), `missing tool in tools/list: ${expected}`)
    }
    assert.equal(names.length, 17)
    console.log(`[2/17] MCP handshake & tools/list OK (${names.length} tools)`)

    // 3. Remember v1 -> v2 + history
    const rem1 = await mcp.callTool('memory_remember', {
      key: 'build-cmd',
      title: 'WorkBuddy 插件构建命令约定',
      tags: ['workbuddy', 'build', 'pnpm'],
      text: '使用 pnpm build:workbuddy 组装 dist/workbuddy-plugin 产物，零 node_modules 依赖。',
    })
    assert.equal(rem1.status, 'stored')

    const rem2 = await mcp.callTool('memory_remember', {
      key: 'build-cmd',
      title: 'WorkBuddy 插件构建与安装命令约定',
      tags: ['workbuddy', 'build', 'install'],
      text: '使用 pnpm build:workbuddy 构建并用 pnpm install:workbuddy 安装到本地 WorkBuddy 桌面端。',
    })
    assert.equal(rem2.status, 'updated')
    assert.equal(rem2.version, 2)

    const hist = await mcp.callTool('memory_history', { key: 'build-cmd' })
    assert.equal(hist.currentVersion, 2)
    assert.equal(hist.versions.length, 2)
    const histLimited = await mcp.callTool('memory_history', { key: 'build-cmd', limit: 1 })
    assert.equal(histLimited.versions.length, 1, 'memory_history limit must cap returned versions')
    console.log('[3/17] memory_remember v1->v2 & memory_history OK')

    // 4. Recall + workspace isolation
    const recA = await mcp.callTool('memory_recall', { query: 'WorkBuddy 构建 安装 命令' })
    assert.ok(recA.items.length >= 1, `expected >=1 recall item in wsA, got ${JSON.stringify(recA)}`)
    assert.match(recA.items[0].text, /install:workbuddy/)

    const recB = await mcp.callTool('memory_recall', { query: 'WorkBuddy 构建 安装 命令', workspace: wsB })
    assert.equal(recB.items.length, 0, 'wsB must not see wsA memories')
    console.log('[4/17] memory_recall & workspace isolation OK')

    // 5. TopicSets + status + doctor + organize (preview)
    const createdTs = await mcp.callTool('memory_new_topicset', {
      title: 'WorkBuddy 适配研发',
      tags: ['workbuddy', 'mcp', 'hooks'],
      summary: '推进 SuperMemory 适配 WorkBuddy 桌面端插件架构。',
    })
    assert.equal(createdTs.status, 'created')

    const tsList = await mcp.callTool('memory_topicsets', { action: 'list' })
    assert.equal(tsList.total, 1)
    assert.equal(tsList.items[0].title, 'WorkBuddy 适配研发')
    const tsCross = await mcp.callTool('memory_topicsets', { topicSetId: createdTs.topicSetId, workspace: wsB })
    assert.equal(tsCross.total, 0, 'explicit topicSetId lookup must stay workspace-scoped')

    const tsOff = await mcp.callTool('memory_topicsets', { action: 'deactivate' })
    assert.equal(tsOff.status, 'ok')

    const tsOn = await mcp.callTool('memory_topicsets', { action: 'activate', topicSet: 'WorkBuddy 适配研发' })
    assert.equal(tsOn.status, 'ok')
    assert.equal(tsOn.activeTopicSetId, createdTs.topicSetId)

    const statusRes = await mcp.callTool('memory_status', {})
    assert.equal(statusRes.status, 'ok')
    assert.ok(statusRes.memories >= 1)
    assert.equal(statusRes.topicSets, 1)
    assert.equal(statusRes.activeTopicSet?.id, createdTs.topicSetId)
    assert.equal(statusRes.guardHubReadonly, false)
    assert.equal(typeof statusRes.episodes, 'number')
    assert.equal(typeof statusRes.signals, 'number')
    assert.equal(statusRes.llm.enabled, false)

    const docRes = await mcp.callTool('memory_doctor', {})
    assert.equal(docRes.status, 'ok')
    assert.equal(typeof docRes.reportText, 'string')

    const orgRes = await mcp.callTool('memory_organize', { apply: false })
    assert.equal(orgRes.status, 'ok')
    assert.equal(orgRes.mode, 'preview')

    // New parity tools: memory_merge (dry-run), memory_reqs (add/list/close), memory_wrap
    const mergeRes = await mcp.callTool('memory_merge', { apply: false })
    assert.ok(['planned', 'nothing-to-do'].includes(mergeRes.status))
    assert.equal(mergeRes.mode, 'dry-run')
    assert.match(mergeRes.reportText, /话题集合并/)

    const reqAdd = await mcp.callTool('memory_reqs', { action: 'add', text: '所有发版改动必须先跑完整双端冒烟' })
    assert.equal(reqAdd.status, 'ok')
    assert.equal(reqAdd.createdIds.length, 1)
    const reqList = await mcp.callTool('memory_reqs', { action: 'list' })
    assert.ok(reqList.items.some((r) => r.id === reqAdd.createdIds[0]))
    const reqClose = await mcp.callTool('memory_reqs', { action: 'close', id: reqAdd.createdIds[0] })
    assert.equal(reqClose.status, 'ok')
    assert.equal(reqClose.nextStatus, 'closed')

    const wrapRes = await mcp.callTool('memory_wrap', {
      summary: '已完成 WorkBuddy 插件与 DSH 对齐验证，所有门禁全绿。',
      keywords: ['workbuddy', 'parity', 'verified'],
    })
    assert.equal(wrapRes.status, 'ok')
    assert.match(wrapRes.summary, /对齐验证/)
    console.log('[5/17] topicsets, memory_status, memory_doctor & memory_organize(preview) OK')

    // 6. Scan & Export
    const scanRes = await mcp.callTool('memory_scan', {})
    assert.equal(scanRes.status, 'scanned')
    assert.ok(scanRes.total >= 2)

    const expRes = await mcp.callTool('memory_export', {})
    assert.equal(expRes.status, 'exported')
    assert.ok(existsSync(expRes.path))
    assert.match(readFileSync(expRes.path, 'utf8'), /install:workbuddy/)
    console.log('[6/17] memory_scan & memory_export OK')

    // 7. Unified capabilities: .workbuddy/capabilities/<name>.md + sm_cap_doc + sm_cap_run
    writeFileSync(
      join(wsA, 'cap-check.mjs'),
      "console.log('CAP_RUN', process.argv.slice(2).join(' '))\n",
      'utf8',
    )
    const capReg = await mcp.callTool('memory_toolize', {
      register: true,
      name: 'wb-release-check',
      title: 'WorkBuddy 发布预演检查',
      description: '在 WorkBuddy 插件构建与发布前执行统一预演检查。',
      entry: 'node cap-check.mjs',
      dryRunArg: '--dry-run',
      writeConfirm: true,
      body: '## 何时用\n每次构建 WorkBuddy 插件前执行。\n\n## 验证\n检查输出包含 CAP_RUN。',
    })
    assert.equal(capReg.status, 'registered')
    const capDocPath = join(wsA, '.workbuddy', 'capabilities', 'wb-release-check.md')
    assert.ok(existsSync(capDocPath), `capability knowledge doc must live under .workbuddy/capabilities: ${capDocPath}`)

    const docLoaded = await mcp.callTool('sm_cap_doc', { name: 'wb-release-check', section: '验证' })
    assert.equal(docLoaded.status, 'ok')
    assert.match(docLoaded.body, /CAP_RUN/)
    assert.equal(docLoaded.loadCount, 1)

    const docDenied = await mcp.callTool('sm_cap_doc', { name: 'wb-release-check', workspace: wsB })
    assert.equal(docDenied.status, 'error')

    const runDry = await mcp.callTool('sm_cap_run', { name: 'wb-release-check' })
    assert.equal(runDry.status, 'completed')
    assert.equal(runDry.dryRun, true)
    assert.match(runDry.stdout, /CAP_RUN --dry-run/)

    const runNeedsConfirm = await mcp.callTool('sm_cap_run', { name: 'wb-release-check', dryRun: false })
    assert.equal(runNeedsConfirm.status, 'needs-confirm')

    const runConfirmed = await mcp.callTool('sm_cap_run', { name: 'wb-release-check', dryRun: false, confirm: true })
    assert.equal(runConfirmed.status, 'completed')
    assert.equal(runConfirmed.dryRun, false)
    assert.match(runConfirmed.stdout, /CAP_RUN/)

    const runDeniedWs = await mcp.callTool('sm_cap_run', { name: 'wb-release-check', workspace: wsB })
    assert.equal(runDeniedWs.code, 'CAPABILITY_WORKSPACE_DENIED')

    const listedCaps = await mcp.callTool('memory_toolize', {})
    assert.equal(listedCaps.status, 'listed')
    assert.ok(listedCaps.capabilities.some((c) => c.logicalName === 'wb-release-check'))
    console.log('[7/17] unified capabilities (.workbuddy/capabilities, sm_cap_doc, sm_cap_run gates) OK')

    // 8. Hook CLI SessionStart
    const hookSessId = 'wb-hook-smoke-sess'
    const startOut = runHookCli(
      'SessionStart',
      { hook_event_name: 'SessionStart', session_id: hookSessId, cwd: wsA, source: 'startup' },
      env,
      wsA,
    )
    assert.equal(startOut.hookSpecificOutput?.hookEventName, 'SessionStart')
    assert.match(startOut.hookSpecificOutput?.additionalContext || '', /\[supermemory-plugin-prompt\]/)
    console.log('[8/17] Hook CLI SessionStart injection OK')

    // 9. Hook CLI UserPromptSubmit (opening recall + @topic + capability index + lowercase drive + <system-reminder>)
    const bigReminder = '<system-reminder data-role="user-context">'
      + 'SOUL.md: you are a guest. If BOOTSTRAP.md is present, that is your birth certificate. '.repeat(45)
      + '</system-reminder>\n'
    const wsALowerDrive = (/^[A-Z]:/.test(wsA) ? wsA[0].toLowerCase() + wsA.slice(1) : wsA).replace(/\\/g, '/')
    const promptOut = runHookCli(
      'UserPromptSubmit',
      {
        hook_event_name: 'UserPromptSubmit',
        session_id: hookSessId,
        cwd: wsALowerDrive,
        prompt: `${bigReminder}<user_query>@WorkBuddy 适配研发 请核对一下 WorkBuddy 插件构建、发布预演检查和安装命令约定</user_query>`,
      },
      env,
      wsA,
    )
    assert.equal(promptOut.hookSpecificOutput?.hookEventName, 'UserPromptSubmit')
    const promptCtx = promptOut.hookSpecificOutput?.additionalContext || ''
    assert.match(promptCtx, /\[supermemory-相关记忆\]/)
    assert.match(promptCtx, /install:workbuddy/)
    assert.match(promptCtx, /\[supermemory-相关话题\]/)
    assert.match(promptCtx, /\[supermemory-相关能力\]/)
    assert.match(promptCtx, /wb-release-check/)

    // `/memory-ui` fast path in UserPromptSubmit returns exact live WebUI URL directly
    const uiHookOut = runHookCli(
      'UserPromptSubmit',
      {
        hook_event_name: 'UserPromptSubmit',
        session_id: hookSessId,
        cwd: wsA,
        prompt: '/memory-ui',
      },
      env,
      wsA,
    )
    const uiHookCtx = uiHookOut.hookSpecificOutput?.additionalContext || ''
    assert.match(uiHookCtx, /http:\/\/127\.0\.0\.1:\d+\/supermemory\/\?/)
    console.log('[9/17] Hook CLI UserPromptSubmit opening recall + @topic + capability index + /memory-ui fast-path OK')

    // 10. Hook CLI PostToolUse (in-request repeat recall on tool error + dedupe)
    await mcp.callTool('memory_remember', {
      key: 'win-epipe-fix',
      title: 'Windows EBUSY 锁文件重试策略',
      tags: ['EBUSY', 'windows', 'rename', 'antivirus'],
      text: 'Windows 下原子写遇到 EBUSY 或 EPERM 时需要做 5 次短退避重试，避免杀毒软件短暂占用句柄。',
    })
    const postOut = runHookCli(
      'PostToolUse',
      {
        hook_event_name: 'PostToolUse',
        session_id: hookSessId,
        cwd: wsA,
        tool_name: 'Bash',
        tool_input: { command: 'node test.mjs' },
        tool_response: { isError: true, stderr: 'Error: EBUSY: resource busy or locked, rename windows antivirus' },
      },
      env,
      wsA,
    )
    assert.equal(postOut.hookSpecificOutput?.hookEventName, 'PostToolUse')
    const postCtx = postOut.hookSpecificOutput?.additionalContext || ''
    assert.match(postCtx, /\[supermemory-相关记忆补充\]/)
    assert.match(postCtx, /EBUSY/)
    assert.ok(!postCtx.includes('install:workbuddy'), 'repeat recall must dedupe already-injected opening memory')
    console.log('[10/17] Hook CLI PostToolUse in-request repeat recall + dedupe OK')

    // 11. Hook CLI Stop + JSONL transcript incremental maintenance + anti-leak + cursor idempotency
    const transcriptFile = join(tmp, 'wb-session.jsonl')
    const transcriptLines = [
      JSON.stringify({
        id: 'm1',
        type: 'message',
        role: 'user',
        cwd: wsA,
        content: [
          {
            type: 'input_text',
            text: '<system-reminder data-role="user-context">The following identity files are included in Project Context. If BOOTSTRAP.md is present, that is your birth certificate.</system-reminder>',
          },
          {
            type: 'input_text',
            text: '<user_query>请记住：线上发布前必须先通过全量冒烟测试再打标签。</user_query>',
          },
        ],
      }),
      JSON.stringify({
        id: 'm2',
        type: 'message',
        role: 'assistant',
        cwd: wsA,
        content: [{ type: 'output_text', text: '好的，已记下。' }],
      }),
    ]
    writeFileSync(transcriptFile, transcriptLines.join('\n') + '\n', 'utf8')

    const stopOut = runHookCli(
      'Stop',
      { hook_event_name: 'Stop', session_id: hookSessId, cwd: wsA, transcript_path: transcriptFile },
      env,
      wsA,
    )
    assert.deepEqual(stopOut, {})

    const daemonInfo = JSON.parse(readFileSync(join(dataDir, 'daemon.json'), 'utf8'))
    const flushResp = await fetch(`http://127.0.0.1:${daemonInfo.port}/bridge/maint/flush`, {
      method: 'POST',
      headers: { 'x-sm-daemon-token': daemonInfo.token },
    })
    assert.equal(flushResp.status, 200)

    const afterMaintRecall = await mcp.callTool('memory_recall', { query: '线上发布 冒烟测试 打标签' })
    assert.ok(afterMaintRecall.items.some((it) => it.text.includes('冒烟测试')))
    const systemLeakRecall = await mcp.callTool('memory_recall', { query: 'BOOTSTRAP.md birth certificate identity files' })
    assert.equal(systemLeakRecall.items.length, 0, 'system-reminder content must never be extracted into memories')

    const countBeforeReplay = (await mcp.callTool('memory_status', {})).memories
    runHookCli('Stop', { hook_event_name: 'Stop', session_id: hookSessId, cwd: wsA, transcript_path: transcriptFile }, env, wsA)
    await fetch(`http://127.0.0.1:${daemonInfo.port}/bridge/maint/flush`, {
      method: 'POST',
      headers: { 'x-sm-daemon-token': daemonInfo.token },
    })
    assert.equal((await mcp.callTool('memory_status', {})).memories, countBeforeReplay)

    // Auto-TopicSet creation on a fresh workspace (`wsB`) with zero pre-existing TopicSets
    const wsBTranscript = join(tmp, 'wb-wsb-session.jsonl')
    writeFileSync(
      wsBTranscript,
      JSON.stringify({
        id: 'b1',
        type: 'message',
        role: 'user',
        cwd: wsB,
        content: [{ type: 'input_text', text: '<user_query>帮我设计支付回调幂等校验与失败重试方案</user_query>' }],
      }) + '\n',
      'utf8',
    )
    runHookCli('Stop', { hook_event_name: 'Stop', session_id: 'wb-wsb-sess-1', cwd: wsB, transcript_path: wsBTranscript }, env, wsB)
    await fetch(`http://127.0.0.1:${daemonInfo.port}/bridge/maint/flush`, {
      method: 'POST',
      headers: { 'x-sm-daemon-token': daemonInfo.token },
    })
    const wsBStatus = await mcp.callTool('memory_status', { workspace: wsB })
    assert.equal(wsBStatus.topicSets, 1, 'Stop maintenance on a fresh session must auto-create 1 TopicSet')
    assert.equal(wsBStatus.activeTopicSet, null, 'D2: automatic Stop maintenance must NEVER activate a TopicSet')
    const wsBTopics = await mcp.callTool('memory_topicsets', { action: 'list', workspace: wsB })
    assert.equal(wsBTopics.items.length, 1)
    assert.match(wsBTopics.items[0].title, /支付回调幂等校验/)
    assert.ok(!String(wsBTopics.items[0].summary || '').includes('支付回调幂等校验'), 'D7: raw user prompt must not be copied into auto-created summary')
    const wrapNoActive = await mcp.callTool('memory_wrap', { workspace: wsB, summary: '不应写入其他话题集' })
    assert.equal(wrapNoActive.status, 'error', 'memory_wrap must require an explicit/active TopicSet, never fall back to the first set')

    console.log('[11/17] Hook CLI Stop incremental JSONL maintenance, anti-leak & auto-TopicSet OK')

    // 12. Hook CLI SubagentStop archiving into dispatches & episodes + idempotency
    const agentTranscript = join(tmp, 'agent-sub-1.jsonl')
    writeFileSync(
      agentTranscript,
      JSON.stringify({
        id: 'am1',
        type: 'message',
        role: 'user',
        cwd: wsA,
        content: [{ type: 'input_text', text: '<user_query>核查 WorkBuddy 构建产物的静态资源清单</user_query>' }],
      }) + '\n',
      'utf8',
    )
    const subStopOut = runHookCli(
      'SubagentStop',
      {
        hook_event_name: 'SubagentStop',
        session_id: hookSessId,
        cwd: wsA,
        agent_id: 'agent-smoke-sub-1',
        agent_type: 'sm-reviewer',
        agent_transcript_path: agentTranscript,
        last_assistant_message: '已核查完毕：dist/workbuddy-plugin 包含全部 19 个核心文件，无缺失。',
        model: 'test-model',
      },
      env,
      wsA,
    )
    assert.deepEqual(subStopOut, {})
    await fetch(`http://127.0.0.1:${daemonInfo.port}/bridge/maint/flush`, {
      method: 'POST',
      headers: { 'x-sm-daemon-token': daemonInfo.token },
    })
    // Replay SubagentStop -> must stay idempotent (still 1 archived dispatch)
    runHookCli(
      'SubagentStop',
      {
        hook_event_name: 'SubagentStop',
        session_id: hookSessId,
        cwd: wsA,
        agent_id: 'agent-smoke-sub-1',
        agent_type: 'sm-reviewer',
        agent_transcript_path: agentTranscript,
        last_assistant_message: '已核查完毕：dist/workbuddy-plugin 包含全部 19 个核心文件，无缺失。',
      },
      env,
      wsA,
    )
    await fetch(`http://127.0.0.1:${daemonInfo.port}/bridge/maint/flush`, {
      method: 'POST',
      headers: { 'x-sm-daemon-token': daemonInfo.token },
    })
    const statusAfterSub = await mcp.callTool('memory_status', {})
    assert.equal(statusAfterSub.subagentDispatches, 1)
    const storeSnapshot = JSON.parse(readFileSync(join(dataDir, 'store.json'), 'utf8'))
    assert.equal(Object.keys(storeSnapshot.tables.dispatches).length, 1)
    assert.equal(Object.keys(storeSnapshot.tables.episodes).length, 1)
    console.log('[12/17] Hook CLI SubagentStop dispatch & episode archiving + idempotency OK')

    // 13. Hook CLI PreToolUse optional hub-readonly guard (default allow vs enabled deny)
    const defaultPre = runHookCli(
      'PreToolUse',
      { hook_event_name: 'PreToolUse', session_id: hookSessId, cwd: wsA, tool_name: 'Write', tool_input: { file_path: 'a.txt' } },
      env,
      wsA,
    )
    assert.deepEqual(defaultPre, {}, 'default guard.hubReadonly=false must allow Write')

    mkdirSync(guardDataDir, { recursive: true })
    writeFileSync(join(guardDataDir, 'config.json'), JSON.stringify({ guard: { hubReadonly: true } }), 'utf8')
    const guardEnv = { ...env, SUPERMEMORY_WB_DATA_DIR: guardDataDir }
    const guardDenyMain = runHookCli(
      'PreToolUse',
      { hook_event_name: 'PreToolUse', session_id: 'guard-sess', cwd: wsA, tool_name: 'Write', tool_input: { file_path: 'a.txt' } },
      guardEnv,
      wsA,
    )
    assert.equal(guardDenyMain.hookSpecificOutput?.permissionDecision, 'deny')

    const guardDenyCap = runHookCli(
      'PreToolUse',
      { hook_event_name: 'PreToolUse', session_id: 'guard-sess', cwd: wsA, tool_name: 'mcp__supermemory__sm_cap_run', tool_input: { name: 'wb-release-check' } },
      guardEnv,
      wsA,
    )
    assert.equal(guardDenyCap.hookSpecificOutput?.permissionDecision, 'deny')

    const guardAllowSub = runHookCli(
      'PreToolUse',
      { hook_event_name: 'PreToolUse', session_id: 'guard-sess', cwd: wsA, agent_id: 'agent-exec-1', tool_name: 'Write', tool_input: { file_path: 'a.txt' } },
      guardEnv,
      wsA,
    )
    assert.deepEqual(guardAllowSub, {}, 'subagent must be allowed when guard.hubReadonly=true')

    const guardAllowRead = runHookCli(
      'PreToolUse',
      { hook_event_name: 'PreToolUse', session_id: 'guard-sess', cwd: wsA, tool_name: 'Read', tool_input: { file_path: 'README.md' } },
      guardEnv,
      wsA,
    )
    assert.deepEqual(guardAllowRead, {}, 'main session Read must be allowed when guard.hubReadonly=true')
    await shutdownDataDirDaemon(guardDataDir)
    console.log('[13/17] Hook CLI PreToolUse optional hub-readonly guard OK')

    // 14. WebUI HTTP/API (including capability status toggle without DSH ctx) + Hook CLI fail-open
    const uiRes = await mcp.callTool('memory_ui', {})
    assert.equal(uiRes.status, 'ready')
    assert.ok(uiRes.port > 0)
    assert.match(uiRes.url, /^http:\/\/127\.0\.0\.1:\d+\/supermemory\//)

    const htmlResp = await fetch(uiRes.url)
    assert.equal(htmlResp.status, 200)
    assert.match(await htmlResp.text(), /SuperMemory/i)

    const parsedUiUrl = new URL(uiRes.url)
    const token = parsedUiUrl.searchParams.get('k') || ''
    const jsResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/app.js`)
    assert.equal(jsResp.status, 200)

    const stateResp = await fetch(
      `http://127.0.0.1:${uiRes.port}/supermemory/api/state?ws=${encodeURIComponent(wsA)}`,
      { headers: { 'x-sm-key': token } },
    )
    assert.equal(stateResp.status, 200)
    const stateJson = await stateResp.json()
    assert.equal(stateJson.ok, true)
    assert.equal(stateJson.hostMode, 'workbuddy', 'standalone WorkBuddy WebUI must expose hostMode=workbuddy so hubs tab is hidden')
    assert.ok(stateJson.memories.length >= 2)
    assert.ok(stateJson.topicsets.length >= 1)
    assert.ok(stateJson.toolMemory.length >= 1, 'WebUI state must expose registered WorkBuddy capabilities')
    assert.ok(stateJson.dispatches.length >= 1, 'WebUI state must expose archived subagent dispatches')
    assert.ok(stateJson.episodes.length >= 1, 'WebUI state must expose archived subagent episodes')
    assert.ok(Array.isArray(stateJson.hubBranches) && stateJson.hubBranches.length >= 1, 'WebUI state must expose hubBranches for 分支会话 tab')

    // Branch detail (dispatch history + episodes) & full JSONL transcript via WebUI API
    const branchId = stateJson.hubBranches[0].branchSessionId
    const branchDetailResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/branch/detail`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sm-key': token },
      body: JSON.stringify({ ws: wsA, branchSessionId: branchId }),
    })
    assert.equal(branchDetailResp.status, 200)
    const branchDetailJson = await branchDetailResp.json()
    assert.equal(branchDetailJson.ok, true)
    assert.equal(branchDetailJson.dispatches.length, 1)
    assert.equal(branchDetailJson.episodes.length, 1)
    assert.equal(branchDetailJson.hasTranscript, true)

    const branchTransResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/branch/transcript`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sm-key': token },
      body: JSON.stringify({ ws: wsA, branchSessionId: branchId }),
    })
    assert.equal(branchTransResp.status, 200)
    const branchTransJson = await branchTransResp.json()
    assert.equal(branchTransJson.ok, true)
    assert.equal(branchTransJson.source, 'jsonl')
    assert.ok(branchTransJson.messages.some((m) => m.role === 'user' && m.text.includes('静态资源清单')))

    // Branch update via WebUI API (rename branch title)
    const branchUpd = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/branch/update`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sm-key': token },
      body: JSON.stringify({ ws: wsA, branchSessionId: branchId, title: '核查构建产物清单（已重命名）' }),
    })
    assert.equal(branchUpd.status, 200)
    const branchUpdJson = await branchUpd.json()
    assert.equal(branchUpdJson.ok, true)

    // Settings read/write via WebUI API (WorkBuddy Settings tab)
    const setGetResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/settings/get`, {
      headers: { 'x-sm-key': token },
    })
    assert.equal(setGetResp.status, 200)
    const setGetJson = await setGetResp.json()
    assert.equal(setGetJson.ok, true)
    assert.equal(setGetJson.settings.guard.hubReadonly, false)

    const setUpdResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/settings/update`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sm-key': token },
      body: JSON.stringify({ recall: { maxItems: 6 } }),
    })
    assert.equal(setUpdResp.status, 200)
    const setUpdJson = await setUpdResp.json()
    assert.equal(setUpdJson.ok, true)
    assert.equal(setUpdJson.settings.recall.maxItems, 6)
    assert.equal(setUpdJson.restartRequired, false)

    // Toggle capability status via WebUI API without DSH ctx
    const capId = stateJson.toolMemory[0].id
    const toggleResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/tool/status`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sm-key': token },
      body: JSON.stringify({ ws: wsA, id: capId, status: 'retired' }),
    })
    assert.equal(toggleResp.status, 200)
    assert.equal((await toggleResp.json()).ok, true)

    const failOpenOut = runHookCli(
      'UserPromptSubmit',
      { hook_event_name: 'UserPromptSubmit', session_id: 'fail-open', cwd: wsA, prompt: 'test' },
      {
        ...env,
        SUPERMEMORY_WB_DATA_DIR: join(tmp, 'nonexistent-data'),
        SUPERMEMORY_DAEMON_ENTRY: join(tmp, 'does-not-exist.js'),
      },
      wsA,
    )
    assert.deepEqual(failOpenOut, {})
    console.log('[14/17] WebUI HTTP/API (incl. capability CRUD without ctx) & Hook CLI fail-open OK')

    // 15. External LLM bridge: settings saved live -> OpenAI-compatible call for topic shape
    const wsLlm = join(tmp, 'ws-llm')
    mkdirSync(wsLlm, { recursive: true })
    let llmRequests = 0
    let llmAuth = ''
    let llmBody = null
    const llmServer = createServer((req, res) => {
      const chunks = []
      req.on('data', (chunk) => chunks.push(chunk))
      req.on('end', () => {
        llmRequests += 1
        llmAuth = String(req.headers.authorization || '')
        try { llmBody = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { llmBody = null }
        const content = JSON.stringify({
          title: 'LLM 桥接话题',
          tags: ['llm-bridge', 'smoke', 'external-model'],
          summary: '由外部 OpenAI 兼容模型生成的话题集索引。',
        })
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }))
      })
    })
    await new Promise((resolveListen) => llmServer.listen(0, '127.0.0.1', resolveListen))
    const llmPort = llmServer.address().port
    try {
      const llmSetResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/settings/update`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-sm-key': token },
        body: JSON.stringify({ llm: { enabled: true, baseUrl: `http://127.0.0.1:${llmPort}/v1`, model: 'smoke-llm', apiKey: 'smoke-secret' } }),
      })
      assert.equal(llmSetResp.status, 200)
      const llmSetJson = await llmSetResp.json()
      assert.equal(llmSetJson.ok, true)
      assert.equal(llmSetJson.settings.llm.enabled, true)
      assert.equal(llmSetJson.settings.llm.model, 'smoke-llm')
      assert.equal(llmSetJson.settings.llm.hasApiKey, true)

      const llmTs = await mcp.callTool('memory_new_topicset', { title: 'LLM 桥接话题', workspace: wsLlm })
      assert.equal(llmTs.status, 'created')
      const llmTsList = await mcp.callTool('memory_topicsets', { action: 'list', workspace: wsLlm })
      assert.equal(llmTsList.items.length, 1)
      assert.ok(llmTsList.items[0].tags.includes('llm-bridge'), 'LLM-generated tags must be persisted')
      assert.match(llmTsList.items[0].summary, /OpenAI 兼容模型/, 'LLM-generated summary must be persisted')
      assert.ok(llmRequests >= 1, 'saving llm settings must make the bridge live immediately')
      assert.equal(llmAuth, 'Bearer smoke-secret', 'configured API key must be sent as a bearer token')
      assert.equal(llmBody?.model, 'smoke-llm')

      const llmStatus = await mcp.callTool('memory_status', { workspace: wsLlm })
      assert.equal(llmStatus.llm.enabled, true)
      assert.equal(llmStatus.llm.configured, true)

      const llmOffResp = await fetch(`http://127.0.0.1:${uiRes.port}/supermemory/api/settings/update`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-sm-key': token },
        body: JSON.stringify({ llm: { enabled: false, clearApiKey: true } }),
      })
      const llmOffJson = await llmOffResp.json()
      assert.equal(llmOffJson.settings.llm.enabled, false)
      assert.equal(llmOffJson.settings.llm.hasApiKey, false, 'clearApiKey must remove the stored key')
    } finally {
      await new Promise((resolveClose) => llmServer.close(resolveClose))
    }
    console.log('[15/17] external LLM bridge (live settings, OpenAI-compatible call, key clearing) OK')

    // 15. Verify store.json persisted + clean daemon shutdown
    const storeFile = join(dataDir, 'store.json')
    assert.ok(existsSync(storeFile), 'store.json must be written to dataDir')
    const storeRaw = JSON.parse(readFileSync(storeFile, 'utf8'))
    assert.equal(storeRaw.version, 2)
    assert.ok(Object.keys(storeRaw.tables.memories).length >= 2)

    await shutdownDataDirDaemon(dataDir)
    assert.equal(existsSync(join(dataDir, 'daemon.json')), false, 'daemon.json should be cleaned on shutdown')
    assert.equal(existsSync(join(dataDir, 'daemon.lock')), false, 'daemon.lock should be cleaned on shutdown')
    console.log('[16/17] FileStore persistence & clean daemon shutdown OK')

    // 16. DSH <-> WorkBuddy store sync script (dry-run no-write + --apply + workspace filter + idempotency)
    const syncedDst = join(tmp, 'synced-store.json')
    const drySync = spawnSync(
      process.execPath,
      [join(ROOT, 'scripts', 'sync-dsh-workbuddy-store.mjs'), '--from', storeFile, '--to', syncedDst, '--workspace', wsA, '--dry-run'],
      { encoding: 'utf8' },
    )
    assert.equal(drySync.status, 0, `sync dry-run failed: ${drySync.stderr}`)
    assert.equal(existsSync(syncedDst), false, 'sync --dry-run must not write destination')

    const applySync = spawnSync(
      process.execPath,
      [join(ROOT, 'scripts', 'sync-dsh-workbuddy-store.mjs'), '--from', storeFile, '--to', syncedDst, '--workspace', wsA, '--apply'],
      { encoding: 'utf8' },
    )
    assert.equal(applySync.status, 0, `sync apply failed: ${applySync.stderr}`)
    assert.ok(existsSync(syncedDst), 'sync --apply must write destination store')
    const syncedData = JSON.parse(readFileSync(syncedDst, 'utf8'))
    assert.ok(Object.keys(syncedData.tables.memories).length >= 2)
    assert.equal(Object.keys(syncedData.tables.topicsets).length, 1)

    const replaySync = spawnSync(
      process.execPath,
      [join(ROOT, 'scripts', 'sync-dsh-workbuddy-store.mjs'), '--from', storeFile, '--to', syncedDst, '--workspace', wsA, '--apply'],
      { encoding: 'utf8' },
    )
    assert.equal(replaySync.status, 0)
    assert.match(replaySync.stdout, /新增 0 条/)
    console.log('[17/17] DSH <-> WorkBuddy store sync (dry-run / apply / idempotent) OK')
    console.log('WORKBUDDY SMOKE OK (17/17 checks passed)')
  } finally {
    await mcp.close()
    await shutdownDataDirDaemon(guardDataDir)
    await shutdownDataDirDaemon(dataDir)
    rmSync(tmp, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('WORKBUDDY SMOKE FAILED:', err)
  process.exit(1)
})
