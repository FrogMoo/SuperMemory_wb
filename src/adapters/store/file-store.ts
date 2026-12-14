/**
 * Standalone file-backed Store adapter for non-DSH hosts (WorkBuddy).
 *
 * Implements the exact 19-table `Store` interface (`src/store.ts`) using the
 * same zod v2 schemas (`src/schema.ts`), serialized atomic JSON writes, and
 * v1/v2 media compatibility. Zero dependency on `@deepseek-ai/dsh-storage-domain`.
 * @module supermemory/adapters/store/file-store
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import * as z from 'zod'
import {
  buildSchemas,
  setZodModule,
  type Dispatch,
  type Episode,
  type FileMapEntry,
  type Hotcache,
  type HubPolicy,
  type HubSession,
  type Memory,
  type MemoryCollection,
  type MemoryVersion,
  type Meta,
  type ModelDefaults,
  type OutboxItem,
  type Question,
  type Requirement,
  type Routing,
  type SessionTitleRow,
  type Signal,
  type ToolMemory,
  type TopicSet,
} from '../../schema.ts'
import type { Store, Table } from '../../store.ts'

export interface FileStoreLogger {
  info: (msg: string) => void
  warn: (msg: string) => void
}

interface TableSchemaLike {
  parse(input: unknown): unknown
}

interface PersistedDomainFile {
  domain?: string
  version?: number
  updatedAt?: number
  tables?: Record<string, Record<string, unknown>>
  /** Compatibility fallback for DSH storage-domain JSON layouts. */
  data?: Record<string, Record<string, unknown>>
}

const TABLE_NAMES = [
  'topicsets',
  'memories',
  'memory_collections',
  'memory_versions',
  'episodes',
  'requirements',
  'filemap',
  'tool_memory',
  'signals',
  'dispatches',
  'questions',
  'outbox',
  'routing',
  'hotcache',
  'meta',
  'hub_sessions',
  'hub_policies',
  'model_defaults',
  'session_titles',
] as const

type TableName = (typeof TABLE_NAMES)[number]

/**
 * Atomic file write with brief Windows rename retry (`EPERM`/`EBUSY` can occur
 * transiently when antivirus/indexer briefly holds a handle).
 */
function writeFileAtomicSync(filePath: string, content: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  writeFileSync(tmp, content, 'utf8')
  let lastErr: unknown
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      renameSync(tmp, filePath)
      return
    } catch (err) {
      lastErr = err
      const code = (err as { code?: string } | null)?.code
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') break
      // Synchronous short spin (5–20ms) only on transient Windows rename lock.
      const until = Date.now() + 10 * (attempt + 1)
      while (Date.now() < until) { /* wait */ }
    }
  }
  try { unlinkSync(tmp) } catch { /* ignore */ }
  throw lastErr
}

function cloneValue<T>(value: T): T {
  return structuredClone(value)
}

export interface FileStore extends Store {
  readonly filePath: string
  /** Flush all queued writes to disk. */
  flush(): Promise<void>
}

/**
 * Open (or create) a standalone JSON-backed SuperMemory Store at `filePath`.
 * Accepts both v1 and v2 media (matching `compatibleVersions: [1]`).
 */
