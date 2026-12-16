/**
 * Web management console — Plan A: visual memory management.
 *
 * Mounts a prefix route on the host web server (`ctx.webServer`, the GUI's own
 * HTTP carrier, confirmed running at the Web GUI origin) under `/supermemory`:
 * static assets are read per request from `src/web/` (so UI iteration needs no
 * plugin rebuild), and a small JSON API reads/writes the same domain tables the
 * plugin uses. No client bundle is involved, so the GUI boot path stays
 * untouched — that was the blocker for the native sidebar tab (§1.5).
 *
 * Auth: the page URL carries a per-start token (`?k=`); API calls echo it in
 * the `x-sm-key` header. `ui.token: 'off'` disables the check on trusted
 * loopback-only setups.
 * @module supermemory/webui
 */
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { buildExport } from './export.ts'
import { scanWorkspace } from './filemap.ts'
import { TITLE_MAX, assessConclusion, deriveTitle, mergeTags, normalizeTags, tagsOfBody } from './retrieval.ts'
// R22 需求⑤: 管理台新建记忆与 memory_remember 共用集合归属判定。
import {
  collectionWritePolicy, resolveCollectionForEntry, touchCollection,
  type CollectionProfile, type CollectionWritePolicy,
} from './memory-collections.ts'
// R30 需求①: 管理台写路径与 memory_remember 共用同一套版本化更新（不允许绕过）。
import {
  createMemoryVersioned, findMemoryByKey, memoryContentUnchanged, memoryHistoryOf,
  updateMemoryVersioned,
} from './memory-versions.ts'
import { fillTopicShapeOnCreate, noteTopicSetActivated } from './topic-shape.ts'
import type { Dispatch, Episode, FileMapEntry, Memory, MemoryCollection, OutboxItem, Requirement, Routing, Signal, ToolMemory, TopicSet } from './schema.ts'
import { createTopicSet, setRouting, touchTopicSet } from './topicsets.ts'
import { TOPIC_SET_TITLE_MAX_CHARS, clipEllipsis } from './title.ts'
import { newId, workspaceKeyOf, type Store } from './store.ts'
import { listHubSessions } from './hub-sessions.ts'
import { compareDispatchesNewestFirst, listWorkspaceBranches, projectBranch } from './hub-branches.ts'
import { findWorkbuddyBranchTranscript, readWorkbuddyFullTranscript, type TranscriptEntry } from './adapters/workbuddy/transcript.ts'
import {
  acceptProposal as acceptCapabilityProposal, bumpCapabilityRun, capabilityAppliesToWorkspace,
  declineProposal as declineCapabilityProposal, deleteCapability, editCapability,
  enableCapabilityEntryDraft, readCapabilityRow, registerCapability, runCapability,
  setCapabilityEnabled,
} from './capability.ts'

/** Route prefix owned by this module (a host web-server named prefix route). */
const PREFIX = '/supermemory'
/** Hard cap for JSON request bodies. */
const MAX_BODY_BYTES = 1024 * 1024

export interface WebuiConfig {
  enabled: boolean
  /** `''` generates a per-start token; `'off'` disables auth; other values pin it. */
  token: string
  /**
   * HTTP carrier. `'own'` (default): our own loopback server on an ephemeral
   * port — a different origin from the GUI, which the sidebar browser tab CAN
   * open (it rejects same-origin URLs: "error.application-origin").
   * `'auto'`: prefer `ctx.webServer` (GUI origin, no extra port) — usable from
   * the system browser, NOT from the embedded browser tab.
   */
  carrier: 'own' | 'auto'
  /**
   * R63: the collection WRITE policy of this console, derived from the plugin's
   * recall profile. Omitted = the new default (balanced/category); 'legacy' is
   * only ever an explicit rollback.
   */
  collectionProfile?: CollectionProfile
}

export interface WebuiHandle {
  enabled: boolean
  /** Listening port of the host web server (0 when unavailable). */
  readonly port: number
  /** Management URL for a session/workspace; `''` when disabled. */
  url(sessionId?: string, workspaceKey?: string): string
}

let active: WebuiHandle | undefined

/** The live handle, read by the `/memory ui` command and the `memory_ui` tool. */
export function getWebui(): WebuiHandle | undefined {
  return active
}

type Logger = { warn: (msg: string) => void; info: (msg: string) => void }

const DISABLED: WebuiHandle = { enabled: false, port: 0, url: () => '' }

type RouteHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

/**
 * HTTP carrier for the console. Preferred: the host's own web server (the GUI
 * origin, so the page is same-origin). Fallback: our own loopback server, for
 * hosts that serve the GUI from another process or have no web server at all —
 * the sidebar browser tab accepts loopback HTTP(S) targets either way.
 */
type Carrier =
  | { kind: 'host-webServer'; port: () => number; register: (handler: RouteHandler) => () => void }
  | { kind: 'own-http'; port: () => number; register: (handler: RouteHandler) => () => void; close: () => void }

export interface StandaloneWebui {
  readonly prefix: string
  readonly handle: WebuiHandle
  readonly router: RouteHandler
  dispose(): void
}

export interface StandaloneWebuiSettingsHandler {
  read: () => Record<string, unknown>
  update: (body: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>
}

/**
 * Mount the Web management console onto an external HTTP server (e.g. the
 * WorkBuddy Local Daemon) without requiring a DSH Cordis `Context`.
 * Registers the same `getWebui()` live handle so `memory_ui` works unchanged.
 */
export function createStandaloneWebui(
  store: Store,
  config: Omit<WebuiConfig, 'carrier'> & { staticDir?: string; settings?: StandaloneWebuiSettingsHandler; llmCtx?: Context },
  getPort: () => number,
  logger: Logger,
): StandaloneWebui {
  const collectionPolicy: CollectionWritePolicy = collectionWritePolicy(config.collectionProfile)
  const token = config.token === 'off' ? '' : (config.token || randomUUID())
  const staticDir = config.staticDir ?? resolveStaticDir()

  const router: RouteHandler = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const sub = url.pathname === PREFIX ? '/' : (url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : undefined)
    const head = req.method === 'HEAD'
    const authorized = !token || req.headers['x-sm-key'] === token || url.searchParams.get('k') === token
    if (req.method === 'OPTIONS') return sendCors(res)
    try {
      if (sub === undefined) return sendJson(res, 404, { ok: false, error: 'not found' }, head)
      if (sub.startsWith('/api/')) {
        if (!authorized) {
          return sendJson(res, 401, { ok: false, error: 'unauthorized — reopen the console via memory_ui' }, head)
        }
        const route = sub.slice('/api/'.length)
        const readOnly = route === 'workspaces' || route === 'state' || route === 'settings/get'
        let body: Json
        if (req.method === 'POST') {
          try {
            body = await readJsonBody(req)
          } catch (bodyError) {
            const message = bodyError instanceof Error ? bodyError.message : String(bodyError)
            return sendJson(res, message.includes('too large') ? 413 : 400, { ok: false, error: message }, head)
          }
        } else if (req.method === 'GET' && readOnly) body = Object.fromEntries(url.searchParams.entries())
        else return sendJson(res, 405, { ok: false, error: readOnly ? 'GET or POST required' : 'POST required' }, head)
        // WorkBuddy has no Cordis host context: use a separate LLM-capable ctx
        // for model-assisted writes while host-only seams stay undefined.
        return await handleApi(res, route, body, store, logger, undefined, collectionPolicy, config.settings, config.llmCtx)
      }
      if (req.method !== 'GET' && !head) return sendJson(res, 405, { ok: false, error: 'GET required' }, head)
      return await serveStatic(res, sub, head, staticDir, authorized ? token : '')
    } catch (error) {
      logger.warn(`supermemory: web console request failed: ${String(error).slice(0, 200)}`)
      return sendJson(res, 500, { ok: false, error: 'internal error' }, head)
    }
  }

