#!/usr/bin/env node
/**
 * DSH <-> WorkBuddy SuperMemory 记忆库安全迁移/合并工具（默认 --dry-run 预演）。
 *
 * 用法:
 *   node scripts/sync-dsh-workbuddy-store.mjs [--dry-run | --apply]
 *     [--from <src.json>] [--to <dst.json>] [--reverse]
 *     [--workspace <path>] [--overwrite]
 *
 * 默认方向:
 *   from: ~/.dsh/storages/supermemory.json
 *   to:   ~/.workbuddy/supermemory/store.json
 * （传 --reverse 则反转为 WorkBuddy -> DSH）
 *
 * 安全约束:
 * - 默认只读预演（--dry-run），仅显式传 --apply 才落盘；
 * - 写入前自动备份目标库；若目标为 WorkBuddy 独立库，先通知运行中的 Daemon 优雅退出避免写覆盖；
 * - 仅合并业务资产表（memories / memory_collections / memory_versions / topicsets /
 *   episodes / requirements / filemap / tool_memory），不搬迁宿主会话态（routing/hotcache/session_titles）。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const ASSET_TABLES = [
  'memories',
  'memory_collections',
  'memory_versions',
  'topicsets',
  'episodes',
  'requirements',
  'filemap',
  'tool_memory',
]

function normalizeWs(p) {
  if (!p) return ''
  let s = resolve(String(p).trim())
  if (/^[a-z]:/.test(s)) s = s[0].toUpperCase() + s.slice(1)
  return s
}

function parseArgs(argv) {
  const defaultDsh = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'storages', 'supermemory.json')
  const defaultWb = join(
    process.env.SUPERMEMORY_WB_DATA_DIR || join(homedir(), '.workbuddy', 'supermemory'),
    'store.json',
  )
  let reverse = false
  let fromPath = ''
  let toPath = ''
  let apply = false
  let overwrite = false
  let workspace = ''

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--reverse') reverse = true
    else if (arg === '--apply') apply = true
    else if (arg === '--dry-run') apply = false
    else if (arg === '--overwrite') overwrite = true
    else if (arg === '--from' && argv[i + 1]) { fromPath = argv[++i] }
    else if (arg.startsWith('--from=')) fromPath = arg.slice('--from='.length)
    else if (arg === '--to' && argv[i + 1]) { toPath = argv[++i] }
    else if (arg.startsWith('--to=')) toPath = arg.slice('--to='.length)
    else if (arg === '--workspace' && argv[i + 1]) { workspace = argv[++i] }
    else if (arg.startsWith('--workspace=')) workspace = arg.slice('--workspace='.length)
    else if (arg === '-h' || arg === '--help') {
      console.log('用法: node scripts/sync-dsh-workbuddy-store.mjs [--dry-run|--apply] [--from <path>] [--to <path>] [--reverse] [--workspace <path>] [--overwrite]')
      process.exit(0)
    }
  }

  return {
    fromPath: fromPath || (reverse ? defaultWb : defaultDsh),
    toPath: toPath || (reverse ? defaultDsh : defaultWb),
    apply,
    overwrite,
    workspace: workspace ? normalizeWs(workspace) : '',
  }
}

function readDomainJson(filePath) {
  if (!existsSync(filePath)) return null
  const raw = JSON.parse(readFileSync(filePath, 'utf8'))
  const tables = raw.tables || raw.data || {}
  return { raw, tables, containerKey: raw.tables ? 'tables' : (raw.data ? 'data' : 'tables') }
}

function rowMatchesWorkspace(row, targetWs, topicSetIds) {
  if (!targetWs) return true
  if (row && typeof row === 'object') {
    if (typeof row.workspaceKey === 'string' && row.workspaceKey) {
      return normalizeWs(row.workspaceKey) === targetWs
    }
    if (typeof row.topicSetId === 'string' && topicSetIds) {
      return topicSetIds.has(row.topicSetId)
    }
  }
  return false
}

async function stopWorkbuddyDaemonNear(targetFile) {
  const daemonInfo = join(dirname(targetFile), 'daemon.json')
  if (!existsSync(daemonInfo)) return
  try {
    const info = JSON.parse(readFileSync(daemonInfo, 'utf8'))
    if (typeof info.port === 'number' && typeof info.token === 'string') {
      await fetch(`http://127.0.0.1:${info.port}/bridge/shutdown`, {
        method: 'POST',
        headers: { 'x-sm-daemon-token': info.token },
        signal: AbortSignal.timeout(1500),
      }).catch(() => {})
      await new Promise((r) => setTimeout(r, 150))
    }
  } catch { /* ignore */ }
}

