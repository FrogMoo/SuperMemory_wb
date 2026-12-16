import { t as __exportAll } from "./rolldown-runtime-BJohB4LM.js";
import { t as buildExport } from "./export-DGZrbPry.js";
import { r as scanWorkspace } from "./filemap-21agYmwN.js";
import { A as INJECTION_TITLES, F as mergeTags, I as normalizeTags, N as assessConclusion, P as deriveTitle, R as tagsOfBody, i as collectionWritePolicy, j as injectionTitle, l as resolveCollectionForEntry, u as touchCollection } from "./memory-collections-CnF2oEgJ.js";
import { E as projectBranch, J as clipEllipsis, T as listWorkspaceBranches, _ as compareDispatchesNewestFirst, a as memoryHistoryOf, c as updateMemoryVersioned, g as listHubSessions, i as memoryContentUnchanged, r as findMemoryByKey, t as createMemoryVersioned } from "./memory-versions-Cq1NVqKu.js";
import { A as readCapabilityRow, G as fillTopicShapeOnCreate, K as noteTopicSetActivated, _ as bumpCapabilityRun, a as registerCapability, c as acceptProposal, i as enableCapabilityEntryDraft, n as deleteCapability, o as setCapabilityEnabled, u as declineProposal, w as capabilityAppliesToWorkspace, x as runCapability } from "./capability-aPnHSeq2.js";
import { C as touchTopicSet, l as createTopicSet, y as setRouting } from "./clip-geG78TXY.js";
import { r as workspaceKeyOf, t as newId } from "./store-Bvz7NA8J.js";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { createServer } from "node:http";
// src/adapters/workbuddy/transcript.ts
/**
* Incremental parser for WorkBuddy session JSONL transcripts and prompt text.
*
* Verified format on WorkBuddy Desktop v5.7.7 / v5.13.1:
*   `~/.workbuddy/projects/<proj>/<session_id>.jsonl`
*   User messages often carry multiple `input_text` blocks where preceding
*   blocks are `<system-reminder ...>...</system-reminder>` (including
*   OS info, Project Context, SOUL.md, BOOTSTRAP.md) and the actual user text
*   is wrapped in `<user_query>...</user_query>`.
*
* `extractWorkbuddyUserText()` strips all `<system-reminder>` envelopes and
* extracts only the genuine user query so neither opening recall nor
* background fact extraction is ever polluted by host system reminders.
* @module supermemory/adapters/workbuddy/transcript
*/
const INJECTED_PREFIXES = Object.keys(INJECTION_TITLES).map((kind) => injectionTitle(kind).toLowerCase());
const USER_QUERY_TAG_RE = /<user_query\b[^>]*>([\s\S]*?)<\/user_query>/gi;
const SYSTEM_REMINDER_BLOCK_RE = /<system[-_]reminder\b[^>]*>[\s\S]*?<\/system[-_]reminder>/gi;
const SYSTEM_REMINDER_OPEN_RE = /^\s*<system[-_]reminder\b/i;
/**
* Extract the genuine user text from a WorkBuddy prompt or message string.
* - If `<user_query>...</user_query>` tags are present, returns only their
*   joined inner text (completely ignoring surrounding `<system-reminder>`).
* - Otherwise strips `<system-reminder>...</system-reminder>` blocks.
* - Returns empty string if only system reminders or SuperMemory cards remain.
*/
function extractWorkbuddyUserText(raw) {
	const input = String(raw ?? "");
	if (!input.trim()) return "";
	const queryMatches = [];
	for (const match of input.matchAll(USER_QUERY_TAG_RE)) {
		const inner = String(match[1] ?? "").trim();
		if (inner) queryMatches.push(inner);
	}
	let cleaned = queryMatches.length > 0 ? queryMatches.join("\n") : input.replace(SYSTEM_REMINDER_BLOCK_RE, " ").trim();
	if (queryMatches.length === 0 && SYSTEM_REMINDER_OPEN_RE.test(cleaned)) return "";
	cleaned = cleaned.trim();
	if (!cleaned) return "";
	const lower = cleaned.toLowerCase();
	if (INJECTED_PREFIXES.some((prefix) => lower.startsWith(prefix))) return "";
	return cleaned;
}
function extractTextContent(content) {
	if (typeof content === "string") return extractWorkbuddyUserText(content);
	if (Array.isArray(content)) {
		const rawParts = [];
		for (const block of content) if (typeof block === "string") {
			if (block.trim()) rawParts.push(block);
		} else if (block && typeof block === "object") {
			const rec = block;
			if ((rec.type === "text" || rec.type === "input_text" || rec.type === void 0) && typeof rec.text === "string") {
				if (rec.text.trim()) rawParts.push(rec.text);
			}
		}
		if (rawParts.length === 0) return "";
		const joined = rawParts.join("\n");
		if (/<user_query\b/i.test(joined)) return extractWorkbuddyUserText(joined);
		return rawParts.filter((part) => !SYSTEM_REMINDER_OPEN_RE.test(part)).map((part) => extractWorkbuddyUserText(part)).filter(Boolean).join("\n").trim();
	}
	return "";
}
const MAX_TOOL_TEXT_CHARS = 8e3;
function clipToolText(raw) {
	const s = String(raw ?? "").trim();
	if (s.length <= MAX_TOOL_TEXT_CHARS) return s;
	return `${s.slice(0, MAX_TOOL_TEXT_CHARS)}\n…（已截断，原文共 ${s.length} 字符）`;
}
function stringifyPayload(raw) {
	if (typeof raw === "string") {
		const trimmed = raw.trim();
		if (trimmed.startsWith("{") && trimmed.endsWith("}") || trimmed.startsWith("[") && trimmed.endsWith("]")) try {
			return JSON.stringify(JSON.parse(trimmed), null, 2);
		} catch {
			return trimmed;
		}
		return trimmed;
	}
	if (raw === void 0 || raw === null) return "";
	if (typeof raw === "object" && !Array.isArray(raw)) {
		const rec = raw;
		if (typeof rec.text === "string" && Object.keys(rec).length <= 2) return rec.text;
	}
	try {
		return JSON.stringify(raw, null, 2);
	} catch {
		return String(raw);
	}
}
function extractPlainBlocks(content, isUser) {
	if (isUser) return extractTextContent(content);
	if (typeof content === "string") return content.trim();
	if (Array.isArray(content)) {
		const parts = [];
		for (const block of content) if (typeof block === "string") {
			if (block.trim()) parts.push(block.trim());
		} else if (block && typeof block === "object") {
			const rec = block;
			if ((rec.type === "text" || rec.type === "output_text" || rec.type === "input_text" || rec.type === void 0) && typeof rec.text === "string") {
				if (rec.text.trim()) parts.push(rec.text.trim());
			}
		}
		return parts.join("\n").trim();
	}
	return "";
}
function isSafeSessionSegment(value) {
	return Boolean(value) && !value.includes("/") && !value.includes("\\") && !value.includes("..");
}
function isReadableJsonl(filePath) {
	if (!filePath || !filePath.toLowerCase().endsWith(".jsonl")) return false;
	try {
		return existsSync(filePath) && statSync(filePath).isFile();
	} catch {
		return false;
	}
}
/**
* Locate a WorkBuddy branch/subagent `.jsonl` transcript file on disk.
* Checks an explicitly recorded `storedPath` first, then scans
* `~/.workbuddy/projects/<proj>/<hubSessionId>/subagents/<branchSessionId>.jsonl`
* and `<proj>/* /subagents/<branchSessionId>.jsonl` so already-archived branches
* work without backfilling.
*/
function findWorkbuddyBranchTranscript(branchSessionId, opts) {
	if (isReadableJsonl(opts?.storedPath)) {
		const base = basename(opts.storedPath);
		if (!branchSessionId || base.includes(branchSessionId) || base.endsWith(".jsonl")) return opts.storedPath;
	}
	const cleanBranch = String(branchSessionId ?? "").trim();
	if (!isSafeSessionSegment(cleanBranch)) return void 0;
	const targetFile = `${cleanBranch}.jsonl`;
	const wbHome = opts?.wbHome?.trim() || process.env.SUPERMEMORY_WB_HOME?.trim() || join(homedir(), ".workbuddy");
	const projectsDir = join(wbHome, "projects");
	if (!existsSync(projectsDir)) return void 0;
	const cleanHub = opts?.hubSessionId?.trim();
	let projDirs = [];
	try {
		projDirs = readdirSync(projectsDir);
	} catch {
		return;
	}
	for (const proj of projDirs) {
		const projPath = join(projectsDir, proj);
		if (cleanHub && isSafeSessionSegment(cleanHub)) {
			const direct = join(projPath, cleanHub, "subagents", targetFile);
			if (isReadableJsonl(direct)) return direct;
		}
		const topLevel = join(projPath, targetFile);
		if (isReadableJsonl(topLevel)) return topLevel;
	}
	for (const proj of projDirs) {
		const projPath = join(projectsDir, proj);
		let sessionDirs = [];
		try {
			sessionDirs = readdirSync(projPath);
		} catch {
			continue;
		}
		for (const sess of sessionDirs) {
			const candidate = join(projPath, sess, "subagents", targetFile);
			if (isReadableJsonl(candidate)) return candidate;
		}
	}
}
/**
* Parse a WorkBuddy session/subagent `.jsonl` transcript into a full
* chronological conversation timeline (user, assistant, tool calls/results,
* non-empty reasoning). Never throws.
*/
function readWorkbuddyFullTranscript(filePath) {
	if (!isReadableJsonl(filePath)) return [];
	try {
		const lines = readFileSync(filePath, "utf8").split(/\r?\n/).filter((l) => l.trim().length > 0);
		const entries = [];
		let seq = 0;
		for (const line of lines) {
			let obj;
			try {
				obj = JSON.parse(line);
			} catch {
				continue;
			}
			if (!obj || typeof obj !== "object" || Array.isArray(obj)) continue;
			const rec = obj;
			const type = typeof rec.type === "string" ? rec.type.toLowerCase() : "";
			const ts = typeof rec.timestamp === "string" || typeof rec.timestamp === "number" ? String(rec.timestamp) : void 0;
			if (type === "session-meta") continue;
			if (type === "function_call") {
				const name = typeof rec.name === "string" ? rec.name : "tool";
				const text = clipToolText(stringifyPayload(rec.arguments));
				entries.push({
					seq: ++seq,
					role: "tool",
					kind: "call",
					name,
					...ts ? { timestamp: ts } : {},
					text
				});
				continue;
			}
			if (type === "function_call_result") {
				const name = typeof rec.name === "string" ? rec.name : "tool";
				const status = typeof rec.status === "string" ? rec.status : void 0;
				const text = clipToolText(stringifyPayload(rec.output));
				entries.push({
					seq: ++seq,
					role: "tool",
					kind: "result",
					name,
					...status ? { status } : {},
					...ts ? { timestamp: ts } : {},
					text
				});
				continue;
			}
			if (type === "reasoning") {
				const text = extractPlainBlocks(rec.content ?? rec.rawContent, false);
				if (text) entries.push({
					seq: ++seq,
					role: "reasoning",
					...ts ? { timestamp: ts } : {},
					text
				});
				continue;
			}
			const msg = rec.message && typeof rec.message === "object" ? rec.message : void 0;
			const role = String(rec.role ?? msg?.role ?? "").toLowerCase();
			const content = rec.content !== void 0 ? rec.content : msg?.content;
			if (role === "user" || type === "user") {
				if (Array.isArray(content)) {
					const toolResults = content.filter((b) => b && typeof b === "object" && b.type === "tool_result");
					if (toolResults.length > 0 && toolResults.length === content.length) {
						for (const tr of toolResults) {
							const text = clipToolText(stringifyPayload(tr.content ?? tr.output));
							if (text) entries.push({
								seq: ++seq,
								role: "tool",
								kind: "result",
								name: typeof tr.name === "string" ? tr.name : "tool_result",
								...tr.is_error ? { status: "error" } : {},
								...ts ? { timestamp: ts } : {},
								text
							});
						}
						continue;
					}
				}
				const text = extractPlainBlocks(content, true);
				if (text) entries.push({
					seq: ++seq,
					role: "user",
					...ts ? { timestamp: ts } : {},
					text
				});
				continue;
			}
			if (role === "assistant" || type === "assistant") {
				if (Array.isArray(content)) {
					const textParts = [];
					for (const block of content) {
						if (!block || typeof block !== "object") {
							if (typeof block === "string" && block.trim()) textParts.push(block.trim());
							continue;
						}
						const b = block;
						const bt = String(b.type ?? "").toLowerCase();
						if (bt === "tool_use") {
							if (textParts.length > 0) {
								entries.push({
									seq: ++seq,
									role: "assistant",
									...ts ? { timestamp: ts } : {},
									text: textParts.join("\n")
								});
								textParts.length = 0;
							}
							entries.push({
								seq: ++seq,
								role: "tool",
								kind: "call",
								name: typeof b.name === "string" ? b.name : "tool",
								...ts ? { timestamp: ts } : {},
								text: clipToolText(stringifyPayload(b.input))
							});
						} else if (bt === "thinking" && typeof b.thinking === "string" && b.thinking.trim()) entries.push({
							seq: ++seq,
							role: "reasoning",
							...ts ? { timestamp: ts } : {},
							text: b.thinking.trim()
						});
						else if (typeof b.text === "string" && b.text.trim()) textParts.push(b.text.trim());
					}
					if (textParts.length > 0) entries.push({
						seq: ++seq,
						role: "assistant",
						...ts ? { timestamp: ts } : {},
						text: textParts.join("\n")
					});
				} else {
					const text = extractPlainBlocks(content, false);
					if (text) entries.push({
						seq: ++seq,
						role: "assistant",
						...ts ? { timestamp: ts } : {},
						text
					});
				}
			}
		}
		return entries;
	} catch {
		return [];
	}
}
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
async function handleApi(res, route, body, store, logger, ctx, writePolicy = collectionWritePolicy(void 0), settingsHandler, llmCtx) {
	const ws = text(body.ws);
	const llmDepsCtx = llmCtx ?? ctx;
	const fail = (error) => sendJson(res, 400, {
		ok: false,
		error
	});
	if (route !== "workspaces" && route !== "settings/get" && route !== "settings/update" && !ws) return fail("ws 不能为空");
	switch (route) {
		case "settings/get":
			if (!settingsHandler) return fail("当前宿主模式不支持 Web 管理台设置读写");
			return sendJson(res, 200, {
				ok: true,
				settings: settingsHandler.read()
			});
		case "settings/update":
			if (!settingsHandler) return fail("当前宿主模式不支持 Web 管理台设置读写");
			return sendJson(res, 200, {
				ok: true,
				...await settingsHandler.update(body)
			});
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
				hostMode: ctx ? "dsh" : "workbuddy",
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
						...llmDepsCtx ? { deps: {
							ctx: llmDepsCtx,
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
				...llmDepsCtx ? { deps: {
					ctx: llmDepsCtx,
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
					ctx: llmDepsCtx,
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
				ctx: llmDepsCtx,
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
		case "branch/detail": {
			const branchId = text(body.branchSessionId);
			if (!branchId) return fail("branchSessionId 不能为空");
			const wsTsIds = tsIdsOf(store, ws);
			const branchDispatches = [];
			for (const [dispatchId, row] of store.dispatches.entries()) {
				if (row.branchSessionId !== branchId) continue;
				const wsTags = (row.tags ?? []).filter((t) => t.startsWith("ws:"));
				if (!(row.topicSetId ? wsTsIds.has(row.topicSetId) : wsTags.length === 0 || wsTags.includes("ws:" + ws))) continue;
				branchDispatches.push({
					id: dispatchId,
					...row
				});
			}
			if (branchDispatches.length === 0) return fail("当前工作区未找到该分支会话");
			branchDispatches.sort(compareDispatchesNewestFirst);
			const branch = projectBranch(store, branchId, branchDispatches);
			const branchEpisodes = [];
			for (const [epId, ep] of store.episodes.entries()) {
				if (ep.branchSessionId !== branchId) continue;
				if (ep.topicSetId && !wsTsIds.has(ep.topicSetId)) continue;
				branchEpisodes.push({
					id: epId,
					...ep
				});
			}
			branchEpisodes.sort((a, b) => (b.timeEnd || b.timeStart || 0) - (a.timeEnd || a.timeStart || 0));
			const storedPath = branchDispatches.find((d) => d.transcriptPath)?.transcriptPath;
			const transcriptPath = findWorkbuddyBranchTranscript(branchId, {
				storedPath,
				hubSessionId: branchDispatches[0]?.hubSessionId
			});
			return sendJson(res, 200, {
				ok: true,
				branch,
				dispatches: branchDispatches,
				episodes: branchEpisodes,
				hasTranscript: Boolean(transcriptPath),
				transcriptPath: transcriptPath ?? ""
			});
		}
		case "branch/transcript": {
			const branchId = text(body.branchSessionId);
			if (!branchId) return fail("branchSessionId 不能为空");
			const wsTsIds = tsIdsOf(store, ws);
			const branchDispatches = [];
			for (const [dispatchId, row] of store.dispatches.entries()) {
				if (row.branchSessionId !== branchId) continue;
				const wsTags = (row.tags ?? []).filter((t) => t.startsWith("ws:"));
				if (!(row.topicSetId ? wsTsIds.has(row.topicSetId) : wsTags.length === 0 || wsTags.includes("ws:" + ws))) continue;
				branchDispatches.push({
					id: dispatchId,
					...row
				});
			}
			if (branchDispatches.length === 0) return fail("当前工作区未找到该分支会话");
			branchDispatches.sort(compareDispatchesNewestFirst);
			const storedPath = branchDispatches.find((d) => d.transcriptPath)?.transcriptPath;
			const transcriptPath = findWorkbuddyBranchTranscript(branchId, {
				storedPath,
				hubSessionId: branchDispatches[0]?.hubSessionId
			});
			if (transcriptPath) {
				const messages = readWorkbuddyFullTranscript(transcriptPath);
				if (messages.length > 0) return sendJson(res, 200, {
					ok: true,
					source: "jsonl",
					path: transcriptPath,
					messages
				});
			}
			const fallback = [];
			let seq = 0;
			const chrono = [...branchDispatches].reverse();
			const branchEpisodes = [];
			for (const [, ep] of store.episodes.entries()) {
				if (ep.branchSessionId !== branchId) continue;
				if (ep.topicSetId && !wsTsIds.has(ep.topicSetId)) continue;
				branchEpisodes.push(ep);
			}
			branchEpisodes.sort((a, b) => (a.timeStart || 0) - (b.timeStart || 0));
			for (const d of chrono) {
				if (d.task) fallback.push({
					seq: ++seq,
					role: "user",
					timestamp: d.createdAt ? new Date(d.createdAt).toISOString() : void 0,
					text: d.task
				});
				if (d.handoff) fallback.push({
					seq: ++seq,
					role: "assistant",
					timestamp: d.updatedAt ? new Date(d.updatedAt).toISOString() : void 0,
					text: d.handoff
				});
			}
			for (const ep of branchEpisodes) {
				const bodyText = ep.result || ep.summary;
				if (bodyText && !fallback.some((m) => m.role === "assistant" && m.text === bodyText)) fallback.push({
					seq: ++seq,
					role: "assistant",
					timestamp: ep.timeEnd ? new Date(ep.timeEnd).toISOString() : void 0,
					text: bodyText
				});
			}
			return sendJson(res, 200, {
				ok: true,
				source: "archived",
				path: "",
				messages: fallback
			});
		}
		case "branch/update": {
			const branchId = text(body.branchSessionId);
			if (!branchId) return fail("branchSessionId 不能为空");
			const newTitle = body.title !== void 0 ? text(body.title).slice(0, 80) : void 0;
			const hasTopicSet = body.topicSetId !== void 0;
			const nextTopicSetId = hasTopicSet ? text(body.topicSetId) : void 0;
			if (nextTopicSetId) {
				const targetTs = store.topicsets.get(nextTopicSetId);
				if (!targetTs || targetTs.workspaceKey !== ws) return fail("目标话题集不存在");
			}
			const wsTsIds = tsIdsOf(store, ws);
			const now = Date.now();
			let updatedDispatches = 0;
			let matchedAny = false;
			let fallbackTitle = "";
			for (const [dispatchId, row] of [...store.dispatches.entries()]) {
				if (row.branchSessionId !== branchId) continue;
				const wsTags = (row.tags ?? []).filter((t) => t.startsWith("ws:"));
				if (!(row.topicSetId ? wsTsIds.has(row.topicSetId) : wsTags.length === 0 || wsTags.includes("ws:" + ws))) continue;
				matchedAny = true;
				if (!fallbackTitle && row.title) fallbackTitle = row.title;
				await store.dispatches.update(dispatchId, (cur) => ({
					...cur,
					...newTitle ? { title: newTitle } : {},
					...hasTopicSet ? { topicSetId: nextTopicSetId || void 0 } : {},
					updatedAt: now
				}));
				updatedDispatches++;
			}
			if (!matchedAny) return fail("当前工作区未找到该分支会话");
			for (const [tsId, ts] of [...store.topicsets.entries()]) {
				if (ts.workspaceKey !== ws) continue;
				const hasMember = ts.members.some((m) => m.sessionId === branchId);
				if (hasTopicSet && tsId !== nextTopicSetId && hasMember) await store.topicsets.update(tsId, (cur) => ({
					...cur,
					members: cur.members.filter((m) => m.sessionId !== branchId),
					updatedAt: now
				}));
				else if (hasMember && newTitle) await store.topicsets.update(tsId, (cur) => ({
					...cur,
					members: cur.members.map((m) => m.sessionId === branchId ? {
						...m,
						title: newTitle
					} : m),
					updatedAt: now
				}));
			}
			if (nextTopicSetId) {
				const target = store.topicsets.get(nextTopicSetId);
				if (target && !target.members.some((m) => m.sessionId === branchId)) await store.topicsets.update(nextTopicSetId, (cur) => ({
					...cur,
					members: [...cur.members, {
						sessionId: branchId,
						kind: "fork",
						title: newTitle || fallbackTitle || "",
						summary: "",
						status: "idle",
						modelOverridden: false,
						lastActiveAt: now
					}],
					lastActiveAt: now,
					updatedAt: now
				}));
			}
			if (hasTopicSet) for (const [epId, ep] of [...store.episodes.entries()]) {
				if (ep.branchSessionId !== branchId) continue;
				if (ep.topicSetId && !wsTsIds.has(ep.topicSetId)) continue;
				await store.episodes.update(epId, (cur) => ({
					...cur,
					topicSetId: nextTopicSetId || void 0
				}));
			}
			logger.info(`supermemory: webui updated branch ${branchId} (${updatedDispatches} dispatches)`);
			return sendJson(res, 200, {
				ok: true,
				updatedDispatches
			});
		}
		case "branch/delete": {
			const branchId = text(body.branchSessionId);
			if (!branchId) return fail("branchSessionId 不能为空");
			const wsTsIds = tsIdsOf(store, ws);
			const deletedDispatchIds = /* @__PURE__ */ new Set();
			for (const [dispatchId, row] of [...store.dispatches.entries()]) {
				if (row.branchSessionId !== branchId) continue;
				const wsTags = (row.tags ?? []).filter((t) => t.startsWith("ws:"));
				if (!(row.topicSetId ? wsTsIds.has(row.topicSetId) : wsTags.length === 0 || wsTags.includes("ws:" + ws))) continue;
				await store.dispatches.delete(dispatchId);
				deletedDispatchIds.add(dispatchId);
			}
			if (deletedDispatchIds.size === 0) return fail("当前工作区未找到该分支会话");
			let outbox = 0;
			for (const [outboxId, item] of [...store.outbox.entries()]) {
				if (!item.dispatchId || !deletedDispatchIds.has(item.dispatchId)) continue;
				await store.outbox.delete(outboxId);
				outbox++;
			}
			const now = Date.now();
			for (const [tsId, ts] of [...store.topicsets.entries()]) {
				if (ts.workspaceKey !== ws) continue;
				if (!ts.members.some((m) => m.sessionId === branchId)) continue;
				await store.topicsets.update(tsId, (cur) => ({
					...cur,
					members: cur.members.filter((m) => m.sessionId !== branchId),
					updatedAt: now
				}));
			}
			logger.info(`supermemory: webui deleted branch ${branchId} (${deletedDispatchIds.size} dispatches, ${outbox} outbox)`);
			return sendJson(res, 200, {
				ok: true,
				dispatches: deletedDispatchIds.size,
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
		if (d.topicSetId) {
			if (!tsIds.has(d.topicSetId)) continue;
		} else {
			const wsTags = (d.tags ?? []).filter((t) => t.startsWith("ws:"));
			if (wsTags.length > 0 && !wsTags.includes("ws:" + ws)) continue;
		}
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