  const base = () => `http://127.0.0.1:${getPort()}${PREFIX}/`
  const handle: WebuiHandle = {
    enabled: config.enabled,
    get port() { return getPort() },
    url: (sessionId, workspaceKey) => {
      if (!config.enabled) return ''
      const params = new URLSearchParams()
      if (token) params.set('k', token)
      if (sessionId) params.set('session', sessionId)
      if (workspaceKey) params.set('ws', workspaceKey)
      const query = params.toString()
      return query ? `${base()}?${query}` : base()
    },
  }

  if (config.enabled) active = handle

  return {
    prefix: PREFIX,
    handle,
    router,
    dispose: () => {
      if (active === handle) active = undefined
    },
  }
}

/** Attach the console; returns the effect disposer. */
export function attachWebui(ctx: Context, store: Store | undefined, config: WebuiConfig, logger: Logger): () => void {
  if (!config.enabled || !store) return () => {}
  const theStore = store
  const theCtx = ctx
  // R63: one write policy for the whole console (same rule as tools/panel).
  const collectionPolicy: CollectionWritePolicy = collectionWritePolicy(config.collectionProfile)
  const token = config.token === 'off' ? '' : (config.token || randomUUID())

  // Static assets are read from `src/web/` next to the package root: with a
  // checkout/symlink install (manual zip) `import.meta.url` points back at the
  // unzipped tree, and with a registry/git install it points at the package
  // root — both carry `src/web/` (package.json `files` + the staging script).
  const staticDir = resolveStaticDir()

  const router: RouteHandler = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const sub = url.pathname === PREFIX ? '/' : (url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : undefined)
    const head = req.method === 'HEAD'
    // The token is the only gate. A caller proves it with the header (fetch) or
    // with ?k= (the URL /memory ui hands out).
    const authorized = !token || req.headers['x-sm-key'] === token || url.searchParams.get('k') === token
    // CORS preflight first: preflights never carry x-sm-key, so answering
    // before the auth check is both correct and necessary. A sandboxed
    // browser-tab iframe has an opaque origin, so its API calls preflight.
    if (req.method === 'OPTIONS') return sendCors(res)
    try {
      if (sub === undefined) return sendJson(res, 404, { ok: false, error: 'not found' }, head)
      if (sub.startsWith('/api/')) {
        if (!authorized) {
          return sendJson(res, 401, { ok: false, error: 'unauthorized — reopen the console via /memory ui' }, head)
        }
        const route = sub.slice('/api/'.length)
        // Read-only routes answer GET (query params) so the browser can fetch
        // and HEAD them; everything mutating requires POST with a JSON body.
        const readOnly = route === 'workspaces' || route === 'state'
        let body: Json
        if (req.method === 'POST') {
          try {
            body = await readJsonBody(req)
          } catch (bodyError) {
            // A malformed/oversized body is the CALLER's fault: answer 400/413
            // instead of falling through to the generic 500 branch.
            const message = bodyError instanceof Error ? bodyError.message : String(bodyError)
            return sendJson(res, message.includes('too large') ? 413 : 400, { ok: false, error: message }, head)
          }
        } else if (req.method === 'GET' && readOnly) body = Object.fromEntries(url.searchParams.entries())
        else return sendJson(res, 405, { ok: false, error: readOnly ? 'GET or POST required' : 'POST required' }, head)
        return await handleApi(res, route, body, theStore, logger, theCtx, collectionPolicy)
      }
      if (req.method !== 'GET' && !head) return sendJson(res, 405, { ok: false, error: 'GET required' }, head)
      // SECURITY: the shell used to hand the real token to ANY caller while its
      // response was CORS-open (access-control-allow-origin: *), so a foreign
      // localhost page could read the token and then use the whole API. Only an
      // already-authorized request gets the token stamped in, and static answers
      // are not CORS-readable at all (documents/scripts need no CORS).
      return await serveStatic(res, sub, head, staticDir, authorized ? token : '')
    } catch (error) {
      logger.warn(`supermemory: web console request failed: ${String(error).slice(0, 200)}`)
      return sendJson(res, 500, { ok: false, error: 'internal error' }, head)
    }
  }

  // Optional service: `ctx.get` yields undefined instead of failing the fiber
  // when the host runs without a web server (headless/CLI profiles).
  const webServer = config.carrier === 'auto' ? ctx.get('webServer') : undefined
  let carrier: Carrier | undefined
  if (webServer) {
    carrier = {
      kind: 'host-webServer',
      port: () => webServer.port,
      register: (handler) => webServer.register({ kind: 'prefix', path: PREFIX, handler }),
    }
  } else {
    const server = createServer((req, res) => { void router(req, res).catch(() => {}) })
    // `listen(0)` binds asynchronously: address() is null until 'listening'.
    let ownPort = 0
    const readPort = () => {
      const addr = server.address()
      return addr && typeof addr === 'object' ? addr.port : 0
    }
    server.on('listening', () => { ownPort = readPort() })
    // Without an 'error' listener a bind failure would crash the host process.
    server.on('error', (error) => {
      logger.warn(`supermemory: console server error: ${String(error).slice(0, 160)}`)
    })
    try {
      server.listen(0, '127.0.0.1')
      carrier = {
        kind: 'own-http',
        port: () => ownPort || readPort(),
        register: () => () => {},
        close: () => { server.closeAllConnections?.(); server.close() },
      }
      logger.info(config.carrier === 'auto'
        ? 'supermemory: ctx.webServer unavailable — console served from own loopback server'
        : 'supermemory: console served from own loopback server (carrier=own, sidebar-openable origin)')
    } catch (error) {
      logger.warn(`supermemory: web console disabled — no HTTP carrier: ${String(error).slice(0, 120)}`)
    }
  }
  if (!carrier) return () => {}
  const theCarrier = carrier
  const base = () => `http://127.0.0.1:${theCarrier.port()}${PREFIX}/`
  const handle: WebuiHandle = {
    enabled: true,
    get port() { return theCarrier.port() },
    url: (sessionId, workspaceKey) => {
      const params = new URLSearchParams()
      if (token) params.set('k', token)
      if (sessionId) params.set('session', sessionId)
      if (workspaceKey) params.set('ws', workspaceKey)
      const query = params.toString()
      return query ? `${base()}?${query}` : base()
    },
  }

  return ctx.effect(() => {
    const disposeRoute = theCarrier.register(router)
    active = handle
    logger.info(`supermemory: web console at ${base()} (carrier: ${theCarrier.kind})`)
    return () => {
      disposeRoute()
      if (theCarrier.kind === 'own-http') theCarrier.close()
      if (active === handle) active = undefined
    }
  }, 'supermemory: web-console')
}

