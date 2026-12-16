/**
 * SuperMemory Local Daemon for WorkBuddy.
 *
 * Single-owner background process per user data directory:
 * - Owns the sole `FileStore` instance (eliminates concurrent JSON write races
 *   across MCP servers and short-lived Hook subprocesses).
 * - Serves `/bridge/*` JSON API (authenticated via bearer token in `daemon.json`).
 * - Hosts the embedded Web management console at `/supermemory/*` on the same
 *   loopback port (zero extra ports, reuses `src/webui.ts` + `src/web/`).
 * - Exits cleanly after `idleExitMs` of inactivity or on SIGINT/SIGTERM.
 * @module supermemory/adapters/workbuddy/daemon
 */
import { randomUUID } from 'node:crypto'
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expireProposals } from '../../capability.ts'
import { setCapabilityHostDir } from '../../skill-forge/storage.ts'
import { createStandaloneWebui, resolveStaticDir } from '../../webui.ts'
import { openFileStore } from '../store/file-store.ts'
import {
  loadWorkbuddyConfig,
  normalizeWorkbuddyCwd,
  serializeWorkbuddySettings,
  updateWorkbuddySettings,
  type WorkbuddyConfig,
} from './config.ts'
import { createWorkbuddyHookEngine, type WorkbuddyHookPayload } from './hooks.ts'
import { createWorkbuddyLlmContext } from './llm.ts'
import { createWorkbuddyToolRunner } from './tool-runner.ts'
import { extractWorkbuddyUserText } from './transcript.ts'

export interface DaemonInfo {
  pid: number
  port: number
  token: string
  storePath: string
  webuiUrl: string
  startedAt: number
}

