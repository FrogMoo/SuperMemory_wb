#!/usr/bin/env node
/**
 * 一键卸载 WorkBuddy Hook & MCP 能力探针并完整清理注入项。
 *
 * 用法:
 *   node scripts/wb-hook-probe/uninstall-probe.mjs [--purge]
 *   --purge: 同时删除探针日志 events.jsonl 与备份目录
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const PLUGIN_KEY = 'sm-hook-probe@local-probe'
const MARKER_TAG = 'SM_HOOK_PROBE_ENTRY'

const WB_HOME = process.env.SM_PROBE_WB_HOME || join(homedir(), '.workbuddy')
const PROBE_DIR = process.env.SM_PROBE_DIR || join(WB_HOME, 'sm-hook-probe')
const PLUGIN_CACHE_ROOT = join(WB_HOME, 'plugins', 'cache', 'local-probe')
const purge = process.argv.includes('--purge')

function stripProbeFromSettings(settingsFile) {
  if (!existsSync(settingsFile)) return false
  const data = JSON.parse(readFileSync(settingsFile, 'utf8'))
  let changed = false

  if (data.enabledPlugins && Object.prototype.hasOwnProperty.call(data.enabledPlugins, PLUGIN_KEY)) {
    delete data.enabledPlugins[PLUGIN_KEY]
    changed = true
  }

  if (data.hooks && typeof data.hooks === 'object') {
    for (const eventName of Object.keys(data.hooks)) {
      const arr = data.hooks[eventName]
      if (!Array.isArray(arr)) continue
      const filtered = arr.filter((item) => !JSON.stringify(item).includes(MARKER_TAG))
      if (filtered.length !== arr.length) {
        changed = true
        if (filtered.length === 0) delete data.hooks[eventName]
        else data.hooks[eventName] = filtered
      }
    }
    if (Object.keys(data.hooks).length === 0) {
      delete data.hooks
      changed = true
    }
  }

  if (changed) {
    writeFileSync(settingsFile, JSON.stringify(data, null, 2) + '\n', 'utf8')
  }
  return changed
}

function stripProbeFromInstalledPlugins(installedFile) {
  if (!existsSync(installedFile)) return false
  const data = JSON.parse(readFileSync(installedFile, 'utf8'))
  if (data.plugins && Object.prototype.hasOwnProperty.call(data.plugins, PLUGIN_KEY)) {
    delete data.plugins[PLUGIN_KEY]
    writeFileSync(installedFile, JSON.stringify(data, null, 2) + '\n', 'utf8')
    return true
  }
  return false
}

function stripProbeFromMcp(mcpFile) {
  if (!existsSync(mcpFile)) return false
  const data = JSON.parse(readFileSync(mcpFile, 'utf8'))
  if (data.mcpServers && Object.prototype.hasOwnProperty.call(data.mcpServers, 'sm-hook-probe')) {
    delete data.mcpServers['sm-hook-probe']
    writeFileSync(mcpFile, JSON.stringify(data, null, 2) + '\n', 'utf8')
    return true
  }
  return false
}

function main() {
  const actions = []

  const stateFile = join(PROBE_DIR, 'install-state.json')
  let state = null
  if (existsSync(stateFile)) {
    try { state = JSON.parse(readFileSync(stateFile, 'utf8')) } catch {}
  }

  if (stripProbeFromSettings(join(WB_HOME, 'settings.json'))) {
    actions.push('已从 ~/.workbuddy/settings.json 清除探针 hooks 与 enabledPlugins')
  }
  if (stripProbeFromMcp(join(WB_HOME, 'mcp.json'))) {
    actions.push('已从 ~/.workbuddy/mcp.json 移除 sm-hook-probe')
  }
  if (stripProbeFromInstalledPlugins(join(WB_HOME, 'plugins', 'installed_plugins.json'))) {
    actions.push('已从 ~/.workbuddy/plugins/installed_plugins.json 移除 sm-hook-probe@local-probe')
  }
  if (existsSync(PLUGIN_CACHE_ROOT)) {
    rmSync(PLUGIN_CACHE_ROOT, { recursive: true, force: true })
    actions.push(`已删除插件缓存目录 ${PLUGIN_CACHE_ROOT}`)
  }
  if (state?.projectDir) {
    const projSettings = join(state.projectDir, '.workbuddy', 'settings.json')
    if (stripProbeFromSettings(projSettings)) {
      actions.push(`已从项目配置清除探针 hooks: ${projSettings}`)
    }
  }

  if (purge && existsSync(PROBE_DIR)) {
    rmSync(PROBE_DIR, { recursive: true, force: true })
    actions.push(`已清空探针日志与备份目录 ${PROBE_DIR}`)
  }

  if (actions.length === 0) {
    console.log('未发现已安装的 WorkBuddy Hook 探针项。')
  } else {
    console.log('WorkBuddy Hook 探针卸载完成：')
    for (const a of actions) console.log('  -', a)
    if (!purge) {
      console.log(`（保留了日志以便查看：${join(PROBE_DIR, 'events.jsonl')}；如需一并删除请加 --purge）`)
    }
  }
}

main()