/**
 * First existing asset directory: packaged `src/web/` (shipped by package.json
 * `files` + the manual-zip staging), then a bundled `web/`.
 *
 * `from` is the module URL the candidates are resolved against; it defaults to
 * this module and is only overridden by the release-shape smoke, which proves
 * the lookup lands in an installed-package tree that contains nothing but the
 * shipped files.
 */
export function resolveStaticDir(from: string | URL = import.meta.url): string {
  for (const candidate of ['../src/web/', '../web/']) {
    try {
      const dir = fileURLToPath(new URL(candidate, from))
      if (statSync(join(dir, 'index.html')).isFile()) return dir
    } catch { /* try the next candidate */ }
  }
  return fileURLToPath(new URL('../src/web/', from))
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
}

/**
 * Serve the console shell and its two assets; everything else 404s.
 *
 * Exported (with `resolveStaticDir`) so the release-shape smoke can drive the
 * exact serving path against an installed-package asset directory instead of
 * the repo checkout. The HTTP surface below is unchanged.
 */
export async function serveStatic(res: ServerResponse, sub: string, head: boolean, staticDir: string, token: string): Promise<void> {
  if (sub === '/' || sub === '/index.html') {
    let html: string
    try {
      html = await readFile(join(staticDir, 'index.html'), 'utf8')
    } catch {
      html = fallbackHtml()
    }
    return sendText(res, 200, injectToken(html, token), MIME['.html'], head, false)
  }
  const name = sub === '/app.js' ? 'app.js' : sub === '/style.css' ? 'style.css' : undefined
  if (!name) return sendJson(res, 404, { ok: false, error: 'not found' }, head)
  const ext = name.slice(name.lastIndexOf('.'))
  try {
    const text = await readFile(join(staticDir, name), 'utf8')
    return sendText(res, 200, text, MIME[ext] ?? 'text/plain; charset=utf-8', head, false)
  } catch {
    return sendJson(res, 404, { ok: false, error: 'asset missing — src/web/ not installed' }, head)
  }
}

/** Stamp the per-start token into the shell so app.js can echo it back. */
function injectToken(html: string, token: string): string {
  const meta = token ? `<meta name="sm-token" content="${token}">` : '<meta name="sm-token" content="">'
  if (/<meta name="sm-token"[^>]*>/.test(html)) return html.replace(/<meta name="sm-token"[^>]*>/, meta)
  return html.replace('<head>', `<head>
    ${meta}`)
}

/** Shown when the bundle ships without `src/web/`. */
function fallbackHtml(): string {
  // DSH dark palette (design-platform.css body[data-ds-dark-theme]) so the
  // degraded shell still matches the host theme.
  return '<!doctype html><html><head><meta charset="utf-8"><title>SuperMemory</title></head>'
    + '<body style="background:#151517;color:#f9fafb;font-family:system-ui;padding:24px">'
    + '<h3>SuperMemory 管理台</h3><p>静态资源缺失：请在插件目录保留 <code>src/web/</code>（index.html / app.js / style.css）。</p></body></html>'
}

// ---------- JSON API ----------

type Json = Record<string, unknown>

