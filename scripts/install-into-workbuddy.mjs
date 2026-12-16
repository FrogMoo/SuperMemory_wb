#!/usr/bin/env node
/**
 * Install (or uninstall) the assembled SuperMemory WorkBuddy plugin into the
 * local WorkBuddy Desktop profile (`~/.workbuddy/`).
 *
 * Usage:
 *   node scripts/install-into-workbuddy.mjs
 *   node scripts/install-into-workbuddy.mjs --uninstall
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_KEY = 'supermemory@local-supermemory'
const MARKETPLACE_DIR_NAME = 'local-supermemory'
const PLUGIN_NAME = 'supermemory'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const DIST_PLUGIN = join(ROOT, 'dist', 'workbuddy-plugin')
const WB_HOME = process.env.SUPERMEMORY_WB_HOME || join(homedir(), '.workbuddy')
const DATA_DIR = process.env.SUPERMEMORY_WB_DATA_DIR || join(WB_HOME, 'supermemory')
const BACKUP_DIR = join(DATA_DIR, 'backup')
const CACHE_PLUGIN_ROOT = join(WB_HOME, 'plugins', 'cache', MARKETPLACE_DIR_NAME, PLUGIN_NAME)
const USER_COMMANDS_DIR = join(WB_HOME, 'commands')
const MANAGED_COMMANDS = [
  'memory-ui.md',
  'memory-status.md',
  'memory-switch.md',
  'memory-doctor.md',
  'memory-organize.md',
  'memory-export.md',
  'memory-tools.md',
  'memory-merge.md',
  'memory-reqs.md',
  'memory-wrap.md',
  'memory-new.md',
  'memory-topicsets.md',
  'memory-scan.md',
  'memory-help.md',
]
const LEGACY_COMMANDS = [
  'sm-ui.md',
  'sm-status.md',
  'sm-switch.md',
  'sm-doctor.md',
  'sm-organize.md',
  'sm-export.md',
  'sm-tools.md',
  'supermemory-ui.md',
  'supermemory-status.md',
  'supermemory-switch.md',
  'supermemory-doctor.md',
  'supermemory-organize.md',
  'supermemory-export.md',
  'supermemory-tools.md',
]

const uninstall = process.argv.includes('--uninstall')

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback
  return JSON.parse(readFileSync(file, 'utf8'))
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8')
}

function backupOnce(srcFile, name) {
  mkdirSync(BACKUP_DIR, { recursive: true })
  const dst = join(BACKUP_DIR, name)
  if (!existsSync(dst) && existsSync(srcFile)) {
    copyFileSync(srcFile, dst)
  }
}

async function stopRunningDaemon() {
  const daemonInfoPath = join(DATA_DIR, 'daemon.json')
  if (!existsSync(daemonInfoPath)) return
  try {
    const info = JSON.parse(readFileSync(daemonInfoPath, 'utf8'))
    if (typeof info.port === 'number' && typeof info.token === 'string') {
      await fetch(`http://127.0.0.1:${info.port}/bridge/shutdown`, {
        method: 'POST',
        headers: { 'x-sm-daemon-token': info.token },
        signal: AbortSignal.timeout(1500),
      }).catch(() => {})
    }
  } catch { /* ignore */ }
}

