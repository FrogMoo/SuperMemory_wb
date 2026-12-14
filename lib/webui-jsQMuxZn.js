import { t as __exportAll } from "./rolldown-runtime-BJohB4LM.js";
import { t as buildExport } from "./export--cqe5b8v.js";
import { r as scanWorkspace } from "./filemap-CnPCUHrp.js";
import { F as mergeTags, I as normalizeTags, N as assessConclusion, P as deriveTitle, R as tagsOfBody, i as collectionWritePolicy, l as resolveCollectionForEntry, u as touchCollection } from "./memory-collections-eHnoVX5D.js";
import { J as clipEllipsis, T as listWorkspaceBranches, a as memoryHistoryOf, c as updateMemoryVersioned, g as listHubSessions, i as memoryContentUnchanged, r as findMemoryByKey, t as createMemoryVersioned } from "./memory-versions-DPwfJjCb.js";
import { A as readCapabilityRow, G as fillTopicShapeOnCreate, K as noteTopicSetActivated, _ as bumpCapabilityRun, a as registerCapability, c as acceptProposal, i as enableCapabilityEntryDraft, n as deleteCapability, o as setCapabilityEnabled, u as declineProposal, w as capabilityAppliesToWorkspace, x as runCapability } from "./capability-DMw91Ral.js";
import { C as touchTopicSet, l as createTopicSet, y as setRouting } from "./clip-CH86XEr9.js";
import { r as workspaceKeyOf, t as newId } from "./store-B-_UY2pi.js";
import { statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
// src/webui.ts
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
var webui_exports = /* @__PURE__ */ __exportAll({ getWebui: () => getWebui });
/** Route prefix owned by this module (a host web-server named prefix route). */
const PREFIX = "/supermemory";
/** Hard cap for JSON request bodies. */
const MAX_BODY_BYTES = 1048576;
let active;
/** The live handle, read by the `/memory ui` command and the `memory_ui` tool. */
function getWebui() {
	return active;
}
/** Attach the console; returns the effect disposer. */
function attachWebui(ctx, store, config, logger) {
	if (!config.enabled || !store) return () => {};
	const theStore = store;
	const theCtx = ctx;
	const collectionPolicy = collectionWritePolicy(config.collectionProfile);
	const token = config.token === "off" ? "" : config.token || randomUUID();
	const staticDir = resolveStaticDir();
	const router = async (req, res) => {
		const url = new URL(req.url ?? "/", "http://127.0.0.1");
		const sub = url.pathname === PREFIX ? "/" : url.pathname.startsWith(PREFIX) ? url.pathname.slice(12) : void 0;
		const head = req.method === "HEAD";
		const authorized = !token || req.headers["x-sm-key"] === token || url.searchParams.get("k") === token;
		if (req.method === "OPTIONS") return sendCors(res);
		try {
			if (sub === void 0) return sendJson(res, 404, {
				ok: false,
				error: "not found"
			}, head);
			if (sub.startsWith("/api/")) {
				if (!authorized) return sendJson(res, 401, {
					ok: false,
					error: "unauthorized — reopen the console via /memory ui"
				}, head);
				const route = sub.slice(5);
				const readOnly = route === "workspaces" || route === "state";
				let body;
				if (req.method === "POST") try {
					body = await readJsonBody(req);
				} catch (bodyError) {
					const message = bodyError instanceof Error ? bodyError.message : String(bodyError);
					return sendJson(res, message.includes("too large") ? 413 : 400, {
						ok: false,
						error: message
					}, head);
				}
				else if (req.method === "GET" && readOnly) body = Object.fromEntries(url.searchParams.entries());
				else return sendJson(res, 405, {
					ok: false,
					error: readOnly ? "GET or POST required" : "POST required"
				}, head);
				return await handleApi(res, route, body, theStore, logger, theCtx, collectionPolicy);
			}
			if (req.method !== "GET" && !head) return sendJson(res, 405, {
				ok: false,
				error: "GET required"
			}, head);
			return await serveStatic(res, sub, head, staticDir, authorized ? token : "");
		} catch (error) {
			logger.warn(`supermemory: web console request failed: ${String(error).slice(0, 200)}`);
			return sendJson(res, 500, {
				ok: false,
				error: "internal error"
			}, head);
		}
	};
	const webServer = config.carrier === "auto" ? ctx.get("webServer") : void 0;
	let carrier;
	if (webServer) carrier = {
		kind: "host-webServer",
		port: () => webServer.port,
		register: (handler) => webServer.register({
			kind: "prefix",
			path: PREFIX,
			handler
		})
	};
	else {
		const server = createServer((req, res) => {
			router(req, res).catch(() => {});
		});
		let ownPort = 0;
		const readPort = () => {
			const addr = server.address();
			return addr && typeof addr === "object" ? addr.port : 0;
		};
		server.on("listening", () => {
			ownPort = readPort();
		});
		server.on("error", (error) => {
			logger.warn(`supermemory: console server error: ${String(error).slice(0, 160)}`);
		});
		try {
			server.listen(0, "127.0.0.1");
			carrier = {
				kind: "own-http",
				port: () => ownPort || readPort(),
				register: () => () => {},
				close: () => {
					server.closeAllConnections?.();
					server.close();
				}
			};
			logger.info(config.carrier === "auto" ? "supermemory: ctx.webServer unavailable — console served from own loopback server" : "supermemory: console served from own loopback server (carrier=own, sidebar-openable origin)");
		} catch (error) {
			logger.warn(`supermemory: web console disabled — no HTTP carrier: ${String(error).slice(0, 120)}`);
		}
	}
	if (!carrier) return () => {};
	const theCarrier = carrier;
	const base = () => `http://127.0.0.1:${theCarrier.port()}${PREFIX}/`;
	const handle = {
		enabled: true,
		get port() {
			return theCarrier.port();
		},
		url: (sessionId, workspaceKey) => {
			const params = new URLSearchParams();
			if (token) params.set("k", token);
			if (sessionId) params.set("session", sessionId);
			if (workspaceKey) params.set("ws", workspaceKey);
			const query = params.toString();
			return query ? `${base()}?${query}` : base();
		}
	};
	return ctx.effect(() => {
		const disposeRoute = theCarrier.register(router);
		active = handle;
		logger.info(`supermemory: web console at ${base()} (carrier: ${theCarrier.kind})`);
		return () => {
			disposeRoute();
			if (theCarrier.kind === "own-http") theCarrier.close();
			if (active === handle) active = void 0;
		};
	}, "supermemory: web-console");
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
function resolveStaticDir(from = import.meta.url) {
	for (const candidate of ["../src/web/", "../web/"]) try {
		const dir = fileURLToPath(new URL(candidate, from));
		if (statSync(join(dir, "index.html")).isFile()) return dir;
	} catch {}
	return fileURLToPath(new URL("../src/web/", from));
}
const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8"
};
/**
* Serve the console shell and its two assets; everything else 404s.
*
* Exported (with `resolveStaticDir`) so the release-shape smoke can drive the
* exact serving path against an installed-package asset directory instead of
* the repo checkout. The HTTP surface below is unchanged.
*/
async function serveStatic(res, sub, head, staticDir, token) {
	if (sub === "/" || sub === "/index.html") {
		let html;
		try {
			html = await readFile(join(staticDir, "index.html"), "utf8");
		} catch {
			html = fallbackHtml();
		}
		return sendText(res, 200, injectToken(html, token), MIME[".html"], head, false);
	}
	const name = sub === "/app.js" ? "app.js" : sub === "/style.css" ? "style.css" : void 0;
	if (!name) return sendJson(res, 404, {
		ok: false,
		error: "not found"
	}, head);
	const ext = name.slice(name.lastIndexOf("."));
	try {
		return sendText(res, 200, await readFile(join(staticDir, name), "utf8"), MIME[ext] ?? "text/plain; charset=utf-8", head, false);
	} catch {
		return sendJson(res, 404, {
			ok: false,
			error: "asset missing — src/web/ not installed"
		}, head);
	}
}
/** Stamp the per-start token into the shell so app.js can echo it back. */
function injectToken(html, token) {
	const meta = token ? `<meta name="sm-token" content="${token}">` : "<meta name=\"sm-token\" content=\"\">";
	if (/<meta name="sm-token"[^>]*>/.test(html)) return html.replace(/<meta name="sm-token"[^>]*>/, meta);
	return html.replace("<head>", `<head>
    ${meta}`);
}
/** Shown when the bundle ships without `src/web/`. */
function fallbackHtml() {
	return "<!doctype html><html><head><meta charset=\"utf-8\"><title>SuperMemory</title></head><body style=\"background:#151517;color:#f9fafb;font-family:system-ui;padding:24px\"><h3>SuperMemory 管理台</h3><p>静态资源缺失：请在插件目录保留 <code>src/web/</code>（index.html / app.js / style.css）。</p></body></html>";
}
/** Every mutating endpoint validates the target row against `ws` first. */
async function handleApi(res, route, body, store, logger, ctx, writePolicy = collectionWritePolicy(void 0)) {
	const ws = text(body.ws);
	const fail = (error) => sendJson(res, 400, {
		ok: false,
		error
	});
	if (route !== "workspaces" && !ws) return fail("ws 不能为空");
	switch (route) {
		case "workspaces": return sendJson(res, 200, {
			ok: true,
			workspaces: listWorkspaces(store)
		});
		case "state": {
			if (!ws) return fail("ws 不能为空");
			let hubs = [];
			if (ctx) try {
				hubs = await listHubSessions(ctx, store, ws);
			} catch {}
			let hubBranches = [];
			try {
				hubBranches = listWorkspaceBranches(store, ws);
			} catch {}
			return sendJson(res, 200, {
				ok: true,
				...buildState(store, ws),
				hubs,
				hubBranches
			});
		}
		case "memory/create": {
			const memText = text(body.text);
			if (!memText) return fail("text 不能为空");
			const verdict = assessConclusion(memText);
			if (!verdict.ok) return fail(verdict.message);
			const now = Date.now();
			const title = text(body.title).slice(0, 48) || deriveTitle(memText);
			const keywords = mergeTags(normalizeTags(list(body.keywords)), tagsOfBody(memText));
			const stableKey = text(body.key) || void 0;
			if (stableKey) {
				const sameKey = findMemoryByKey(store, ws, stableKey);
				if (sameKey) {
					if (memoryContentUnchanged(sameKey[1], {
						title,
						text: memText,
						tags: keywords
					})) return sendJson(res, 200, {
						ok: true,
						id: sameKey[0],
						message: `该 key 已存相同内容，未重复写入（当前 v${sameKey[1].version ?? 1}）。`
					});
					const assignment = await resolveCollectionForEntry(store, ws, {
						title,
						keywords,
						text: memText
					}, {
						now,
						...ctx ? { deps: {
							ctx,
							logger
						} } : {},
						...writePolicy
					});
					if ("error" in assignment) return fail(assignment.error);
					const result = await updateMemoryVersioned(store, ws, sameKey[0], {
						title,
						text: memText,
						tags: keywords,
						...assignment.collectionId ? { collectionId: assignment.collectionId } : {}
					}, now);
					if (!result) return fail("key 对应的记忆不存在");
					if (result.status === "unchanged") return sendJson(res, 200, {
						ok: true,
						id: sameKey[0],
						message: `该 key 已存相同内容，未重复写入（当前 v${result.version}）。`
					});
					if (assignment.collectionId) await touchCollection(store, assignment.collectionId, now);
					return sendJson(res, 200, {
						ok: true,
						id: sameKey[0],
						message: `已更新到 v${result.version}（旧版本已归档）。`
					});
				}
			}
			const assignment = await resolveCollectionForEntry(store, ws, {
				title,
				keywords,
				text: memText
			}, {
				now,
				...ctx ? { deps: {
					ctx,
					logger
				} } : {},
				...writePolicy
			});
			if ("error" in assignment) return fail(assignment.error);
			const id = await createMemoryVersioned(store, ws, {
				title,
				text: memText,
				tags: keywords,
				...stableKey ? { key: stableKey } : {},
				...assignment.collectionId ? { collectionId: assignment.collectionId } : {},
				sourceSessionId: text(body.sessionId) || "webui",
				sourceSeq: 0
			}, now);
			if (assignment.collectionId) await touchCollection(store, assignment.collectionId, now);
			logger.info(`supermemory: webui created memory ${id}`);
			return sendJson(res, 200, {
				ok: true,
				id
			});
		}
		case "memory/update": {
			const id = text(body.id);
			const existing = store.memories.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("记忆不存在");
			const memText = text(body.text);
			if (memText) {
				const verdict = assessConclusion(memText);
				if (!verdict.ok) return fail(verdict.message);
			}
			const result = await updateMemoryVersioned(store, ws, id, {
				...memText ? { text: memText } : {},
				...body.title !== void 0 ? { title: text(body.title).slice(0, 48) || deriveTitle(memText || existing.text) } : {},
				...body.keywords !== void 0 ? { tags: mergeTags(normalizeTags(list(body.keywords)), tagsOfBody(memText || existing.text)) } : {},
				...body.key !== void 0 ? { key: text(body.key) || void 0 } : {}
			});
			if (!result) return fail("记忆不存在");
			logger.info(`supermemory: webui updated memory ${id} -> v${result.version}`);
			return sendJson(res, 200, {
				ok: true,
				version: result.version
			});
		}
		case "memory/history": {
			const id = text(body.id);
			const existing = store.memories.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("记忆不存在");
			return sendJson(res, 200, {
				ok: true,
				id,
				versions: memoryHistoryOf(store, id).map((row) => ({
					version: row.version,
					updatedAt: row.updatedAt,
					title: row.title ?? "",
					tags: [...row.tags ?? []],
					text: row.text,
					changeType: row.changeType,
					...row.collectionId ? { collectionId: row.collectionId } : {}
				}))
			});
		}
		case "memory/status": {
			const id = text(body.id);
			const status = body.status === "active" || body.status === "superseded" ? body.status : void 0;
			if (!status) return fail("status 必须是 active 或 superseded");
			const existing = store.memories.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("记忆不存在");
			await store.memories.update(id, (r) => ({
				...r,
				status,
				updatedAt: Date.now()
			}));
			logger.info(`supermemory: webui memory ${id} -> ${status}`);
			return sendJson(res, 200, { ok: true });
		}
		case "memory/delete": {
			const id = text(body.id);
			const existing = store.memories.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("记忆不存在");
			await store.memories.delete(id);
			logger.info(`supermemory: webui deleted memory ${id}`);
			return sendJson(res, 200, { ok: true });
		}
		case "requirement/create": {
			const reqText = text(body.text);
			if (!reqText) return fail("text 不能为空");
			const id = newId("req");
			const now = Date.now();
			const record = {
				topicSetId: text(body.topicSetId) || void 0,
				workspaceKey: ws,
				text: reqText,
				constraints: list(body.constraints),
				status: "open",
				sourceSessionId: text(body.sessionId) || "webui",
				sourceSeq: 0,
				createdAt: now
			};
			await store.requirements.put(id, record);
			logger.info(`supermemory: webui created requirement ${id}`);
			return sendJson(res, 200, {
				ok: true,
				id
			});
		}
		case "requirement/update": {
			const id = text(body.id);
			const existing = store.requirements.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("需求不存在");
			const reqText = text(body.text);
			const status = body.status === "open" || body.status === "closed" ? body.status : void 0;
			await store.requirements.update(id, (r) => ({
				...r,
				...reqText ? { text: reqText } : {},
				...body.constraints !== void 0 ? { constraints: list(body.constraints) } : {},
				...body.topicSetId !== void 0 ? { topicSetId: text(body.topicSetId) || void 0 } : {},
				...status ? {
					status,
					closedAt: status === "closed" ? Date.now() : void 0
				} : {}
			}));
			logger.info(`supermemory: webui updated requirement ${id}`);
			return sendJson(res, 200, { ok: true });
		}
		case "requirement/delete": {
			const id = text(body.id);
			const existing = store.requirements.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("需求不存在");
			await store.requirements.delete(id);
			logger.info(`supermemory: webui deleted requirement ${id}`);
			return sendJson(res, 200, { ok: true });
		}
		case "topicset/create": {
			const title = text(body.title);
			if (!title) return fail("title 不能为空");
			const id = await createTopicSet(store, {
				workspaceKey: ws,
				title: clipEllipsis(title.trim(), 60),
				summary: text(body.summary) || void 0,
				keywords: list(body.keywords)
			});
			try {
				await fillTopicShapeOnCreate({
					ctx,
					store,
					logger: { warn: (msg) => logger.warn(msg) }
				}, id, text(body.summary), {
					tags: list(body.keywords).length === 0,
					summary: !text(body.summary)
				});
			} catch (error) {
				logger.warn("supermemory: webui topic-set shape generation skipped: " + String(error).slice(0, 160));
			}
			const stored = store.topicsets.get(id);
			logger.info(`supermemory: webui created topic set ${id}`);
			return sendJson(res, 200, {
				ok: true,
				id,
				title: stored?.title,
				keywords: stored?.keywords,
				summary: stored?.summary
			});
		}
		case "topicset/update": {
			const id = text(body.id);
			const existing = store.topicsets.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("话题集不存在");
			const title = text(body.title);
			const status = body.status === "active" || body.status === "archived" ? body.status : void 0;
			await store.topicsets.update(id, (r) => ({
				...r,
				...title ? { title: clipEllipsis(title.trim(), 60) } : {},
				...body.summary !== void 0 ? { summary: text(body.summary) } : {},
				...body.keywords !== void 0 ? { keywords: list(body.keywords) } : {},
				...status ? { status } : {},
				updatedAt: Date.now()
			}));
			logger.info(`supermemory: webui updated topic set ${id}`);
			return sendJson(res, 200, { ok: true });
		}
		case "topicset/activate": {
			const id = text(body.id);
			const sessionId = text(body.sessionId);
			const existing = store.topicsets.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("话题集不存在");
			if (existing.status !== "active") return fail("话题集已归档，不能激活（归档不参与匹配，也不等于删除）");
			if (!sessionId) return fail("sessionId 不能为空");
			await setRouting(store, sessionId, {
				activeTopicSetId: id,
				driftCount: 0
			});
			await touchTopicSet(store, id);
			noteTopicSetActivated({
				ctx,
				store,
				logger: { warn: (msg) => logger.warn(msg) }
			}, id);
			logger.info(`supermemory: webui activated ${id} for ${sessionId}`);
			return sendJson(res, 200, { ok: true });
		}
		case "filemap/scan": {
			const cwd = text(body.cwd);
			if (!cwd) return fail("cwd 不能为空");
			let isDir = false;
			try {
				isDir = statSync(cwd).isDirectory();
			} catch {}
			if (!isDir) return fail("cwd 不是有效目录");
			if (workspaceKeyOf(cwd) !== ws) return fail("cwd 与所选工作区不匹配");
			const result = await scanWorkspace(store, cwd);
			const total = countWs(store.filemap.entries(), ws);
			logger.info(`supermemory: webui scanned ${result.scanned} files`);
			return sendJson(res, 200, {
				ok: true,
				...result,
				total
			});
		}
		case "export": {
			const cwd = text(body.cwd);
			if (!cwd) return fail("cwd 不能为空");
			if (workspaceKeyOf(cwd) !== ws) return fail("cwd 与所选工作区不匹配");
			const result = buildExport(store, ws);
			const target = join(cwd, ".supermemory-export.md");
			await writeFile(target, result.text, "utf8");
			logger.info(`supermemory: webui exported to ${target}`);
			return sendJson(res, 200, {
				ok: true,
				path: target,
				...result
			});
		}
		case "episode/delete": {
			const id = text(body.id);
			const episode = store.episodes.get(id);
			if (!episode) return fail("梗概不存在");
			if (episode.topicSetId && !tsIdsOf(store, ws).has(episode.topicSetId)) return fail("梗概不属于当前工作区");
			await store.episodes.delete(id);
			logger.info(`supermemory: webui deleted episode ${id}`);
			return sendJson(res, 200, { ok: true });
		}
		case "dispatch/delete": {
			const id = text(body.id);
			const dispatch = store.dispatches.get(id);
			if (!dispatch) return fail("派发记录不存在");
			if (dispatch.topicSetId && !tsIdsOf(store, ws).has(dispatch.topicSetId)) return fail("派发记录不属于当前工作区");
			await store.dispatches.delete(id);
			let outbox = 0;
			for (const [outboxId, item] of [...store.outbox.entries()]) {
				if (item.dispatchId !== id) continue;
				await store.outbox.delete(outboxId);
				outbox++;
			}
			logger.info(`supermemory: webui deleted dispatch ${id} (+${outbox} outbox rows)`);
			return sendJson(res, 200, {
				ok: true,
				outbox
			});
		}
		case "topicset/delete": {
			const id = text(body.id);
			const existing = store.topicsets.get(id);
			if (!existing || existing.workspaceKey !== ws) return fail("话题集不存在");
			let episodes = 0;
			for (const [episodeId, episode] of [...store.episodes.entries()]) {
				if (episode.topicSetId !== id) continue;
				await store.episodes.delete(episodeId);
				episodes++;
			}
			const dispatchIds = /* @__PURE__ */ new Set();
			const groupIds = /* @__PURE__ */ new Set();
			for (const [dispatchId, dispatch] of [...store.dispatches.entries()]) {
				if (dispatch.topicSetId !== id) continue;
				await store.dispatches.delete(dispatchId);
				dispatchIds.add(dispatchId);
				if (dispatch.groupId) groupIds.add(dispatch.groupId);
			}
			let outbox = 0;
			for (const [outboxId, item] of [...store.outbox.entries()]) {
				if (!(item.dispatchId !== void 0 && dispatchIds.has(item.dispatchId) || item.groupId !== void 0 && groupIds.has(item.groupId))) continue;
				await store.outbox.delete(outboxId);
				outbox++;
			}
			let routing = 0;
			for (const [sessionId, record] of [...store.routing.entries()]) {
				if (record.activeTopicSetId !== id) continue;
				await store.routing.delete(sessionId);
				routing++;
			}
			await store.topicsets.delete(id);
			logger.info(`supermemory: webui deleted topic set ${id} (episodes ${episodes}, dispatches ${dispatchIds.size}, outbox ${outbox}, routing ${routing})`);
			return sendJson(res, 200, {
				ok: true,
				episodes,
				dispatches: dispatchIds.size,
				outbox,
				routing
			});
		}
		case "tool/register": {
			const result = await registerCapability(ctx, store, {
				name: text(body.name),
				title: text(body.title) || void 0,
				description: text(body.description),
				entry: text(body.entry),
				doc: text(body.doc) || void 0,
				scope: text(body.scope) || void 0,
				runnable: body.runnable === void 0 ? void 0 : Boolean(body.runnable),
				dryRunArg: text(body.dryRunArg) || void 0,
				writeConfirm: body.writeConfirm === void 0 ? void 0 : Boolean(body.writeConfirm),
				tags: list(body.tags)
			}, ws);
			if (result.status === "error") return fail(result.message);
			logger.info(`supermemory: webui registered capability ${result.name}`);
			return sendJson(res, 200, {
				ok: true,
				id: result.id,
				name: result.name,
				message: result.message
			});
		}
		case "tool/run": {
			const id = text(body.id);
			const record = store.toolMemory.get(id);
			if (!record) return fail("能力不存在");
			if (!toolRowInWorkspace(record, ws)) return fail("能力不属于当前工作区");
			const parsed = readCapabilityRow(record, id);
			if (!parsed) return fail("能力定义损坏，无法执行");
			if (parsed.record.kind !== "capability" || !parsed.record.entry) return fail("该能力仅知识，没有执行面");
			const result = runCapability(parsed.record, {
				...body.dryRun === void 0 ? {} : { dryRun: Boolean(body.dryRun) },
				...body.confirm === void 0 ? {} : { confirm: Boolean(body.confirm) }
			});
			if (result.status !== "needs-confirm") await bumpCapabilityRun(store, id, result);
			logger.info(`supermemory: webui ran capability ${parsed.record.name} (${result.status}, exit ${result.exitCode ?? "-"})`);
			return sendJson(res, 200, {
				ok: true,
				...result
			});
		}
		case "tool/enable-entry": {
			const id = text(body.id);
			const existing = store.toolMemory.get(id);
			if (!existing) return fail("能力不存在");
			if (!toolRowInWorkspace(existing, ws)) return fail("能力不属于当前工作区");
			const result = await enableCapabilityEntryDraft(ctx, store, id);
			if (result.status === "error") return fail(result.message);
			return sendJson(res, 200, {
				ok: true,
				message: result.message
			});
		}
		case "proposal/accept": {
			const id = text(body.id);
			const existing = store.toolMemory.get(id);
			if (!existing) return fail("提案不存在");
			if (!toolRowInWorkspace(existing, ws)) return fail("提案不属于当前工作区");
			const result = await acceptProposal(ctx, store, id);
			if (result.status === "error") return fail(result.message);
			return sendJson(res, 200, {
				ok: true,
				message: result.message,
				id: result.id,
				entryDraft: Boolean(result.entryDraft)
			});
		}
		case "proposal/decline": {
			const id = text(body.id);
			const existing = store.toolMemory.get(id);
			if (!existing) return fail("提案不存在");
			if (!toolRowInWorkspace(existing, ws)) return fail("提案不属于当前工作区");
			const result = await declineProposal(store, id);
			if (result.status === "error") return fail(result.message);
			return sendJson(res, 200, {
				ok: true,
				message: result.message
			});
		}
		case "tool/status": {
			const id = text(body.id);
			const status = body.status === "active" || body.status === "retired" ? body.status : void 0;
			if (!status) return fail("status 必须是 active 或 retired");
			const existing = store.toolMemory.get(id);
			if (!existing) return fail("能力不存在");
			if (!toolRowInWorkspace(existing, ws)) return fail("能力不属于当前工作区");
			const result = await setCapabilityEnabled(ctx, store, id, status === "active");
			if (result.status === "error") return fail(result.message);
			logger.info(`supermemory: webui capability ${id} -> ${status}`);
			return sendJson(res, 200, {
				ok: true,
				message: result.message
			});
		}
		case "tool/delete": {
			const id = text(body.id);
			const existing = store.toolMemory.get(id);
			if (!existing) return fail("能力不存在");
			if (!toolRowInWorkspace(existing, ws)) return fail("能力不属于当前工作区");
			const result = await deleteCapability(ctx, store, id);
			if (result.status === "error") return fail(result.message);
			logger.info(`supermemory: webui deleted capability ${id}`);
			return sendJson(res, 200, {
				ok: true,
				message: result.message
			});
		}
		default: return sendJson(res, 404, {
			ok: false,
			error: `unknown api route: ${route}`
		});
	}
}
/** Workspace inventory for the console's workspace selector. */
function listWorkspaces(store) {
	const rows = /* @__PURE__ */ new Map();
	const row = (key) => {
		let found = rows.get(key);
		if (!found) {
			found = {
				key,
				topicsets: 0,
				memories: 0,
				requirements: 0,
				episodes: 0,
				filemap: 0
			};
			rows.set(key, found);
		}
		return found;
	};
	const topicSetsByWs = /* @__PURE__ */ new Map();
	for (const [id, t] of store.topicsets.entries()) {
		row(t.workspaceKey).topicsets++;
		const ids = topicSetsByWs.get(t.workspaceKey) ?? /* @__PURE__ */ new Set();
		ids.add(id);
		topicSetsByWs.set(t.workspaceKey, ids);
	}
	for (const [, m] of store.memories.entries()) row(m.workspaceKey).memories++;
	for (const [, r] of store.requirements.entries()) row(r.workspaceKey).requirements++;
	for (const [, f] of store.filemap.entries()) row(f.workspaceKey).filemap++;
	for (const [, e] of store.episodes.entries()) {
		const key = e.topicSetId ? findWsOfTopicSet(topicSetsByWs, e.topicSetId) : void 0;
		if (key) row(key).episodes++;
	}
	return [...rows.values()].sort((a, b) => b.topicsets + b.memories + b.requirements + b.filemap - (a.topicsets + a.memories + a.requirements + a.filemap));
}
function findWsOfTopicSet(map, topicSetId) {
	for (const [ws, ids] of map) if (ids.has(topicSetId)) return ws;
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
function toolRowInWorkspace(record, ws) {
	const parsed = readCapabilityRow(record);
	if (!parsed) return true;
	return capabilityAppliesToWorkspace(parsed.record, ws, record.workspaceKey);
}
function buildState(store, ws) {
	const topicsets = [];
	for (const [id, t] of store.topicsets.entries()) {
		if (t.workspaceKey !== ws) continue;
		topicsets.push({
			id,
			...t
		});
	}
	topicsets.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
	const tsIds = new Set(topicsets.map((t) => t.id));
	const memories = [];
	for (const [id, m] of store.memories.entries()) if (m.workspaceKey === ws) memories.push({
		id,
		...m
	});
	memories.sort((a, b) => b.updatedAt - a.updatedAt);
	const memoryCollections = [];
	for (const [id, c] of store.memoryCollections?.entries() ?? []) {
		if (c.workspaceKey !== ws) continue;
		memoryCollections.push({
			id,
			...c
		});
	}
	memoryCollections.sort((a, b) => b.updatedAt - a.updatedAt);
	const requirements = [];
	for (const [id, r] of store.requirements.entries()) if (r.workspaceKey === ws) requirements.push({
		id,
		...r
	});
	requirements.sort((a, b) => b.createdAt - a.createdAt);
	const signals = [];
	for (const [id, s] of store.signals.entries()) if (s.workspaceKey === ws) signals.push({
		id,
		...s
	});
	signals.sort((a, b) => b.lastSeen - a.lastSeen);
	const filemap = [];
	for (const [id, f] of store.filemap.entries()) if (f.workspaceKey === ws) filemap.push({
		id,
		...f
	});
	filemap.sort((a, b) => a.path.localeCompare(b.path));
	const episodes = [];
	for (const [id, e] of store.episodes.entries()) {
		if (e.topicSetId && !tsIds.has(e.topicSetId)) continue;
		episodes.push({
			id,
			...e
		});
	}
	episodes.sort((a, b) => b.timeStart - a.timeStart);
	const dispatches = [];
	for (const [id, d] of store.dispatches.entries()) {
		if (d.topicSetId && !tsIds.has(d.topicSetId)) continue;
		dispatches.push({
			id,
			...d
		});
	}
	dispatches.sort((a, b) => b.createdAt - a.createdAt);
	const dispatchIds = new Set(dispatches.map((d) => d.id));
	const groupIds = new Set(dispatches.map((d) => d.groupId).filter((g) => !!g));
	const outbox = [];
	for (const [id, o] of store.outbox.entries()) {
		if (o.dispatchId && !dispatchIds.has(o.dispatchId)) continue;
		if (!o.dispatchId && o.groupId && !groupIds.has(o.groupId)) continue;
		if (!o.dispatchId && !o.groupId) continue;
		outbox.push({
			id,
			...o
		});
	}
	outbox.sort((a, b) => b.enqueuedAt - a.enqueuedAt);
	const toolMemory = [];
	for (const [id, t] of store.toolMemory.entries()) {
		if (!toolRowInWorkspace(t, ws)) continue;
		toolMemory.push({
			id,
			...t
		});
	}
	toolMemory.sort((a, b) => a.trigger.localeCompare(b.trigger));
	const routing = [];
	for (const [sessionId, r] of store.routing.entries()) routing.push({
		sessionId,
		...r
	});
	routing.sort((a, b) => b.updatedAt - a.updatedAt);
	return {
		generatedAt: Date.now(),
		workspace: ws,
		topicsets,
		memories,
		memoryCollections,
		episodes,
		requirements,
		dispatches,
		outbox,
		signals,
		toolMemory,
		filemap,
		routing
	};
}
/** Topic-set ids of one workspace: episodes/dispatches join through them. */
function tsIdsOf(store, ws) {
	const ids = /* @__PURE__ */ new Set();
	for (const [id, topicSet] of store.topicsets.entries()) if (topicSet.workspaceKey === ws) ids.add(id);
	return ids;
}
function countWs(entries, ws) {
	let n = 0;
	for (const [, v] of entries) if (v.workspaceKey === ws) n++;
	return n;
}
/** Accept a string (comma separated, EN/CN) or a string array. */
function list(value) {
	if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
	if (typeof value === "string") return value.split(/[,，]/).map((v) => v.trim()).filter(Boolean);
	return [];
}
function text(value) {
	return typeof value === "string" ? value.trim() : "";
}
async function readJsonBody(req) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		const buf = chunk;
		size += buf.length;
		if (size > MAX_BODY_BYTES) throw new Error("request body too large");
		chunks.push(buf);
	}
	if (size === 0) return {};
	const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("body must be a JSON object");
	return parsed;
}
function sendText(res, status, body, type, head, cors = true) {
	const buf = Buffer.from(body, "utf8");
	const headers = {
		"content-type": type,
		"cache-control": "no-store",
		"content-length": String(buf.length)
	};
	if (cors) {
		headers["access-control-allow-origin"] = "*";
		headers["access-control-allow-methods"] = "GET, POST, HEAD, OPTIONS";
		headers["access-control-allow-headers"] = "x-sm-key, content-type";
	}
	res.writeHead(status, headers);
	if (head) res.end();
	else res.end(buf);
}
/** CORS preflight answer (204, no body). */
function sendCors(res) {
	res.writeHead(204, {
		"access-control-allow-origin": "*",
		"access-control-allow-methods": "GET, POST, HEAD, OPTIONS",
		"access-control-allow-headers": "x-sm-key, content-type",
		"access-control-max-age": "600",
		"content-length": "0"
	});
	res.end();
}
function sendJson(res, status, value, head = false) {
	sendText(res, status, JSON.stringify(value), "application/json; charset=utf-8", head);
}
export { webui_exports as n, attachWebui as t };