function writeJsonAtomic(filePath, value) {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now().toString(36)}`
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8')
  renameSync(tmp, filePath)
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const src = readDomainJson(opts.fromPath)
  if (!src) {
    console.error(`源记忆库不存在: ${opts.fromPath}`)
    process.exit(1)
  }

  const dst = readDomainJson(opts.toPath) ?? {
    raw: { domain: 'supermemory', version: 2, updatedAt: Date.now(), tables: {} },
    tables: {},
    containerKey: 'tables',
  }

  // Pre-collect matching topicSetIds & memoryIds for relational tables when --workspace is set
  const matchedTopicIds = new Set()
  const matchedMemoryIds = new Set()
  if (opts.workspace) {
    for (const [id, row] of Object.entries(src.tables.topicsets || {})) {
      if (rowMatchesWorkspace(row, opts.workspace, null)) matchedTopicIds.add(id)
    }
    for (const [id, row] of Object.entries(src.tables.memories || {})) {
      if (rowMatchesWorkspace(row, opts.workspace, null)) matchedMemoryIds.add(id)
    }
  }

  const stats = {}
  let totalAdded = 0
  let totalOverwritten = 0
  let totalSkipped = 0

  for (const table of ASSET_TABLES) {
    const srcRows = src.tables[table] || {}
    const dstRows = dst.tables[table] ? { ...dst.tables[table] } : {}
    let added = 0
    let overwritten = 0
    let skipped = 0

    for (const [key, row] of Object.entries(srcRows)) {
      if (opts.workspace) {
        if (table === 'memory_versions') {
          if (!matchedMemoryIds.has(row?.memoryId)) continue
        } else if (!rowMatchesWorkspace(row, opts.workspace, matchedTopicIds)) {
          continue
        }
      }
      const exists = Object.prototype.hasOwnProperty.call(dstRows, key)
      if (!exists) {
        dstRows[key] = row
        added += 1
      } else if (opts.overwrite) {
        dstRows[key] = row
        overwritten += 1
      } else {
        skipped += 1
      }
    }

    dst.tables[table] = dstRows
    stats[table] = { added, overwritten, skipped }
    totalAdded += added
    totalOverwritten += overwritten
    totalSkipped += skipped
  }

  console.log(`=== SuperMemory 记忆库同步 (${opts.apply ? 'APPLY' : 'DRY-RUN'}) ===`)
  console.log(`来源: ${opts.fromPath}`)
  console.log(`目标: ${opts.toPath}`)
  if (opts.workspace) console.log(`工作区过滤: ${opts.workspace}`)
  for (const [table, s] of Object.entries(stats)) {
    if (s.added || s.overwritten || s.skipped) {
      console.log(`  - ${table.padEnd(20)} 新增 ${s.added} | 覆盖 ${s.overwritten} | 跳过已存在 ${s.skipped}`)
    }
  }
  console.log(`汇总: 新增 ${totalAdded} 条，覆盖 ${totalOverwritten} 条，跳过 ${totalSkipped} 条`)

  if (!opts.apply) {
    console.log('（当前为只读预演，未修改目标文件；确认执行请加 --apply）')
    return
  }

  await stopWorkbuddyDaemonNear(opts.toPath)
  if (existsSync(opts.toPath)) {
    const backup = `${opts.toPath}.bak-${Date.now()}`
    copyFileSync(opts.toPath, backup)
    console.log(`已自动备份原目标库: ${backup}`)
  }

  const outObj = {
    ...dst.raw,
    domain: dst.raw.domain || 'supermemory',
    version: Math.max(2, Number(dst.raw.version || 2)),
    updatedAt: Date.now(),
    [dst.containerKey]: dst.tables,
  }
  writeJsonAtomic(opts.toPath, outObj)
  console.log(`同步完成，已写入: ${opts.toPath}`)
}

main().catch((err) => {
  console.error('SYNC FAILED:', err)
  process.exit(1)
})
