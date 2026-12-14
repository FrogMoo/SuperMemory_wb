/**
 * Ultra-lightweight, fail-open WorkBuddy Hook CLI runner.
 *
 * Invoked by `hooks/hooks.json`:
 *   `node "${CODEBUDDY_PLUGIN_ROOT}/lib/hook-cli.js" <EventName>`
 *
 * Reads WorkBuddy's stdin JSON payload, forwards it over loopback HTTP to the
 * Local Daemon (`/bridge/hook`), and prints the `hookSpecificOutput` JSON to
 * stdout. Any timeout or internal error degrades silently to `{}` + exit 0 so
 * WorkBuddy is never blocked.
 * @module supermemory/adapters/workbuddy/hook-cli
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { callDaemonHook } from './daemon-client.ts'

const EVENT_TIMEOUT_MS: Record<string, number> = {
  SessionStart: 3500,
  UserPromptSubmit: 4000,
  PreToolUse: 800,
  PostToolUse: 1500,
  SubagentStop: 1200,
  Stop: 1200,
  SessionEnd: 1200,
  PreCompact: 1200,
}

function readStdin(timeoutMs = 1000): Promise<string> {
  return new Promise((resolve) => {
    let data = ''
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(data)
    }
    const timer = setTimeout(finish, timeoutMs)
    try {
      process.stdin.setEncoding('utf8')
      process.stdin.on('data', (chunk: string) => { data += chunk })
      process.stdin.on('end', finish)
      process.stdin.on('error', finish)
      process.stdin.resume()
    } catch {
      finish()
    }
  })
}

export async function runHookCli(eventArg = process.argv[2] || 'Unknown'): Promise<void> {
  const raw = await readStdin(1000)
  let payload: Record<string, unknown> = {}
  if (raw.trim()) {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>
      }
    } catch {
      payload = {}
    }
  }

  if (!payload.cwd) {
    const fallbackCwd = process.env.CODEBUDDY_PROJECT_DIR?.trim() || process.cwd()
    if (fallbackCwd) payload.cwd = fallbackCwd
  }

  const effectiveEvent = typeof payload.hook_event_name === 'string' && payload.hook_event_name
    ? payload.hook_event_name
    : eventArg
  const timeoutMs = EVENT_TIMEOUT_MS[effectiveEvent] ?? 1500

  let output: Record<string, unknown> = {}
  try {
    output = await callDaemonHook(effectiveEvent, payload, {
      requestTimeoutMs: timeoutMs,
      startupTimeoutMs: Math.min(2500, timeoutMs + 1000),
    })
  } catch {
    // Fail-open: never block or crash WorkBuddy.
    output = {}
  }

  process.stdout.write(JSON.stringify(output))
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
  runHookCli().catch(() => {
    try { process.stdout.write('{}') } catch {}
    process.exit(0)
  })
}
