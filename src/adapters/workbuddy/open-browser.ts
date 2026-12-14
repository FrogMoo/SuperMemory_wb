/**
 * Cross-platform loopback URL launcher for WorkBuddy standalone WebUI.
 *
 * Only accepts loopback `http(s)://127.0.0.1` / `localhost` URLs and deduplicates
 * back-to-back opens within 5s so `UserPromptSubmit` + `memory_ui` never open
 * duplicate tabs. On Windows, launches via `rundll32.exe url.dll,FileProtocolHandler`
 * directly (no `cmd.exe` shell) so `&` and percent-encoded `%3A%5C` query params
 * are passed verbatim without shell escaping or env-var expansion bugs.
 * @module supermemory/adapters/workbuddy/open-browser
 */
import { spawn } from 'node:child_process'

const DEDUPE_WINDOW_MS = 5000
let lastOpenAt = 0
let lastOpenUrl = ''

export interface OpenBrowserResult {
  opened: boolean
  deduped?: boolean
  reason?: string
}

export function openUrlInBrowser(url: string): OpenBrowserResult {
  const clean = String(url ?? '').trim()
  if (!/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(clean)) {
    return { opened: false, reason: 'non-loopback-url' }
  }
  if (process.env.SUPERMEMORY_NO_OPEN_BROWSER === '1') {
    return { opened: false, reason: 'suppressed-by-env' }
  }

  const now = Date.now()
  if (clean === lastOpenUrl && now - lastOpenAt < DEDUPE_WINDOW_MS) {
    return { opened: true, deduped: true }
  }
  lastOpenAt = now
  lastOpenUrl = clean

  try {
    let child
    if (process.platform === 'win32') {
      child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', clean], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
    } else if (process.platform === 'darwin') {
      child = spawn('open', [clean], { detached: true, stdio: 'ignore' })
    } else {
      child = spawn('xdg-open', [clean], { detached: true, stdio: 'ignore' })
    }
    child.on('error', () => { /* fail open: URL is still returned to user */ })
    child.unref()
    return { opened: true }
  } catch (err) {
    return { opened: false, reason: String(err) }
  }
}