/** Every mutating endpoint validates the target row against `ws` first. */
async function handleApi(
  res: ServerResponse,
  route: string,
  body: Json,
  store: Store,
  logger: Logger,
  ctx?: Context,
  writePolicy: CollectionWritePolicy = collectionWritePolicy(undefined),
  settingsHandler?: StandaloneWebuiSettingsHandler,
  llmCtx?: Context,
): Promise<void> {
  const ws = text(body.ws)
  const llmDepsCtx = llmCtx ?? ctx
  const fail = (error: string) => sendJson(res, 400, { ok: false, error })
  // Every mutating endpoint writes a workspace-scoped row; an empty ws used to
  // create rows that belong to NO workspace (invisible to every filter, and a
  // silent cross-workspace leak once a workspace later matched the empty key).
  if (route !== 'workspaces' && route !== 'settings/get' && route !== 'settings/update' && !ws) return fail('ws 不能为空')
  switch (route) {
    case 'settings/get': {
      if (!settingsHandler) return fail('当前宿主模式不支持 Web 管理台设置读写')
      return sendJson(res, 200, { ok: true, settings: settingsHandler.read() })
    }
    case 'settings/update': {
      if (!settingsHandler) return fail('当前宿主模式不支持 Web 管理台设置读写')
      const updated = await settingsHandler.update(body)
      return sendJson(res, 200, { ok: true, ...updated })
    }
    case 'workspaces':
      return sendJson(res, 200, { ok: true, workspaces: listWorkspaces(store) })
    case 'state': {
      if (!ws) return fail('ws 不能为空')
      // R18: the 中枢会话 section needs the same rule the panel rail uses. A
      // host without the session-query seam quietly yields an empty list.
      let hubs: unknown[] = []
      if (ctx) {
        try {
          hubs = await listHubSessions(ctx, store, ws)
        } catch { /* the section renders its empty state */ }
      }
      // R19 协同②③: the console shows the same hub→branch relation as the panel
      // (branch rows carry their set + how many hubs share them).
      let hubBranches: unknown[] = []
      try {
        hubBranches = listWorkspaceBranches(store, ws)
      } catch { /* the section renders without branch rows */ }
      return sendJson(res, 200, { ok: true, hostMode: ctx ? 'dsh' : 'workbuddy', ...buildState(store, ws), hubs, hubBranches })
    }
    case 'memory/create': {
      const memText = text(body.text)
      if (!memText) return fail('text 不能为空')
      // R19 需求⑧: every write path stores conclusions, not transcripts.
      const verdict = assessConclusion(memText)
      if (!verdict.ok) return fail(verdict.message)
      const now = Date.now()
      const title = text(body.title).slice(0, TITLE_MAX) || deriveTitle(memText)
      // The console's "keywords" field is the tags field (R10); auto keywords
      // fill whatever the operator did not tag, so old flows stay findable.
      const keywords = mergeTags(normalizeTags(list(body.keywords)), tagsOfBody(memText))
      const stableKey = text(body.key) || undefined
      // R30 需求①: 同 key → 就地更新 + 升版（与 memory_remember / 面板同一套版本化
      // 语义，不再「冲突不覆盖」）；内容相同 → 幂等回报、不升版。
      if (stableKey) {
        const sameKey = findMemoryByKey(store, ws, stableKey)
        if (sameKey) {
          // 幂等快速判定：内容没变时不解析集合归属（避免顺手新建空集合）。
          if (memoryContentUnchanged(sameKey[1], { title, text: memText, tags: keywords })) {
            return sendJson(res, 200, {
              ok: true, id: sameKey[0],
              message: `该 key 已存相同内容，未重复写入（当前 v${sameKey[1].version ?? 1}）。`,
            })
          }
          const assignment = await resolveCollectionForEntry(store, ws, { title, keywords, text: memText },
            { now, ...(llmDepsCtx ? { deps: { ctx: llmDepsCtx, logger } } : {}), ...writePolicy })
          if ('error' in assignment) return fail(assignment.error)
          const result = await updateMemoryVersioned(store, ws, sameKey[0], {
            title, text: memText, tags: keywords,
            ...(assignment.collectionId ? { collectionId: assignment.collectionId } : {}),
          }, now)
          if (!result) return fail('key 对应的记忆不存在')
          if (result.status === 'unchanged') {
            return sendJson(res, 200, { ok: true, id: sameKey[0], message: `该 key 已存相同内容，未重复写入（当前 v${result.version}）。` })
          }
          if (assignment.collectionId) await touchCollection(store, assignment.collectionId, now)
          return sendJson(res, 200, { ok: true, id: sameKey[0], message: `已更新到 v${result.version}（旧版本已归档）。` })
        }
      }
      // R22 需求⑤: the console's write path joins the same collection layer as
      // memory_remember (related collection → append entry; no new collection).
      // R27 需求④.3: 与大模型判定同源（无 llm 服务时静默退化为相似度匹配）。
      const assignment = await resolveCollectionForEntry(store, ws, { title, keywords, text: memText },
            { now, ...(llmDepsCtx ? { deps: { ctx: llmDepsCtx, logger } } : {}), ...writePolicy })
      if ('error' in assignment) return fail(assignment.error)
      // R30 需求①: 新建 v1 + 归档 v1 历史（版本化创建的唯一入口）。
      const id = await createMemoryVersioned(store, ws, {
        title,
        text: memText,
        tags: keywords,
        ...(stableKey ? { key: stableKey } : {}),
        ...(assignment.collectionId ? { collectionId: assignment.collectionId } : {}),
        sourceSessionId: text(body.sessionId) || 'webui', sourceSeq: 0,
      }, now)
      if (assignment.collectionId) await touchCollection(store, assignment.collectionId, now)
      logger.info(`supermemory: webui created memory ${id}`)
      return sendJson(res, 200, { ok: true, id })
    }
    case 'memory/update': {
      const id = text(body.id)
      const existing = store.memories.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('记忆不存在')
      const memText = text(body.text)
      if (memText) {
        const verdict = assessConclusion(memText)
        if (!verdict.ok) return fail(verdict.message)
      }
      // R30 需求①: 编辑走同一套版本化更新（就地修改 + version+1 + 归档）。
      const result = await updateMemoryVersioned(store, ws, id, {
        ...(memText ? { text: memText } : {}),
        ...(body.title !== undefined
          ? { title: text(body.title).slice(0, TITLE_MAX) || deriveTitle(memText || existing.text) }
          : {}),
        ...(body.keywords !== undefined
          ? { tags: mergeTags(normalizeTags(list(body.keywords)), tagsOfBody(memText || existing.text)) }
          : {}),
        ...(body.key !== undefined ? { key: text(body.key) || undefined } : {}),
      })
      if (!result) return fail('记忆不存在')
      logger.info(`supermemory: webui updated memory ${id} -> v${result.version}`)
      return sendJson(res, 200, { ok: true, version: result.version })
    }
    case 'memory/history': {
      // R30 需求②: 管理台记忆详情的历史版本列表（最后一条即当前版本）。
      const id = text(body.id)
      const existing = store.memories.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('记忆不存在')
      const versions = memoryHistoryOf(store, id).map((row) => ({
        version: row.version,
        updatedAt: row.updatedAt,
        title: row.title ?? '',
        tags: [...(row.tags ?? [])],
        text: row.text,
        changeType: row.changeType,
        ...(row.collectionId ? { collectionId: row.collectionId } : {}),
      }))
      return sendJson(res, 200, { ok: true, id, versions })
    }
    case 'memory/status': {
      const id = text(body.id)
      const status = body.status === 'active' || body.status === 'superseded' ? body.status : undefined
      if (!status) return fail('status 必须是 active 或 superseded')
      const existing = store.memories.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('记忆不存在')
      await store.memories.update(id, (r) => ({ ...r, status, updatedAt: Date.now() }))
      logger.info(`supermemory: webui memory ${id} -> ${status}`)
      return sendJson(res, 200, { ok: true })
    }
    case 'memory/delete': {
      const id = text(body.id)
      const existing = store.memories.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('记忆不存在')
      await store.memories.delete(id)
      logger.info(`supermemory: webui deleted memory ${id}`)
      return sendJson(res, 200, { ok: true })
    }
    case 'requirement/create': {
      const reqText = text(body.text)
      if (!reqText) return fail('text 不能为空')
      const id = newId('req')
      const now = Date.now()
      const record: Requirement = {
        topicSetId: text(body.topicSetId) || undefined,
        workspaceKey: ws, text: reqText, constraints: list(body.constraints),
        status: 'open', sourceSessionId: text(body.sessionId) || 'webui', sourceSeq: 0,
        createdAt: now,
      }
      await store.requirements.put(id, record)
      logger.info(`supermemory: webui created requirement ${id}`)
      return sendJson(res, 200, { ok: true, id })
    }
    case 'requirement/update': {
      const id = text(body.id)
      const existing = store.requirements.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('需求不存在')
      const reqText = text(body.text)
      const status = body.status === 'open' || body.status === 'closed' ? body.status : undefined
      await store.requirements.update(id, (r) => ({
        ...r,
        ...(reqText ? { text: reqText } : {}),
        ...(body.constraints !== undefined ? { constraints: list(body.constraints) } : {}),
        ...(body.topicSetId !== undefined ? { topicSetId: text(body.topicSetId) || undefined } : {}),
        ...(status ? { status, closedAt: status === 'closed' ? Date.now() : undefined } : {}),
      }))
      logger.info(`supermemory: webui updated requirement ${id}`)
      return sendJson(res, 200, { ok: true })
    }
    case 'requirement/delete': {
      const id = text(body.id)
      const existing = store.requirements.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('需求不存在')
      await store.requirements.delete(id)
      logger.info(`supermemory: webui deleted requirement ${id}`)
      return sendJson(res, 200, { ok: true })
    }
    case 'topicset/create': {
      const title = text(body.title)
      if (!title) return fail('title 不能为空')
      const id = await createTopicSet(store, {
        workspaceKey: ws, title: clipEllipsis(title.trim(), TOPIC_SET_TITLE_MAX_CHARS),
        summary: text(body.summary) || undefined,
        keywords: list(body.keywords),
      })
      // R19 需求⑥: the model fills the index when a layer was left empty; a
      // failure keeps exactly what was written above.
      try {
        await fillTopicShapeOnCreate(
          { ctx: llmDepsCtx, store, logger: { warn: (msg) => logger.warn(msg) } },
          id,
          text(body.summary),
          { tags: list(body.keywords).length === 0, summary: !text(body.summary) },
        )
      } catch (error) {
        logger.warn('supermemory: webui topic-set shape generation skipped: ' + String(error).slice(0, 160))
      }
      const stored = store.topicsets.get(id)
      logger.info(`supermemory: webui created topic set ${id}`)
      return sendJson(res, 200, { ok: true, id, title: stored?.title, keywords: stored?.keywords, summary: stored?.summary })
    }
    case 'topicset/update': {
      const id = text(body.id)
      const existing = store.topicsets.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('话题集不存在')
      const title = text(body.title)
      const status = body.status === 'active' || body.status === 'archived' ? body.status : undefined
      await store.topicsets.update(id, (r) => ({
        ...r,
        ...(title ? { title: clipEllipsis(title.trim(), TOPIC_SET_TITLE_MAX_CHARS) } : {}),
        ...(body.summary !== undefined ? { summary: text(body.summary) } : {}),
        ...(body.keywords !== undefined ? { keywords: list(body.keywords) } : {}),
        ...(status ? { status } : {}),
        updatedAt: Date.now(),
      }))
      logger.info(`supermemory: webui updated topic set ${id}`)
      return sendJson(res, 200, { ok: true })
    }
    case 'topicset/activate': {
      const id = text(body.id)
      const sessionId = text(body.sessionId)
      const existing = store.topicsets.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('话题集不存在')
      if (existing.status !== 'active') return fail('话题集已归档，不能激活（归档不参与匹配，也不等于删除）')
      if (!sessionId) return fail('sessionId 不能为空')
      await setRouting(store, sessionId, { activeTopicSetId: id, driftCount: 0 })
      await touchTopicSet(store, id)
      // R19 需求⑥: activation triggers a content-gated, throttled regeneration.
      noteTopicSetActivated({ ctx: llmDepsCtx, store, logger: { warn: (msg) => logger.warn(msg) } }, id)
      logger.info(`supermemory: webui activated ${id} for ${sessionId}`)
      return sendJson(res, 200, { ok: true })
    }
    case 'filemap/scan': {
      const cwd = text(body.cwd)
      if (!cwd) return fail('cwd 不能为空')
      let isDir = false
      try { isDir = statSync(cwd).isDirectory() } catch { /* reported below */ }
      if (!isDir) return fail('cwd 不是有效目录')
      if (workspaceKeyOf(cwd) !== ws) return fail('cwd 与所选工作区不匹配')
      const result = await scanWorkspace(store, cwd)
      const total = countWs(store.filemap.entries(), ws)
      logger.info(`supermemory: webui scanned ${result.scanned} files`)
      return sendJson(res, 200, { ok: true, ...result, total })
    }
    case 'export': {
      const cwd = text(body.cwd)
      if (!cwd) return fail('cwd 不能为空')
      if (workspaceKeyOf(cwd) !== ws) return fail('cwd 与所选工作区不匹配')
      const result = buildExport(store, ws)
      const target = join(cwd, '.supermemory-export.md')
      await writeFile(target, result.text, 'utf8')
      logger.info(`supermemory: webui exported to ${target}`)
      return sendJson(res, 200, { ok: true, path: target, ...result })
    }
    // ---- destructive cleanup: these rows had NO removal path before, which is
    // how verification rounds piled up topicsets/episodes/dispatches forever.
    case 'episode/delete': {
      const id = text(body.id)
      const episode = store.episodes.get(id)
      if (!episode) return fail('梗概不存在')
      // Workspace isolation: an episode joins through its topic set.
      if (episode.topicSetId && !tsIdsOf(store, ws).has(episode.topicSetId)) return fail('梗概不属于当前工作区')
      await store.episodes.delete(id)
      logger.info(`supermemory: webui deleted episode ${id}`)
      return sendJson(res, 200, { ok: true })
    }
    case 'dispatch/delete': {
      const id = text(body.id)
      const dispatch = store.dispatches.get(id)
      if (!dispatch) return fail('派发记录不存在')
      if (dispatch.topicSetId && !tsIdsOf(store, ws).has(dispatch.topicSetId)) return fail('派发记录不属于当前工作区')
      await store.dispatches.delete(id)
      // A relay row for a deleted dispatch is dead weight: drop it too.
      let outbox = 0
      for (const [outboxId, item] of [...store.outbox.entries()]) {
        if (item.dispatchId !== id) continue
        await store.outbox.delete(outboxId)
        outbox++
      }
      logger.info(`supermemory: webui deleted dispatch ${id} (+${outbox} outbox rows)`)
      return sendJson(res, 200, { ok: true, outbox })
    }
    case 'branch/detail': {
      const branchId = text(body.branchSessionId)
      if (!branchId) return fail('branchSessionId 不能为空')
      const wsTsIds = tsIdsOf(store, ws)
      const branchDispatches: Array<{ id: string } & Dispatch> = []
      for (const [dispatchId, row] of store.dispatches.entries()) {
        if (row.branchSessionId !== branchId) continue
        const wsTags = (row.tags ?? []).filter((t) => t.startsWith('ws:'))
        const inWs = row.topicSetId
          ? wsTsIds.has(row.topicSetId)
          : (wsTags.length === 0 || wsTags.includes('ws:' + ws))
        if (!inWs) continue
        branchDispatches.push({ id: dispatchId, ...row })
      }
      if (branchDispatches.length === 0) return fail('当前工作区未找到该分支会话')
      branchDispatches.sort(compareDispatchesNewestFirst)

      const branch = projectBranch(store, branchId, branchDispatches)
      const branchEpisodes: Array<{ id: string } & Episode> = []
      for (const [epId, ep] of store.episodes.entries()) {
        if (ep.branchSessionId !== branchId) continue
        if (ep.topicSetId && !wsTsIds.has(ep.topicSetId)) continue
        branchEpisodes.push({ id: epId, ...ep })
      }
      branchEpisodes.sort((a, b) => (b.timeEnd || b.timeStart || 0) - (a.timeEnd || a.timeStart || 0))

      const storedPath = branchDispatches.find((d) => d.transcriptPath)?.transcriptPath
      const transcriptPath = findWorkbuddyBranchTranscript(branchId, {
        storedPath,
        hubSessionId: branchDispatches[0]?.hubSessionId,
      })
      return sendJson(res, 200, {
        ok: true,
        branch,
        dispatches: branchDispatches,
        episodes: branchEpisodes,
        hasTranscript: Boolean(transcriptPath),
        transcriptPath: transcriptPath ?? '',
      })
    }
    case 'branch/transcript': {
      const branchId = text(body.branchSessionId)
      if (!branchId) return fail('branchSessionId 不能为空')
      const wsTsIds = tsIdsOf(store, ws)
      const branchDispatches: Array<{ id: string } & Dispatch> = []
      for (const [dispatchId, row] of store.dispatches.entries()) {
        if (row.branchSessionId !== branchId) continue
        const wsTags = (row.tags ?? []).filter((t) => t.startsWith('ws:'))
        const inWs = row.topicSetId
          ? wsTsIds.has(row.topicSetId)
          : (wsTags.length === 0 || wsTags.includes('ws:' + ws))
        if (!inWs) continue
        branchDispatches.push({ id: dispatchId, ...row })
      }
      if (branchDispatches.length === 0) return fail('当前工作区未找到该分支会话')
      branchDispatches.sort(compareDispatchesNewestFirst)

      const storedPath = branchDispatches.find((d) => d.transcriptPath)?.transcriptPath
      const transcriptPath = findWorkbuddyBranchTranscript(branchId, {
        storedPath,
        hubSessionId: branchDispatches[0]?.hubSessionId,
      })
      if (transcriptPath) {
        const messages = readWorkbuddyFullTranscript(transcriptPath)
        if (messages.length > 0) {
          return sendJson(res, 200, { ok: true, source: 'jsonl', path: transcriptPath, messages })
        }
      }

      // Graceful fallback when raw JSONL is unavailable (e.g. DSH or cleaned logs):
      // reconstruct chronological Q&A from archived dispatches & episodes.
      const fallback: TranscriptEntry[] = []
      let seq = 0
      const chrono = [...branchDispatches].reverse()
      const branchEpisodes: Episode[] = []
      for (const [, ep] of store.episodes.entries()) {
        if (ep.branchSessionId !== branchId) continue
        if (ep.topicSetId && !wsTsIds.has(ep.topicSetId)) continue
        branchEpisodes.push(ep)
      }
      branchEpisodes.sort((a, b) => (a.timeStart || 0) - (b.timeStart || 0))
      for (const d of chrono) {
        if (d.task) {
          fallback.push({
            seq: ++seq,
            role: 'user',
            timestamp: d.createdAt ? new Date(d.createdAt).toISOString() : undefined,
            text: d.task,
          })
        }
        if (d.handoff) {
          fallback.push({
            seq: ++seq,
            role: 'assistant',
            timestamp: d.updatedAt ? new Date(d.updatedAt).toISOString() : undefined,
            text: d.handoff,
          })
        }
      }
      for (const ep of branchEpisodes) {
        const bodyText = ep.result || ep.summary
        if (bodyText && !fallback.some((m) => m.role === 'assistant' && m.text === bodyText)) {
          fallback.push({
            seq: ++seq,
            role: 'assistant',
            timestamp: ep.timeEnd ? new Date(ep.timeEnd).toISOString() : undefined,
            text: bodyText,
          })
        }
      }
      return sendJson(res, 200, { ok: true, source: 'archived', path: '', messages: fallback })
    }
    case 'branch/update': {
      const branchId = text(body.branchSessionId)
      if (!branchId) return fail('branchSessionId 不能为空')
      const newTitle = body.title !== undefined ? text(body.title).slice(0, 80) : undefined
      const hasTopicSet = body.topicSetId !== undefined
      const nextTopicSetId = hasTopicSet ? text(body.topicSetId) : undefined
      if (nextTopicSetId) {
        const targetTs = store.topicsets.get(nextTopicSetId)
        if (!targetTs || targetTs.workspaceKey !== ws) return fail('目标话题集不存在')
      }
      const wsTsIds = tsIdsOf(store, ws)
      const now = Date.now()
      let updatedDispatches = 0
      let matchedAny = false
      let fallbackTitle = ''
      for (const [dispatchId, row] of [...store.dispatches.entries()]) {
        if (row.branchSessionId !== branchId) continue
        const wsTags = (row.tags ?? []).filter((t) => t.startsWith('ws:'))
        const inWs = row.topicSetId
          ? wsTsIds.has(row.topicSetId)
          : (wsTags.length === 0 || wsTags.includes('ws:' + ws))
        if (!inWs) continue
        matchedAny = true
        if (!fallbackTitle && row.title) fallbackTitle = row.title
        await store.dispatches.update(dispatchId, (cur) => ({
          ...cur,
          ...(newTitle ? { title: newTitle } : {}),
          ...(hasTopicSet ? { topicSetId: nextTopicSetId || undefined } : {}),
          updatedAt: now,
        }))
        updatedDispatches++
      }
      if (!matchedAny) return fail('当前工作区未找到该分支会话')

      // Sync TopicSet member list (rename existing member or move across sets).
      for (const [tsId, ts] of [...store.topicsets.entries()]) {
        if (ts.workspaceKey !== ws) continue
        const hasMember = ts.members.some((m) => m.sessionId === branchId)
        if (hasTopicSet && tsId !== nextTopicSetId && hasMember) {
          await store.topicsets.update(tsId, (cur) => ({
            ...cur,
            members: cur.members.filter((m) => m.sessionId !== branchId),
            updatedAt: now,
          }))
        } else if (hasMember && newTitle) {
          await store.topicsets.update(tsId, (cur) => ({
            ...cur,
            members: cur.members.map((m) => (m.sessionId === branchId ? { ...m, title: newTitle } : m)),
            updatedAt: now,
          }))
        }
      }
      if (nextTopicSetId) {
        const target = store.topicsets.get(nextTopicSetId)
        if (target && !target.members.some((m) => m.sessionId === branchId)) {
          await store.topicsets.update(nextTopicSetId, (cur) => ({
            ...cur,
            members: [...cur.members, {
              sessionId: branchId,
              kind: 'fork',
              title: newTitle || fallbackTitle || '',
              summary: '',
              status: 'idle',
              modelOverridden: false,
              lastActiveAt: now,
            }],
            lastActiveAt: now,
            updatedAt: now,
          }))
        }
      }
      if (hasTopicSet) {
        for (const [epId, ep] of [...store.episodes.entries()]) {
          if (ep.branchSessionId !== branchId) continue
          if (ep.topicSetId && !wsTsIds.has(ep.topicSetId)) continue
          await store.episodes.update(epId, (cur) => ({
            ...cur,
            topicSetId: nextTopicSetId || undefined,
          }))
        }
      }
      logger.info(`supermemory: webui updated branch ${branchId} (${updatedDispatches} dispatches)`)
      return sendJson(res, 200, { ok: true, updatedDispatches })
    }
    case 'branch/delete': {
      const branchId = text(body.branchSessionId)
      if (!branchId) return fail('branchSessionId 不能为空')
      const wsTsIds = tsIdsOf(store, ws)
      const deletedDispatchIds = new Set<string>()
      for (const [dispatchId, row] of [...store.dispatches.entries()]) {
        if (row.branchSessionId !== branchId) continue
        const wsTags = (row.tags ?? []).filter((t) => t.startsWith('ws:'))
        const inWs = row.topicSetId
          ? wsTsIds.has(row.topicSetId)
          : (wsTags.length === 0 || wsTags.includes('ws:' + ws))
        if (!inWs) continue
        await store.dispatches.delete(dispatchId)
        deletedDispatchIds.add(dispatchId)
      }
      if (deletedDispatchIds.size === 0) return fail('当前工作区未找到该分支会话')

      let outbox = 0
      for (const [outboxId, item] of [...store.outbox.entries()]) {
        if (!item.dispatchId || !deletedDispatchIds.has(item.dispatchId)) continue
        await store.outbox.delete(outboxId)
        outbox++
      }
      const now = Date.now()
      for (const [tsId, ts] of [...store.topicsets.entries()]) {
        if (ts.workspaceKey !== ws) continue
        if (!ts.members.some((m) => m.sessionId === branchId)) continue
        await store.topicsets.update(tsId, (cur) => ({
          ...cur,
          members: cur.members.filter((m) => m.sessionId !== branchId),
          updatedAt: now,
        }))
      }
      logger.info(`supermemory: webui deleted branch ${branchId} (${deletedDispatchIds.size} dispatches, ${outbox} outbox)`)
      return sendJson(res, 200, { ok: true, dispatches: deletedDispatchIds.size, outbox })
    }
    case 'topicset/delete': {
      const id = text(body.id)
      const existing = store.topicsets.get(id)
      if (!existing || existing.workspaceKey !== ws) return fail('话题集不存在')
      // Cascade: a topic set owns its episodes, dispatches, their relay rows and
      // every routing pointer at it.
      let episodes = 0
      for (const [episodeId, episode] of [...store.episodes.entries()]) {
        if (episode.topicSetId !== id) continue
        await store.episodes.delete(episodeId)
        episodes++
      }
      const dispatchIds = new Set<string>()
      const groupIds = new Set<string>()
      for (const [dispatchId, dispatch] of [...store.dispatches.entries()]) {
        if (dispatch.topicSetId !== id) continue
        await store.dispatches.delete(dispatchId)
        dispatchIds.add(dispatchId)
        if (dispatch.groupId) groupIds.add(dispatch.groupId)
      }
      let outbox = 0
      for (const [outboxId, item] of [...store.outbox.entries()]) {
        const hit = (item.dispatchId !== undefined && dispatchIds.has(item.dispatchId))
          || (item.groupId !== undefined && groupIds.has(item.groupId))
        if (!hit) continue
        await store.outbox.delete(outboxId)
        outbox++
      }
      let routing = 0
      for (const [sessionId, record] of [...store.routing.entries()]) {
        if (record.activeTopicSetId !== id) continue
        await store.routing.delete(sessionId)
        routing++
      }
      await store.topicsets.delete(id)
      logger.info(`supermemory: webui deleted topic set ${id} (episodes ${episodes}, dispatches ${dispatchIds.size}, outbox ${outbox}, routing ${routing})`)
      return sendJson(res, 200, { ok: true, episodes, dispatches: dispatchIds.size, outbox, routing })
    }
    // ---- R22 能力（capability）：注册 / 一键执行 / 启用停用 / 删除 ----
    case 'tool/register': {
      const result = await registerCapability(ctx, store, {
        name: text(body.name),
        title: text(body.title) || undefined,
        description: text(body.description),
        entry: text(body.entry),
        doc: text(body.doc) || undefined,
        scope: text(body.scope) || undefined,
        runnable: body.runnable === undefined ? undefined : Boolean(body.runnable),
        dryRunArg: text(body.dryRunArg) || undefined,
        writeConfirm: body.writeConfirm === undefined ? undefined : Boolean(body.writeConfirm),
        tags: list(body.tags),
      }, ws)
      if (result.status === 'error') return fail(result.message)
      logger.info(`supermemory: webui registered capability ${result.name}`)
      return sendJson(res, 200, { ok: true, id: result.id, name: result.name, message: result.message })
    }
    case 'tool/run': {
      const id = text(body.id)
      const record = store.toolMemory.get(id)
      if (!record) return fail('能力不存在')
      if (!toolRowInWorkspace(record, ws)) return fail('能力不属于当前工作区')
      const parsed = readCapabilityRow(record, id)
      if (!parsed) return fail('能力定义损坏，无法执行')
      if (parsed.record.kind !== 'capability' || !parsed.record.entry) return fail('该能力仅知识，没有执行面')
      const result = runCapability(parsed.record, {
        ...(body.dryRun === undefined ? {} : { dryRun: Boolean(body.dryRun) }),
        ...(body.confirm === undefined ? {} : { confirm: Boolean(body.confirm) }),
      })
      if (result.status !== 'needs-confirm') await bumpCapabilityRun(store, id, result)
      logger.info(`supermemory: webui ran capability ${parsed.record.name} (${result.status}, exit ${result.exitCode ?? '-'})`)
      return sendJson(res, 200, { ok: true, ...result })
    }
    case 'tool/enable-entry': {
      const id = text(body.id)
      const existing = store.toolMemory.get(id)
      if (!existing) return fail('能力不存在')
      if (!toolRowInWorkspace(existing, ws)) return fail('能力不属于当前工作区')
      const result = await enableCapabilityEntryDraft(ctx, store, id)
      if (result.status === 'error') return fail(result.message)
      return sendJson(res, 200, { ok: true, message: result.message })
    }
    case 'proposal/accept': {
      const id = text(body.id)
      const existing = store.toolMemory.get(id)
      if (!existing) return fail('提案不存在')
      if (!toolRowInWorkspace(existing, ws)) return fail('提案不属于当前工作区')
      const result = await acceptCapabilityProposal(ctx, store, id)
      if (result.status === 'error') return fail(result.message)
      return sendJson(res, 200, { ok: true, message: result.message, id: result.id, entryDraft: Boolean(result.entryDraft) })
    }
    case 'proposal/decline': {
      const id = text(body.id)
      const existing = store.toolMemory.get(id)
      if (!existing) return fail('提案不存在')
      if (!toolRowInWorkspace(existing, ws)) return fail('提案不属于当前工作区')
      const result = await declineCapabilityProposal(store, id)
      if (result.status === 'error') return fail(result.message)
      return sendJson(res, 200, { ok: true, message: result.message })
    }
    case 'tool/status': {
      const id = text(body.id)
      const status = body.status === 'active' || body.status === 'retired' ? body.status : undefined
      if (!status) return fail('status 必须是 active 或 retired')
      const existing = store.toolMemory.get(id)
      if (!existing) return fail('能力不存在')
      if (!toolRowInWorkspace(existing, ws)) return fail('能力不属于当前工作区')
      const result = await setCapabilityEnabled(ctx, store, id, status === 'active')
      if (result.status === 'error') return fail(result.message)
      logger.info(`supermemory: webui capability ${id} -> ${status}`)
      return sendJson(res, 200, { ok: true, message: result.message })
    }
    case 'tool/delete': {
      const id = text(body.id)
      const existing = store.toolMemory.get(id)
      if (!existing) return fail('能力不存在')
      if (!toolRowInWorkspace(existing, ws)) return fail('能力不属于当前工作区')
      const result = await deleteCapability(ctx, store, id)
      if (result.status === 'error') return fail(result.message)
      logger.info(`supermemory: webui deleted capability ${id}`)
      return sendJson(res, 200, { ok: true, message: result.message })
    }
    default:
      return sendJson(res, 404, { ok: false, error: `unknown api route: ${route}` })
  }
}

