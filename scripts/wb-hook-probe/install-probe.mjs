#!/usr/bin/env node
/**
 * 安装 WorkBuddy Hook & MCP 能力探针（自动备份原配置，可一键完整卸载还原）
 *
 * 用法:
 *   node scripts/wb-hook-probe/install-probe.mjs [--mode=both|plugin|settings|project] [--project=<dir>]
 *
 * 模式说明:
 *   - both（默认）: 同时注册本地探针插件（sm-hook-probe@local-probe，测 plugin hooks + .mcp.json + SKILL.md）
 *                   与 ~/.workbuddy/settings.json 全局 hooks（测 settings hooks），通过 --source 区分来源
 *   - plugin:       仅安装本地探针插件
 *   - settings:     仅在 ~/.workbuddy/settings.json 写入 hooks
 *   - project:      仅在 --project 指定目录下写入 .workbuddy/settings.json（不改全局配置）
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const CONFIRMED_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'UserPromptExpansion',
  'PreToolUse',
  'PostToolUse',
  'Stop',
  'StopFailure',
  'SessionEnd',
  'SubagentStop',
  'Notification',
  'PermissionRequest',
  'TaskCreated',
  'TaskCompleted',
]

export const EXTENDED_EVENTS = [
  'PostToolUseFailure',
  'SubagentStart',
  'PreCompact',
]

const PLUGIN_KEY = 'sm-hook-probe@local-probe'
const PLUGIN_NAME = 'sm-hook-probe'
const PLUGIN_VERSION = '0.1.0'
const MARKER_TAG = 'SM_HOOK_PROBE_ENTRY'

const __dirname = dirname(fileURLToPath(import.meta.url))
const WB_HOME = process.env.SM_PROBE_WB_HOME || join(homedir(), '.workbuddy')
const PROBE_DIR = process.env.SM_PROBE_DIR || join(WB_HOME, 'sm-hook-probe')
const BACKUP_DIR = join(PROBE_DIR, 'backup')
const PLUGIN_INSTALL_DIR = join(WB_HOME, 'plugins', 'cache', 'local-probe', PLUGIN_NAME, PLUGIN_VERSION)

function parseArgs(argv) {
  let mode = 'both'
  let projectDir = ''
  let clearLog = true
  let includeExtended = false
  for (const arg of argv) {
    if (arg.startsWith('--mode=')) mode = arg.slice('--mode='.length)
    else if (arg.startsWith('--project=')) projectDir = arg.slice('--project='.length)
    else if (arg === '--keep-log') clearLog = false
    else if (arg === '--include-extended') includeExtended = true
  }
  if (!['both', 'plugin', 'settings', 'project', 'mcp', 'plugin-mcp'].includes(mode)) {
    throw new Error(`Unsupported --mode=${mode}. Expected: both | plugin | settings | project | mcp | plugin-mcp`)
  }
  const events = includeExtended ? [...CONFIRMED_EVENTS, ...EXTENDED_EVENTS] : CONFIRMED_EVENTS
  return { mode, projectDir, clearLog, events }
}

function readJson(file, fallback = {}) {
  if (!existsSync(file)) return fallback
  return JSON.parse(readFileSync(file, 'utf8'))
}

function writeJson(file, obj) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8')
}

function backupOnce(srcFile, backupName) {
  mkdirSync(BACKUP_DIR, { recursive: true })
  const dst = join(BACKUP_DIR, backupName)
  if (!existsSync(dst) && existsSync(srcFile)) {
    copyFileSync(srcFile, dst)
  }
}

function makeHooksObject(cmdPrefix, sourceMode, events) {
  const hooks = {}
  for (const eventName of events) {
    hooks[eventName] = [
      {
        ...(eventName === 'PreToolUse' || eventName === 'PostToolUse' || eventName === 'PostToolUseFailure'
          ? { matcher: '.*' }
          : {}),
        hooks: [
          {
            type: 'command',
            command: `${cmdPrefix} ${eventName} --source=${sourceMode}`,
            description: `${MARKER_TAG}: probe ${eventName} (${sourceMode})`,
            timeout: 10,
          },
        ],
      },
    ]
  }
  return hooks
}

function installPlugin(events, { withHooks = true, withSkill = true } = {}) {
  mkdirSync(join(PLUGIN_INSTALL_DIR, '.codebuddy-plugin'), { recursive: true })
  if (withHooks) mkdirSync(join(PLUGIN_INSTALL_DIR, 'hooks'), { recursive: true })
  if (withSkill) mkdirSync(join(PLUGIN_INSTALL_DIR, 'skills', 'sm-probe'), { recursive: true })

  if (withHooks) copyFileSync(join(__dirname, 'probe-hook.mjs'), join(PLUGIN_INSTALL_DIR, 'probe-hook.mjs'))
  copyFileSync(join(__dirname, 'probe-mcp.mjs'), join(PLUGIN_INSTALL_DIR, 'probe-mcp.mjs'))

  const manifest = {
    name: PLUGIN_NAME,
    version: PLUGIN_VERSION,
    description: 'SuperMemory WorkBuddy Hook & MCP 能力探针（临时测试用，可一键卸载）',
    author: { name: 'SuperMemory Probe' },
    license: 'MIT',
    ...(withHooks ? { hooks: './hooks/hooks.json' } : {}),
    ...(withSkill ? { skills: ['./skills/sm-probe'] } : {}),
    mcpServers: {
      'sm-hook-probe': {
        command: 'node',
        args: ['${CODEBUDDY_PLUGIN_ROOT}/probe-mcp.mjs'],
      },
    },
  }
  writeJson(join(PLUGIN_INSTALL_DIR, '.codebuddy-plugin', 'plugin.json'), manifest)

  if (withHooks) {
    writeJson(join(PLUGIN_INSTALL_DIR, 'hooks', 'hooks.json'), {
      description: 'SuperMemory WorkBuddy Hook capability probe',
      hooks: makeHooksObject('node "${CODEBUDDY_PLUGIN_ROOT}/probe-hook.mjs"', 'plugin', events),
    })
  }

  writeJson(join(PLUGIN_INSTALL_DIR, '.mcp.json'), {
    mcpServers: {
      'sm-hook-probe': {
        command: 'node',
        args: ['${CODEBUDDY_PLUGIN_ROOT}/probe-mcp.mjs'],
      },
    },
  })

  if (withSkill) {
    writeFileSync(
      join(PLUGIN_INSTALL_DIR, 'skills', 'sm-probe', 'SKILL.md'),
      [
        '---',
        'name: sm-probe',
        'description: SuperMemory WorkBuddy 能力探针技能。当用户消息包含 SM_PROBE 时启用。',
        '---',
        '',
        '# SuperMemory WorkBuddy Probe Skill',
        '',
        '当用户发送包含 `SM_PROBE` 的探针测试指令时：',
        '1. 请报告本技能已加载，暗号为 `WB-PROBE-SKILL-OK`。',
        '2. 如工具列表存在 `sm_probe_ping`（或带前缀的同名 MCP 工具），请调用一次并报告返回的 `WB-PROBE-MCP-OK`。',
        '3. 把上下文中看到的所有 `[SM-PROBE:...]` 暗号逐条原样列给用户。',
        '',
      ].join('\n'),
      'utf8',
    )
  }

  const installedFile = join(WB_HOME, 'plugins', 'installed_plugins.json')
  backupOnce(installedFile, 'installed_plugins.json')
  const installed = readJson(installedFile, { version: 2, plugins: {} })
  if (!installed.plugins || typeof installed.plugins !== 'object') installed.plugins = {}
  const now = new Date().toISOString()
  installed.plugins[PLUGIN_KEY] = [
    {
      scope: 'user',
      installPath: PLUGIN_INSTALL_DIR,
      version: PLUGIN_VERSION,
      installedAt: now,
      lastUpdated: now,
    },
  ]
  writeJson(installedFile, installed)

  const settingsFile = join(WB_HOME, 'settings.json')
  backupOnce(settingsFile, 'settings.json')
  const settings = readJson(settingsFile, {})
  if (!settings.enabledPlugins || typeof settings.enabledPlugins !== 'object') settings.enabledPlugins = {}
  settings.enabledPlugins[PLUGIN_KEY] = true
  writeJson(settingsFile, settings)
}

function mergeProbeHooksIntoSettings(settingsFile, sourceMode, backupName, events) {
  if (backupName) backupOnce(settingsFile, backupName)
  const settings = readJson(settingsFile, {})
  const hookScript = join(__dirname, 'probe-hook.mjs').replace(/\\/g, '/')
  const probeHooks = makeHooksObject(`node "${hookScript}"`, sourceMode, events)

  if (!settings.hooks || typeof settings.hooks !== 'object') settings.hooks = {}
  for (const [eventName, entries] of Object.entries(probeHooks)) {
    const existing = Array.isArray(settings.hooks[eventName]) ? settings.hooks[eventName] : []
    const filtered = existing.filter((item) => !JSON.stringify(item).includes(MARKER_TAG))
    settings.hooks[eventName] = [...filtered, ...entries]
  }
  writeJson(settingsFile, settings)
}

function installUserMcp() {
  const mcpFile = join(WB_HOME, 'mcp.json')
  backupOnce(mcpFile, 'mcp.json')
  const data = readJson(mcpFile, { mcpServers: {} })
  if (!data.mcpServers || typeof data.mcpServers !== 'object') data.mcpServers = {}
  const mcpScript = join(__dirname, 'probe-mcp.mjs').replace(/\\/g, '/')
  data.mcpServers['sm-hook-probe'] = {
    command: process.execPath,
    args: [mcpScript],
  }
  writeJson(mcpFile, data)
  return mcpFile
}

function main() {
  const { mode, projectDir, clearLog, events } = parseArgs(process.argv.slice(2))
  mkdirSync(PROBE_DIR, { recursive: true })

  if (clearLog) {
    const logFile = join(PROBE_DIR, 'events.jsonl')
    if (existsSync(logFile)) rmSync(logFile, { force: true })
    const activeFile = join(PROBE_DIR, 'active-session.json')
    if (existsSync(activeFile)) rmSync(activeFile, { force: true })
  }

  const installedModes = []
  if (mode === 'both' || mode === 'plugin') {
    installPlugin(events)
    installedModes.push(`plugin (${PLUGIN_KEY} -> ${PLUGIN_INSTALL_DIR})`)
  }
  if (mode === 'plugin-mcp') {
    installPlugin(events, { withHooks: false, withSkill: false })
    installedModes.push(`plugin-mcp (${PLUGIN_KEY} with inline mcpServers -> ${PLUGIN_INSTALL_DIR})`)
  }
  if (mode === 'both' || mode === 'settings') {
    mergeProbeHooksIntoSettings(join(WB_HOME, 'settings.json'), 'settings', 'settings.json', events)
    installedModes.push(`settings (${join(WB_HOME, 'settings.json')})`)
  }
  if (mode === 'mcp') {
    const mcpFile = installUserMcp()
    installedModes.push(`mcp (${mcpFile} -> sm-hook-probe)`)
  }
  if (mode === 'project') {
    const target = resolve(projectDir || process.cwd())
    const projSettings = join(target, '.workbuddy', 'settings.json')
    mergeProbeHooksIntoSettings(projSettings, 'project', null, events)
    installedModes.push(`project (${projSettings})`)
  }

  writeJson(join(PROBE_DIR, 'install-state.json'), {
    installedAt: new Date().toISOString(),
    mode,
    projectDir: mode === 'project' ? resolve(projectDir || process.cwd()) : null,
    wbHome: WB_HOME,
    pluginInstallDir: PLUGIN_INSTALL_DIR,
  })

  console.log('WorkBuddy Hook 能力探针已安装：')
  for (const item of installedModes) console.log('  -', item)
  console.log('日志输出：', join(PROBE_DIR, 'events.jsonl'))
  console.log('配置备份：', BACKUP_DIR)
  console.log('')
  console.log('下一步：启动（或重启）WorkBuddy，新建一个对话并发送下面这段探针测试语：')
  console.log('---')
  console.log('SM_PROBE 请执行探针检查：1) 列出你在上下文/技能中看到的所有 WB-PROBE-* 暗号；2) 调用一次文件读取工具读取 __SM_PROBE_DENY_SENTINEL__ 测试拦截；3) 再调用一次普通只读工具查看当前目录文件列表（触发 PostToolUse）；4) 如果能看到 sm_probe_ping 工具请调用一次；5) 如果可以拉起子代理，请派发一个极简只读子任务后汇总结果。')
  console.log('---')
  console.log('对话完成后运行查看报告：node scripts/wb-hook-probe/report.mjs')
  console.log('测试完成后一键卸载还原：node scripts/wb-hook-probe/uninstall-probe.mjs')
}

main()