const MAX_BRIDGE_BODY_BYTES = 2 * 1024 * 1024

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    const code = (err as { code?: string } | null)?.code
    return code === 'EPERM'
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now().toString(36)}`
  writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  renameSync(tmp, filePath)
}

function acquireLock(lockPath: string): (() => void) | null {
  mkdirSync(dirname(lockPath), { recursive: true })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(lockPath, 'wx')
      writeFileSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() }) + '\n', 'utf8')
      closeSync(fd)
      return () => {
        try {
          const cur = JSON.parse(readFileSync(lockPath, 'utf8')) as { pid?: number }
          if (cur.pid === process.pid) unlinkSync(lockPath)
        } catch {
          try { unlinkSync(lockPath) } catch { /* ignore */ }
        }
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code
      if (code !== 'EEXIST') throw err
      try {
        const existing = JSON.parse(readFileSync(lockPath, 'utf8')) as { pid?: number }
        if (existing.pid && isPidAlive(existing.pid)) return null
        unlinkSync(lockPath)
      } catch {
        try { unlinkSync(lockPath) } catch { /* ignore */ }
      }
    }
  }
  return null
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let bytes = 0
    req.on('data', (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes > MAX_BRIDGE_BODY_BYTES) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) return resolve({})
      try {
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new Error('JSON object body required'))
        }
        resolve(parsed as Record<string, unknown>)
      } catch (err) {
        reject(new Error(`invalid JSON body: ${String(err)}`))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload, 'utf8'),
    'cache-control': 'no-store',
  })
  res.end(payload)
}

function resolveWorkbuddyWebDir(): string {
  // Check packaged plugin `../web/` first, then dev repo `../../../src/web/`, then default.
  const candidates = [
    new URL('../web/', import.meta.url),
    new URL('../../../src/web/', import.meta.url),
  ]
  for (const url of candidates) {
    try {
      const dir = fileURLToPath(url)
      if (existsSync(join(dir, 'index.html'))) return dir
    } catch { /* next */ }
  }
  return resolveStaticDir(import.meta.url)
}

export interface RunningDaemon {
  info: DaemonInfo
  close(): Promise<void>
}

export async function startWorkbuddyDaemon(
  customConfig?: WorkbuddyConfig,
): Promise<RunningDaemon> {
  const config = customConfig ?? loadWorkbuddyConfig()
  const logger = {
    info: (msg: string) => { if (process.env.SUPERMEMORY_DAEMON_VERBOSE === '1') process.stderr.write(`[sm-daemon] ${msg}\n`) },
    warn: (msg: string) => { process.stderr.write(`[sm-daemon:warn] ${msg}\n`) },
  }

  const releaseLock = acquireLock(config.daemonLockPath)
  if (!releaseLock) {
    throw new Error(`supermemory daemon lock already held: ${config.daemonLockPath}`)
  }

  // WorkBuddy writes capability knowledge files to `<repo>/.workbuddy/capabilities/<name>.md`
  // (or `~/.workbuddy/capabilities/<ws-token>/` when outside a git repository).
  setCapabilityHostDir('.workbuddy', process.env.SUPERMEMORY_WB_HOME?.trim() || join(homedir(), '.workbuddy'))

  const store = await openFileStore(config.storePath, logger)
  // Best-effort cleanup of expired auto-proposals on daemon boot (mirrors DSH).
  void expireProposals(store).catch(() => {})
  const llmCtx = createWorkbuddyLlmContext(config)
  const toolRunner = createWorkbuddyToolRunner(store, config, logger, llmCtx)
  const hookEngine = createWorkbuddyHookEngine(store, config, logger, llmCtx)
  const token = randomUUID()
  const startedAt = Date.now()
  let lastActivityAt = startedAt
  let listeningPort = 0
  const recentHooks: Array<Record<string, unknown>> = []
  const recordHookDiag = (entry: Record<string, unknown>) => {
    recentHooks.push(entry)
    if (recentHooks.length > 30) recentHooks.splice(0, recentHooks.length - 30)
  }

  const webui = createStandaloneWebui(
    store,
    {
      enabled: config.ui.enabled,
      token: config.ui.token,
      collectionProfile: config.recall.profile,
      staticDir: resolveWorkbuddyWebDir(),
      llmCtx,
      settings: {
        read: () => serializeWorkbuddySettings(config),
        update: (body) => updateWorkbuddySettings(config, body),
      },
    },
    () => listeningPort,
    logger,
  )

  let shuttingDown = false
  let idleTimer: ReturnType<typeof setInterval> | undefined

  const server = createServer(async (req, res) => {
    lastActivityAt = Date.now()
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')

    if (url.pathname === webui.prefix || url.pathname.startsWith(`${webui.prefix}/`)) {
      await webui.router(req, res)
      return
    }

    if (!url.pathname.startsWith('/bridge/')) {
      sendJson(res, 404, { ok: false, error: 'not found' })
      return
    }

    const headerToken = String(req.headers['x-sm-daemon-token'] ?? '')
    if (headerToken !== token) {
      sendJson(res, 401, { ok: false, error: 'unauthorized' })
      return
    }

    const route = url.pathname.slice('/bridge/'.length)
    try {
      if (route === 'health' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          pid: process.pid,
          port: listeningPort,
          storePath: config.storePath,
          webuiUrl: webui.handle.url(),
          uptimeMs: Date.now() - startedAt,
        })
        return
      }

      if (route === 'tool' && req.method === 'POST') {
        const body = await readJsonBody(req)
        const toolName = String(body.tool ?? '').trim()
        if (!toolName) {
          sendJson(res, 400, { ok: false, error: 'missing tool name' })
          return
        }
        const rawArgs = (body.args && typeof body.args === 'object' ? body.args : {}) as Record<string, unknown>
        const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : undefined
        const resolvedCwd = (typeof body.cwd === 'string' && body.cwd ? body.cwd : undefined)
          ?? (sessionId ? hookEngine.getSessionCwd(sessionId) : undefined)
        const result = await toolRunner.execute(toolName, rawArgs, {
          ...(resolvedCwd ? { cwd: resolvedCwd } : {}),
          ...(sessionId ? { sessionId } : {}),
        })
        sendJson(res, 200, { ok: true, result })
        return
      }

      if (route === 'debug' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          pid: process.pid,
          storePath: config.storePath,
          memoryCount: store.memories.size,
          recentHooks,
        })
        return
      }

      if (route === 'hook' && req.method === 'POST') {
        const body = await readJsonBody(req)
        const eventName = String(body.event ?? '').trim()
        const payload = (body.payload && typeof body.payload === 'object'
          ? body.payload
          : {}) as WorkbuddyHookPayload
        const t0 = Date.now()
        const response = await hookEngine.handle(eventName, payload)
        const outCtx = response.hookSpecificOutput?.additionalContext ?? ''
        recordHookDiag({
          ts: new Date().toISOString(),
          event: eventName || payload.hook_event_name || 'unknown',
          sessionId: payload.session_id ? String(payload.session_id) : null,
          rawCwd: typeof payload.cwd === 'string' ? payload.cwd : null,
          normCwd: normalizeWorkbuddyCwd(typeof payload.cwd === 'string' ? payload.cwd : undefined) ?? null,
          promptLen: typeof payload.prompt === 'string' ? payload.prompt.length : 0,
          extractedLen: typeof payload.prompt === 'string' ? extractWorkbuddyUserText(payload.prompt).length : 0,
          outLen: outCtx.length,
          ms: Date.now() - t0,
        })
        sendJson(res, 200, { ok: true, response })
        return
      }

      if (route === 'maint/flush' && req.method === 'POST') {
        await hookEngine.flushMaintenance()
        sendJson(res, 200, { ok: true })
        return
      }

      if (route === 'shutdown' && req.method === 'POST') {
        sendJson(res, 200, { ok: true, shuttingDown: true })
        setTimeout(() => { void close() }, 20)
        return
      }

      sendJson(res, 404, { ok: false, error: `unknown bridge route: ${route}` })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.warn(`bridge ${route} failed: ${message.slice(0, 240)}`)
      sendJson(res, 500, { ok: false, error: message })
    }
  })

  const close = async (): Promise<void> => {
    if (shuttingDown) return
    shuttingDown = true
    if (idleTimer) clearInterval(idleTimer)
    webui.dispose()
    await new Promise<void>((resolve) => {
      server.closeAllConnections?.()
      server.close(() => resolve())
    })
    await hookEngine.flushMaintenance().catch(() => {})
    await store.close()
    try {
      if (existsSync(config.daemonInfoPath)) {
        const cur = JSON.parse(readFileSync(config.daemonInfoPath, 'utf8')) as { pid?: number }
        if (cur.pid === process.pid) unlinkSync(config.daemonInfoPath)
      }
    } catch { /* ignore */ }
    releaseLock()
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(config.daemon.port, '127.0.0.1', () => {
      server.off('error', reject)
      const addr = server.address()
      listeningPort = addr && typeof addr === 'object' ? addr.port : 0
      resolve()
    })
  })

  const info: DaemonInfo = {
    pid: process.pid,
    port: listeningPort,
    token,
    storePath: config.storePath,
    webuiUrl: webui.handle.url(),
    startedAt,
  }
  writeJsonAtomic(config.daemonInfoPath, info)

  if (config.daemon.idleExitMs > 0) {
    const checkMs = Math.min(60_000, Math.max(1000, Math.floor(config.daemon.idleExitMs / 4)))
    idleTimer = setInterval(() => {
      if (Date.now() - lastActivityAt >= config.daemon.idleExitMs) {
        void close().finally(() => { if (isMainEntry()) process.exit(0) })
      }
    }, checkMs)
    idleTimer.unref()
  }

  return { info, close }
}

function isMainEntry(): boolean {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(entry).toLowerCase()
  } catch {
    return false
  }
}

if (isMainEntry()) {
  startWorkbuddyDaemon()
    .then((running) => {
      const stop = () => {
        void running.close().finally(() => process.exit(0))
      }
      process.on('SIGINT', stop)
      process.on('SIGTERM', stop)
    })
    .catch((err) => {
      process.stderr.write(`[sm-daemon] startup failed: ${String(err)}\n`)
      process.exit(1)
    })
}