/** Workspace inventory for the console's workspace selector. */
function listWorkspaces(store: Store): Array<{ key: string; topicsets: number; memories: number; requirements: number; episodes: number; filemap: number }> {
  const rows = new Map<string, { key: string; topicsets: number; memories: number; requirements: number; episodes: number; filemap: number }>()
  const row = (key: string) => {
    let found = rows.get(key)
    if (!found) { found = { key, topicsets: 0, memories: 0, requirements: 0, episodes: 0, filemap: 0 }; rows.set(key, found) }
    return found
  }
  const topicSetsByWs = new Map<string, Set<string>>()
  for (const [id, t] of store.topicsets.entries()) {
    row(t.workspaceKey).topicsets++
    const ids = topicSetsByWs.get(t.workspaceKey) ?? new Set<string>()
    ids.add(id)
    topicSetsByWs.set(t.workspaceKey, ids)
  }
  for (const [, m] of store.memories.entries()) row(m.workspaceKey).memories++
  for (const [, r] of store.requirements.entries()) row(r.workspaceKey).requirements++
  for (const [, f] of store.filemap.entries()) row(f.workspaceKey).filemap++
  for (const [, e] of store.episodes.entries()) {
    const key = e.topicSetId ? findWsOfTopicSet(topicSetsByWs, e.topicSetId) : undefined
    if (key) row(key).episodes++
  }
  return [...rows.values()].sort((a, b) =>
    (b.topicsets + b.memories + b.requirements + b.filemap) - (a.topicsets + a.memories + a.requirements + a.filemap))
}

