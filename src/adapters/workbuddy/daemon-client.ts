/**
 * Lightweight client for communicating with (and lazily auto-spawning) the
 * SuperMemory Local Daemon.
 * @module supermemory/adapters/workbuddy/daemon-client
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadWorkbuddyConfig, type WorkbuddyConfig } from './config.ts'
import type { DaemonInfo } from './daemon.ts'

export interface DaemonClientOptions {
  config?: WorkbuddyConfig
  daemonEntry?: string
  startupTimeoutMs?: number
  requestTimeoutMs?: number
}

function readDaemonInfo(infoPath: string): DaemonInfo | null {
  try {
    if (!existsSync(infoPath)) return null
    const parsed = JSON.parse(readFileSync(infoPath, 'utf8')) as Partial<DaemonInfo>
    if (!parsed || typeof parsed.port !== 'number' || typeof parsed.token !== 'string') return null
    return parsed as DaemonInfo
  } catch {
    return null
  }
}

async function pingDaemon(info: DaemonInfo, timeoutMs = 400): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${info.port}/bridge/health`, {
      method: 'GET',
      headers: { 'x-sm-daemon-token': info.token },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return false
    const body = (await res.json()) as { ok?: boolean }
    return body.ok === true
  } catch {
    return false
  }
}

function defaultDaemonEntry(): string {
  const fromEnv = process.env.SUPERMEMORY_DAEMON_ENTRY?.trim()
  if (fromEnv) return fromEnv
  const here = dirname(fileURLToPath(import.meta.url))
  const jsCandidate = join(here, 'daemon.js')
  if (existsSync(jsCandidate)) return jsCandidate
  return join(here, 'daemon.ts')
}

function spawnDaemonDetached(entry: string, config: WorkbuddyConfig): void {
  const execArgs = entry.endsWith('.ts') ? ['--experimental-transform-types', entry] : [entry]
  const child = spawn(process.execPath, execArgs, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      SUPERMEMORY_WB_DATA_DIR: config.dataDir,
      SUPERMEMORY_STORE_PATH: config.storePath,
    },
  })
  child.unref()
}

export async function ensureDaemon(options: DaemonClientOptions = {}): Promise<DaemonInfo> {
  const config = options.config ?? loadWorkbuddyConfig()
  const existing = readDaemonInfo(config.daemonInfoPath)
  if (existing && existing.storePath === config.storePath && (await pingDaemon(existing))) {
    return existing
  }

  const entry = options.daemonEntry ?? defaultDaemonEntry()
  spawnDaemonDetached(entry, config)

  const deadline = Date.now() + (options.startupTimeoutMs ?? 5000)
  while (Date.now() < deadline) {
    const info = readDaemonInfo(config.daemonInfoPath)
    if (info && info.storePath === config.storePath && (await pingDaemon(info, 500))) {
      return info
    }
    await new Promise((r) => setTimeout(r, 80))
  }
  throw new Error(`SuperMemory daemon failed to start within ${options.startupTimeoutMs ?? 5000}ms (entry=${entry})`)
}

export async function callDaemonTool(
  tool: string,
  args: Record<string, unknown>,
  callCtx: { cwd?: string; sessionId?: string },
  options: DaemonClientOptions = {},
): Promise<unknown> {
  const timeoutMs = options.requestTimeoutMs ?? 15_000
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const info = await ensureDaemon(options)
      const res = await fetch(`http://127.0.0.1:${info.port}/bridge/tool`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sm-daemon-token': info.token,
        },
        body: JSON.stringify({
          tool,
          args,
          cwd: callCtx.cwd,
          sessionId: callCtx.sessionId,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      const payload = (await res.json()) as { ok?: boolean; result?: unknown; error?: string }
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || `daemon bridge HTTP ${res.status}`)
      }
      return payload.result
    } catch (err) {
      lastError = err
      // Retry once if the daemon exited right as we connected.
      if (attempt === 0) await new Promise((r) => setTimeout(r, 120))
    }
  }
  throw lastError
}

export async function callDaemonHook(
  event: string,
  payload: Record<string, unknown>,
  options: DaemonClientOptions = {},
): Promise<Record<string, unknown>> {
  const timeoutMs = options.requestTimeoutMs ?? 1500
  const info = await ensureDaemon({
    ...options,
    startupTimeoutMs: options.startupTimeoutMs ?? Math.min(timeoutMs, 2500),
  })
  const res = await fetch(`http://127.0.0.1:${info.port}/bridge/hook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-sm-daemon-token': info.token,
    },
    body: JSON.stringify({ event, payload }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) return {}
  const body = (await res.json()) as { ok?: boolean; response?: Record<string, unknown> }
  return body.ok && body.response && typeof body.response === 'object' ? body.response : {}
}

export async function shutdownDaemon(options: DaemonClientOptions = {}): Promise<boolean> {
  const config = options.config ?? loadWorkbuddyConfig()
  const info = readDaemonInfo(config.daemonInfoPath)
  if (!info) return false
  try {
    const res = await fetch(`http://127.0.0.1:${info.port}/bridge/shutdown`, {
      method: 'POST',
      headers: { 'x-sm-daemon-token': info.token },
      signal: AbortSignal.timeout(1500),
    })
    return res.ok
  } catch {
    return false
  }
}