async function runUninstall() {
  await stopRunningDaemon()

  const settingsFile = join(WB_HOME, 'settings.json')
  if (existsSync(settingsFile)) {
    const settings = readJson(settingsFile, {})
    if (settings.enabledPlugins && Object.prototype.hasOwnProperty.call(settings.enabledPlugins, PLUGIN_KEY)) {
      delete settings.enabledPlugins[PLUGIN_KEY]
      writeJson(settingsFile, settings)
    }
  }

  const installedFile = join(WB_HOME, 'plugins', 'installed_plugins.json')
  if (existsSync(installedFile)) {
    const installed = readJson(installedFile, { version: 2, plugins: {} })
    if (installed.plugins && Object.prototype.hasOwnProperty.call(installed.plugins, PLUGIN_KEY)) {
      delete installed.plugins[PLUGIN_KEY]
      writeJson(installedFile, installed)
    }
  }

  const mktCacheDir = join(WB_HOME, 'plugins', 'cache', MARKETPLACE_DIR_NAME)
  if (existsSync(mktCacheDir)) {
    rmSync(mktCacheDir, { recursive: true, force: true })
  }

  for (const file of [...MANAGED_COMMANDS, ...LEGACY_COMMANDS]) {
    const cmdPath = join(USER_COMMANDS_DIR, file)
    if (existsSync(cmdPath)) {
      rmSync(cmdPath, { force: true })
    }
  }

  console.log(`已从 WorkBuddy 卸载 ${PLUGIN_KEY} 及快捷指令（记忆数据保留于 ${DATA_DIR}）。`)
}

async function runInstall() {
  const manifestPath = join(DIST_PLUGIN, '.codebuddy-plugin', 'plugin.json')
  if (!existsSync(manifestPath)) {
    console.error(`未找到构建产物: ${manifestPath}`)
    console.error('请先执行: pnpm build:workbuddy')
    process.exit(1)
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const version = String(manifest.version || '1.8.0')
  const installDir = join(CACHE_PLUGIN_ROOT, version)

  await stopRunningDaemon()

  if (existsSync(CACHE_PLUGIN_ROOT)) {
    rmSync(CACHE_PLUGIN_ROOT, { recursive: true, force: true })
  }
  mkdirSync(installDir, { recursive: true })
  cpSync(DIST_PLUGIN, installDir, {
    recursive: true,
    force: true,
    // WorkBuddy prefixes plugin-bundled commands with `<mkt>:<plugin>:<name>:<cmd>`
    // (e.g. `/local-supermemory:supermemory:supermemory:...`). Exclude `commands/`
    // from the plugin cache and install concise `memory-*.md` user commands
    // directly under `~/.workbuddy/commands/` so they show cleanly as `/memory-ui`, etc.
    filter: (src) => resolve(src) !== resolve(DIST_PLUGIN, 'commands'),
  })

  for (const file of LEGACY_COMMANDS) {
    const legacyPath = join(USER_COMMANDS_DIR, file)
    if (existsSync(legacyPath)) {
      rmSync(legacyPath, { force: true })
    }
  }

  const srcCommandsDir = join(DIST_PLUGIN, 'commands')
  if (existsSync(srcCommandsDir)) {
    mkdirSync(USER_COMMANDS_DIR, { recursive: true })
    for (const entry of readdirSync(srcCommandsDir)) {
      if (entry.endsWith('.md')) {
        copyFileSync(join(srcCommandsDir, entry), join(USER_COMMANDS_DIR, entry))
      }
    }
  }

  const installedFile = join(WB_HOME, 'plugins', 'installed_plugins.json')
  backupOnce(installedFile, 'installed_plugins.json')
  const installed = readJson(installedFile, { version: 2, plugins: {} })
  if (!installed.plugins || typeof installed.plugins !== 'object') installed.plugins = {}
  const now = new Date().toISOString()
  installed.plugins[PLUGIN_KEY] = [
    {
      scope: 'user',
      installPath: installDir,
      version,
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

  console.log(`SuperMemory WorkBuddy 插件 v${version} 已安装：`)
  console.log(`  - 插件标识: ${PLUGIN_KEY}`)
  console.log(`  - 安装目录: ${installDir}`)
  console.log(`  - 快捷指令: ${USER_COMMANDS_DIR} (${MANAGED_COMMANDS.map((f) => '/' + f.replace(/\.md$/, '')).join(', ')})`)
  console.log(`  - 独立记忆库: ${join(DATA_DIR, 'store.json')}`)
  console.log('请重启 WorkBuddy 桌面端并新建对话生效（卸载可执行: node scripts/install-into-workbuddy.mjs --uninstall）。')
}

if (uninstall) {
  await runUninstall()
} else {
  await runInstall()
}