function findWsOfTopicSet(map: Map<string, Set<string>>, topicSetId: string): string | undefined {
  for (const [ws, ids] of map) if (ids.has(topicSetId)) return ws
  return undefined
}

/**
 * Full snapshot for one workspace. Workspace-scoped tables are filtered by
 * `workspaceKey`; episodes/dispatches/outbox join through their topic set;
 * routing and workspace-free tool memories stay global (session/global scope).
 */
/**
 * A3: 一条 tool_memory 行是否属于当前工作区。能力按行级归属或 scope 推导
 * （composite.capabilityAppliesToWorkspace 同一语义）；序列组合工具无归属
 * 无 scope = 全局。
 */
function toolRowInWorkspace(record: ToolMemory, ws: string): boolean {
  const parsed = readCapabilityRow(record)
  if (!parsed) return true // legacy sequence rows are retired/global
  return capabilityAppliesToWorkspace(parsed.record, ws, record.workspaceKey)
}

function buildState(store: Store, ws: string) {
  const topicsets: Array<{ id: string } & TopicSet> = []
  for (const [id, t] of store.topicsets.entries()) {
    if (t.workspaceKey !== ws) continue
    topicsets.push({ id, ...t })
  }
  topicsets.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  const tsIds = new Set(topicsets.map((t) => t.id))

  const memories: Array<{ id: string } & Memory> = []
  for (const [id, m] of store.memories.entries()) if (m.workspaceKey === ws) memories.push({ id, ...m })
  memories.sort((a, b) => b.updatedAt - a.updatedAt)

  // R30 需求②: 记忆集合（两级导航第一级）。旧介质没有集合表时为空数组，
  // 前端退化为平铺（与集合上线前的管理台一致）。
  const memoryCollections: Array<{ id: string } & MemoryCollection> = []
  for (const [id, c] of store.memoryCollections?.entries() ?? []) {
    if (c.workspaceKey !== ws) continue
    memoryCollections.push({ id, ...c })
  }
  memoryCollections.sort((a, b) => b.updatedAt - a.updatedAt)

  const requirements: Array<{ id: string } & Requirement> = []
  for (const [id, r] of store.requirements.entries()) if (r.workspaceKey === ws) requirements.push({ id, ...r })
  requirements.sort((a, b) => b.createdAt - a.createdAt)

  const signals: Array<{ id: string } & Signal> = []
  for (const [id, s] of store.signals.entries()) if (s.workspaceKey === ws) signals.push({ id, ...s })
  signals.sort((a, b) => b.lastSeen - a.lastSeen)

  const filemap: Array<{ id: string } & FileMapEntry> = []
  for (const [id, f] of store.filemap.entries()) if (f.workspaceKey === ws) filemap.push({ id, ...f })
  filemap.sort((a, b) => a.path.localeCompare(b.path))

  const episodes: Array<{ id: string } & Episode> = []
  for (const [id, e] of store.episodes.entries()) {
    if (e.topicSetId && !tsIds.has(e.topicSetId)) continue
    episodes.push({ id, ...e })
  }
  episodes.sort((a, b) => b.timeStart - a.timeStart)

  const dispatches: Array<{ id: string } & Dispatch> = []
  for (const [id, d] of store.dispatches.entries()) {
    if (d.topicSetId) {
      if (!tsIds.has(d.topicSetId)) continue
    } else {
      const wsTags = (d.tags ?? []).filter((t) => t.startsWith('ws:'))
      if (wsTags.length > 0 && !wsTags.includes('ws:' + ws)) continue
    }
    dispatches.push({ id, ...d })
  }
  dispatches.sort((a, b) => b.createdAt - a.createdAt)
  const dispatchIds = new Set(dispatches.map((d) => d.id))
  const groupIds = new Set(dispatches.map((d) => d.groupId).filter((g): g is string => !!g))

  const outbox: Array<{ id: string } & OutboxItem> = []
  for (const [id, o] of store.outbox.entries()) {
    if (o.dispatchId && !dispatchIds.has(o.dispatchId)) continue
    if (!o.dispatchId && o.groupId && !groupIds.has(o.groupId)) continue
    if (!o.dispatchId && !o.groupId) continue
    outbox.push({ id, ...o })
  }
  outbox.sort((a, b) => b.enqueuedAt - a.enqueuedAt)

  const toolMemory: Array<{ id: string } & ToolMemory> = []
  for (const [id, t] of store.toolMemory.entries()) {
    // A3: 与面板/memory_toolize 同一判定——能力按行级归属或 scope 推导过滤，
    // 序列组合工具（无归属无 scope）是全局的，任何工作区都展示。
    if (!toolRowInWorkspace(t, ws)) continue
    toolMemory.push({ id, ...t })
  }
  toolMemory.sort((a, b) => a.trigger.localeCompare(b.trigger))

  const routing: Array<{ sessionId: string } & Routing> = []
  for (const [sessionId, r] of store.routing.entries()) routing.push({ sessionId, ...r })
  routing.sort((a, b) => b.updatedAt - a.updatedAt)

  return { generatedAt: Date.now(), workspace: ws, topicsets, memories, memoryCollections, episodes, requirements, dispatches, outbox, signals, toolMemory, filemap, routing }
}