export async function openFileStore(
  filePath: string,
  logger: FileStoreLogger = { info: () => {}, warn: () => {} },
): Promise<FileStore> {
  setZodModule(z)
  const schemas = await buildSchemas()
  const schemaByTable: Record<TableName, TableSchemaLike> = {
    topicsets: schemas.topicsets,
    memories: schemas.memories,
    memory_collections: schemas.memory_collections,
    memory_versions: schemas.memory_versions,
    episodes: schemas.episodes,
    requirements: schemas.requirements,
    filemap: schemas.filemap,
    tool_memory: schemas.tool_memory,
    signals: schemas.signals,
    dispatches: schemas.dispatches,
    questions: schemas.questions,
    outbox: schemas.outbox,
    routing: schemas.routing,
    hotcache: schemas.hotcache,
    meta: schemas.meta,
    hub_sessions: schemas.hub_sessions,
    hub_policies: schemas.hub_policies,
    model_defaults: schemas.model_defaults,
    session_titles: schemas.session_titles,
  }

  const maps = new Map<TableName, Map<string, unknown>>()
  for (const name of TABLE_NAMES) maps.set(name, new Map())

  if (existsSync(filePath)) {
    const rawText = readFileSync(filePath, 'utf8').trim()
    if (rawText) {
      const parsed = JSON.parse(rawText) as PersistedDomainFile
      const version = parsed.version ?? 2
      if (version !== 1 && version !== 2) {
        throw new Error(`supermemory file-store version-mismatch: expected 1 or 2, got ${String(version)}`)
      }
      const rawTables = parsed.tables ?? parsed.data ?? {}
      for (const name of TABLE_NAMES) {
        const rawRows = rawTables[name]
        if (!rawRows || typeof rawRows !== 'object') continue
        const map = maps.get(name)!
        const schema = schemaByTable[name]
        for (const [key, row] of Object.entries(rawRows)) {
          try {
            map.set(key, schema.parse(row))
          } catch (err) {
            logger.warn(`supermemory: skipped invalid row ${name}/${key}: ${String(err).slice(0, 160)}`)
          }
        }
      }
    }
  }

  let closed = false
  let writeChain: Promise<void> = Promise.resolve()

  const serialize = (): string => {
    const tables: Record<string, Record<string, unknown>> = {}
    for (const name of TABLE_NAMES) {
      const entries: Record<string, unknown> = {}
      for (const [key, val] of maps.get(name)!.entries()) {
        entries[key] = val
      }
      tables[name] = entries
    }
    return JSON.stringify({
      domain: 'supermemory',
      version: 2,
      updatedAt: Date.now(),
      tables,
    }, null, 2) + '\n'
  }

  const persist = (): Promise<void> => {
    if (closed) return Promise.reject(new Error('supermemory file-store is closed'))
    const task = writeChain.then(() => {
      writeFileAtomicSync(filePath, serialize())
    })
    // Keep the chain alive even if one write fails so subsequent ops are not poisoned.
    writeChain = task.catch(() => {})
    return task
  }

  const makeTable = <V>(name: TableName): Table<V> => {
    const map = maps.get(name)!
    const schema = schemaByTable[name]
    return {
      get(key: string): V | undefined {
        const hit = map.get(key)
        return hit === undefined ? undefined : cloneValue(hit as V)
      },
      *entries(): IterableIterator<[string, V]> {
        for (const [k, v] of map.entries()) {
          yield [k, cloneValue(v as V)]
        }
      },
      keys(): IterableIterator<string> {
        return map.keys()
      },
      get size(): number {
        return map.size
      },
      async put(key: string, value: V): Promise<void> {
        const validated = schema.parse(value)
        map.set(key, cloneValue(validated))
        await persist()
      },
      async update(key: string, fn: (value: V) => V): Promise<void> {
        const current = map.get(key)
        if (current === undefined) {
          throw new Error(`supermemory file-store: key not found in ${name}: ${key}`)
        }
        const next = fn(cloneValue(current as V))
        const validated = schema.parse(next)
        map.set(key, cloneValue(validated))
        await persist()
      },
      async delete(key: string): Promise<boolean> {
        const existed = map.delete(key)
        if (existed) await persist()
        return existed
      },
      async deleteMany(keys: readonly string[]): Promise<number> {
        let count = 0
        for (const key of keys) {
          if (map.delete(key)) count += 1
        }
        if (count > 0) await persist()
        return count
      },
    }
  }

  const tableHandles = new Map<string, Table<unknown>>()
  for (const name of TABLE_NAMES) tableHandles.set(name, makeTable(name))

  const flush = async (): Promise<void> => {
    await writeChain
  }

  const close = async (): Promise<void> => {
    await flush()
    closed = true
  }

  const domainShim = {
    name: 'supermemory',
    version: 2,
    table: (name: string) => tableHandles.get(name),
    close,
  } as unknown as Store['domain']

  logger.info(`supermemory: file-store opened at ${filePath}`)

  return {
    filePath,
    domain: domainShim,
    topicsets: tableHandles.get('topicsets') as Table<TopicSet>,
    memories: tableHandles.get('memories') as Table<Memory>,
    memoryCollections: tableHandles.get('memory_collections') as Table<MemoryCollection>,
    memoryVersions: tableHandles.get('memory_versions') as Table<MemoryVersion>,
    episodes: tableHandles.get('episodes') as Table<Episode>,
    requirements: tableHandles.get('requirements') as Table<Requirement>,
    filemap: tableHandles.get('filemap') as Table<FileMapEntry>,
    toolMemory: tableHandles.get('tool_memory') as Table<ToolMemory>,
    signals: tableHandles.get('signals') as Table<Signal>,
    routing: tableHandles.get('routing') as Table<Routing>,
    hotcache: tableHandles.get('hotcache') as Table<Hotcache>,
    dispatches: tableHandles.get('dispatches') as Table<Dispatch>,
    questions: tableHandles.get('questions') as Table<Question>,
    outbox: tableHandles.get('outbox') as Table<OutboxItem>,
    meta: tableHandles.get('meta') as Table<Meta>,
    hubs: tableHandles.get('hub_sessions') as Table<HubSession>,
    hubPolicies: tableHandles.get('hub_policies') as Table<HubPolicy>,
    modelDefaults: tableHandles.get('model_defaults') as Table<ModelDefaults>,
    sessionTitles: tableHandles.get('session_titles') as Table<SessionTitleRow>,
    flush,
    close,
  }
}