// ---------- small helpers ----------

/** Topic-set ids of one workspace: episodes/dispatches join through them. */
function tsIdsOf(store: Store, ws: string): Set<string> {
  const ids = new Set<string>()
  for (const [id, topicSet] of store.topicsets.entries()) {
    if (topicSet.workspaceKey === ws) ids.add(id)
  }
  return ids
}

function countWs<V extends { workspaceKey?: string }>(entries: IterableIterator<[string, V]>, ws: string): number {
  let n = 0
  for (const [, v] of entries) if (v.workspaceKey === ws) n++
  return n
}

/** Accept a string (comma separated, EN/CN) or a string array. */
function list(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean)
  if (typeof value === 'string') return value.split(/[,，]/).map((v) => v.trim()).filter(Boolean)
  return []
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

async function readJsonBody(req: IncomingMessage): Promise<Json> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = chunk as Buffer
    size += buf.length
    if (size > MAX_BODY_BYTES) throw new Error('request body too large')
    chunks.push(buf)
  }
  if (size === 0) return {}
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('body must be a JSON object')
  return parsed as Json
}

function sendText(res: ServerResponse, status: number, body: string, type: string, head: boolean, cors = true): void {
  const buf = Buffer.from(body, 'utf8')
  const headers: Record<string, string> = {
    'content-type': type,
    'cache-control': 'no-store',
    'content-length': String(buf.length),
  }
  if (cors) {
    // Only JSON API answers need CORS: the sandboxed sidebar iframe has an
    // opaque origin, so its fetch() preflights. Static documents/scripts do not,
    // and marking them CORS-open would let any web page read the shell.
    headers['access-control-allow-origin'] = '*'
    headers['access-control-allow-methods'] = 'GET, POST, HEAD, OPTIONS'
    headers['access-control-allow-headers'] = 'x-sm-key, content-type'
  }
  res.writeHead(status, headers)
  if (head) res.end()
  else res.end(buf)
}

/** CORS preflight answer (204, no body). */
function sendCors(res: ServerResponse): void {
  res.writeHead(204, {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, HEAD, OPTIONS',
    'access-control-allow-headers': 'x-sm-key, content-type',
    'access-control-max-age': '600',
    'content-length': '0',
  })
  res.end()
}

function sendJson(res: ServerResponse, status: number, value: unknown, head = false): void {
  sendText(res, status, JSON.stringify(value), 'application/json; charset=utf-8', head)
}
