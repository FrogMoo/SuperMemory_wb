import { r as workspaceKeyOf, t as newId } from "./store-Bvz7NA8J.js";
import { r as clipMarked } from "./clip-geG78TXY.js";
import { K as textFormatKey, j as injectionTitle, q as titleFormatKey } from "./memory-collections-CnF2oEgJ.js";
import { H as recordHubSession, U as resolveRole } from "./capability-aPnHSeq2.js";
// src/session-title/host.ts
function serviceOf$1(ctx, name) {
	if (!ctx) return void 0;
	try {
		return ctx.get?.(name);
	} catch {
		return;
	}
}
/** The live session object, or undefined when the session is not attached. */
function hostSession(ctx, sessionId) {
	if (!ctx || !sessionId) return void 0;
	try {
		return ctx.sessions?.get?.(sessionId);
	} catch {
		return;
	}
}
/** Is the session attached (so a rename can land)? */
function isSessionLive(ctx, sessionId) {
	return hostSession(ctx, sessionId) !== void 0;
}
/**
* Read the latest folded title of one live session. Cold sessions are invisible
* here by design (the host folds only live logs); use `sessionQuery` for cold
* reads.
*/
function readHostTitle(ctx, sessionId) {
	const session = hostSession(ctx, sessionId);
	if (!session) return void 0;
	const service = serviceOf$1(ctx, "sessionTitle");
	if (!service || typeof service.get !== "function") return void 0;
	try {
		const snapshot = service.get(session);
		const title = typeof snapshot?.title === "string" ? snapshot.title.trim() : "";
		if (!title) return void 0;
		return {
			title,
			...typeof snapshot?.eventSeq === "number" ? { seq: snapshot.eventSeq } : {},
			...snapshot?.source && typeof snapshot.source.kind === "string" ? { sourceKind: snapshot.source.kind } : {}
		};
	} catch {
		return;
	}
}
/** Normalize one error into a one-line diagnostic. */
function errorText(error) {
	try {
		if (error && typeof error === "object" && typeof error.message === "string") return String(error.message).slice(0, 300);
		return String(error).slice(0, 300);
	} catch {
		return "unknown error";
	}
}
/** Is this failure the host's re-entrant append guard? */
function isReentrantError(error) {
	return /cannot reenter/i.test(errorText(error));
}
/**
* Write one host title.
*
* Tries `sessionTitle.rename` first (the host's own normalization + pin), then
* the exact `session/title` log append as the degraded path. NEVER throws: a
* failed write is reported (with its reason) so the gate can defer/retry and
* the panel can show it.
*/
function writeHostTitle(ctx, sessionId, title) {
	const clean = String(title ?? "").trim();
	if (!clean) return {
		outcome: "none",
		error: "empty title"
	};
	const session = hostSession(ctx, sessionId);
	if (!session) return {
		outcome: "none",
		error: "session-not-live"
	};
	const service = serviceOf$1(ctx, "sessionTitle");
	if (service && typeof service.rename === "function") try {
		service.rename(session, clean);
		return {
			outcome: "host",
			accepted: readHostTitle(ctx, sessionId)?.title ?? clean
		};
	} catch (error) {
		if (isReentrantError(error)) return {
			outcome: "none",
			error: errorText(error),
			reentrant: true
		};
	}
	try {
		const append = session.append;
		if (typeof append === "function") {
			append.call(session, "session/title", {
				title: clean,
				messageSeqs: [],
				source: { kind: "user" }
			});
			return {
				outcome: "fallback",
				accepted: readHostTitle(ctx, sessionId)?.title ?? clean
			};
		}
	} catch (error) {
		return {
			outcome: "none",
			error: errorText(error),
			...isReentrantError(error) ? { reentrant: true } : {}
		};
	}
	return {
		outcome: "none",
		error: "no-title-seam"
	};
}
/** Fallback title when both the topic-set title and the task are empty. */
const TITLE_FALLBACK = "新会话";
/**
* Ellipsis-clip: text longer than maxChars is cut and gets a trailing "…",
* and the marker counts toward the budget, so the result never exceeds
* maxChars characters. Use this for user-visible titles so an over-long
* value says it was clipped instead of ending mid-word.
*/
function clipEllipsis(text, maxChars) {
	const chars = Array.from(String(text ?? ""));
	if (chars.length <= maxChars) return chars.join("");
	if (maxChars <= 1) return "…";
	return chars.slice(0, maxChars - 1).join("") + "…";
}
/** First non-empty line of a text. */
function firstLine(text) {
	for (const line of String(text ?? "").split(String.fromCharCode(10))) {
		const trimmed = line.trim();
		if (trimmed) return trimmed;
	}
	return "";
}
/**
* Strip the descriptive lead-ins users and older rounds put in front of a task:
* 「R31：」「R31-B · 」「R32 」「第 3 轮：」「Round 3 」「项目：」「背景：」
* 「任务：」「分支 · 」… Two shapes:
*   - a ROUND token («R32», «R41-B», «第 3 轮», «Round 3») strips after a
*     separator OR a single space, because dispatch titles are exactly
*     «R32 只读复核：…». It is anchored, so a round merely MENTIONED inside a
*     sentence («参考 R31 的实现») is never touched;
*   - a LABEL («项目：」「背景：」「仓库：」「仓库根：」「工作区：」「目录：」
*     「任务：」「需求：」「派发：」「请求：」「说明：」「目标：」…) keeps
*     REQUIRING a separator, so a title that merely starts with a label word
*     («需求分析：…») stays whole. Path-ish labels are matched BEFORE their
*     short form («仓库根» before «仓库»), because the alternation is
*     left-to-right.
* Repeats up to three times so stacked prefixes («R31：任务：…») collapse to
* the task itself.
*/
const LEADING_DESCRIPTION = /^(?:(?:(?:R|r)\d{1,3}(?:-[A-Za-z]{1,3})?|第\s*\d+\s*轮|Round\s*\d+)\s*(?:[：:·•・|\-—–]\s*|\s+)|(?:仓库路径|仓库根|工作区|交付物|任务书|工作内容|说明|目录|目标|项目|背景|仓库|任务|需求|派发|请求|分支)\s*(?:[：:·•・|\-—–]|\s{2,})\s*)/i;
/** Remove leading descriptive tokens (round / 任务 / 分支 …) from one line. */
function stripLeadingDescription(text) {
	let value = String(text ?? "").trim();
	for (let round = 0; round < 3; round += 1) {
		const next = value.replace(LEADING_DESCRIPTION, "").trim();
		if (next === value) break;
		value = next;
	}
	return value;
}
/**
* A session's display name as a DIRECT description of its work: markdown and
* brackets stripped, descriptive lead-ins removed, first line clipped with an
* ellipsis. An empty text falls back to the neutral {@link TITLE_FALLBACK}
* (「新会话」) — never a brand prefix and never an id token.
*/
function describeSessionTitle(text, maxChars = 48) {
	const cleaned = firstLine(stripLeadingDescription(cleanTitleText(text)));
	return cleaned ? clipEllipsis(cleaned, Math.max(4, Math.floor(maxChars))) : TITLE_FALLBACK;
}
/**
* Strip markdown and bracket markup before truncation: fences, inline code,
* emphasis markers, ATX headings, blockquotes, list bullets, task boxes and
* square/full-width bracket characters. Newlines are preserved so the caller can
* take the first meaningful line.
*/
function cleanTitleText(text) {
	let value = String(text ?? "").replace(/\r\n?/g, String.fromCharCode(10));
	value = value.replace(/```[\s\S]*?```/g, " ");
	value = value.replace(/`[^`]*`/g, " ");
	value = value.replace(/\*\*|__|~~/g, "");
	value = value.replace(/^\s{0,3}#{1,6}\s*/gm, "");
	value = value.replace(/^\s{0,3}>\s?/gm, "");
	value = value.replace(/^\s{0,3}(?:[-+*]|\d{1,3}[.)])\s+/gm, "");
	value = value.replace(/\[[ xX]?\]/g, " ");
	value = value.replace(/[\[\]【】〔〕]/g, " ");
	value = value.replace(/[ \t]+/g, " ");
	value = value.replace(/[ \t]*\n[ \t]*/g, String.fromCharCode(10));
	return value.trim();
}
/**
* Compute one session title from a topic-set title and the task text.
* @param topicTitle - owning topic-set title (may be empty).
* @param task - dispatch/reply text (may be empty).
* @param existing - titles already used in the same topic set (for de-duplication).
* @param options - character budgets (tests and future config).
* @returns title of at most maxChars characters.
*/
function sessionTitleFor(topicTitle, task, existing = [], options = {}) {
	const maxChars = Math.max(4, Math.floor(options.maxChars ?? 80));
	const snippetChars = Math.max(1, Math.floor(options.snippetChars ?? 48));
	const topic = firstLine(cleanTitleText(topicTitle));
	const snippet = clipEllipsis(firstLine(cleanTitleText(task)), snippetChars);
	const separator = " · ";
	let base;
	if (topic && snippet) base = clipEllipsis(topic, Math.max(4, maxChars - 3 - snippet.length)) + separator + snippet;
	else if (topic) base = clipEllipsis(topic, maxChars);
	else if (snippet) base = clipEllipsis(snippet, maxChars);
	else base = TITLE_FALLBACK;
	const used = /* @__PURE__ */ new Set();
	for (const title of existing) {
		const trimmed = String(title ?? "").trim();
		if (trimmed) used.add(trimmed);
	}
	if (!used.has(base)) return base;
	for (let index = 2; index <= 999; index += 1) {
		const suffix = "（" + index + "）";
		const candidate = clipEllipsis(base, Math.max(1, maxChars - suffix.length)) + suffix;
		if (!used.has(candidate)) return candidate;
	}
	return base;
}
/**
* The live HOST title of one session, or undefined when the session is not
* tracked, carries no title, or the title service is unavailable.
*/
function currentSessionTitle(ctx, sessionId) {
	return readHostTitle(ctx, sessionId)?.title;
}
/** UTF-8 byte length of one string. */
function byteLength(text) {
	return Buffer.byteLength(String(text ?? ""), "utf8");
}
/**
* The readable label of a workspace path: its last segment (drive/UNC aware).
* Kept here (not in hub-sessions) so the policy has no store dependency;
* hub-sessions re-exports it for its existing callers.
*/
function workspaceLabel(cwd) {
	const value = String(cwd ?? "").replace(/[\\/]+$/, "");
	if (!value) return "";
	const segments = value.split(/[\\/]/).filter((segment) => segment.length > 0);
	return segments.length > 0 ? segments[segments.length - 1] : "";
}
/**
* Clip one already-clean title to a UTF-8 byte budget.
*
* Cuts whole code points (never half a character), trims a dangling
* separator/space, and appends {@link TITLE_ELLIPSIS} when it had to cut.
* The marker counts toward the budget, so the result never exceeds it.
*/
function clipTitleBytes(text, maxBytes = 80) {
	const value = firstLine(cleanTitleText(String(text ?? ""))).trim();
	if (!value) return "";
	const budget = Math.max(1, Math.floor(maxBytes));
	if (byteLength(value) <= budget) return value;
	const marker = "…";
	const markerBytes = byteLength(marker);
	const room = Math.max(0, budget - markerBytes);
	let used = 0;
	let output = "";
	for (const character of value) {
		const bytes = byteLength(character);
		if (used + bytes > room) break;
		output += character;
		used += bytes;
	}
	output = output.replace(/[\s·]+$/u, "").trimEnd();
	return output ? output + marker : marker;
}
/** The cleaned topic text of a raw message/task, or '' when nothing is left. */
function topicOf(text) {
	return firstLine(stripLeadingDescription(cleanTitleText(String(text ?? ""))));
}
/**
* The UNCLIPPED hub composition (`<workspace label> · <topic>`). Diagnostics
* only — never written to the host; {@link composeHubTitle} clips it.
*/
function composeHubTitleFull(workspace, topicText) {
	const label = workspaceLabel(workspace);
	const rawTopic = topicOf(topicText);
	const topic = rawTopic ? describeSessionTitle(rawTopic, 96) : "";
	if (!topic || topic === "新会话") return label ? label + " · 新会话" : TITLE_FALLBACK;
	return label ? label + " · " + topic : topic;
}
/**
* Compose a hub title: `<workspace label> · <topic>`.
*
* @param workspace - workspace path or canonical key (the label is its tail).
* @param topicText - raw topic/first message; empty means "no topic yet".
* @returns the final byte-clipped title (the SAME string the host holds).
*/
function composeHubTitle(workspace, topicText) {
	return clipTitleBytes(composeHubTitleFull(workspace, topicText));
}
/**
* Remove the workspace prefix from a RECORDED title (`<label> · <topic>`).
* Used by the migration so a mirror title is composed ONCE, never doubled.
*/
function stripWorkspacePrefix(title, workspace) {
	const value = String(title ?? "").trim();
	const label = workspaceLabel(workspace);
	if (!label) return value;
	const prefix = label + " · ";
	return value.startsWith(prefix) ? value.slice(prefix.length).trim() : value;
}
/**
* Normalize a RECORDED hub title (the `hub_sessions.title` mirror) under the
* current policy: the workspace prefix is preserved exactly once and the result
* is byte-clipped. A neutral/empty record yields the provisional composition.
*/
function composeRecordedHubTitle(workspace, recorded) {
	const topic = topicOf(stripWorkspacePrefix(recorded, workspace));
	if (!topic || topic === "新会话") return composeHubTitle(workspace, "");
	return clipTitleBytes(composeHubTitleFull(workspace, topic));
}
/**
* The UNCLIPPED branch composition (diagnostics only).
*
* R59 Phase 1b: the branch budget is the SAME 80 UTF-8 bytes as every host
* title. The old 60-CHARACTER cut (R43) is gone: it could still produce a
* 180-byte durable title that the host silently clipped, leaving the dispatch /
* member / host copies disagreeing. Truncation now happens once, in bytes.
*/
function composeBranchTitleFull(task) {
	return topicOf(task) || "新会话";
}
/** Compose a work-branch title: the task's first line, byte-clipped. */
function composeBranchTitle(task) {
	return clipTitleBytes(composeBranchTitleFull(task));
}
/**
* Is this title a LEGACY shape (an old generation's brand/neutral format)?
* Both are "carries no topic" for upgrade purposes.
*/
function isLegacyTitle(title) {
	const value = String(title ?? "").trim();
	if (!value) return false;
	if (value.startsWith("SuperMemory 中枢")) return true;
	return (/* @__PURE__ */ new RegExp("^新会话\\s*·\\s*.+$")).test(value);
}
/**
* Does this title carry NO topic — the neutral default of ANY generation?
* Used by every upgrade path so a name a person or the host chose is kept.
* (The host itself writes `新会话`? No: the host's own fallback is derived from
* the first prompt; `新会话` is the plugin's neutral token.)
*/
function isNeutralTitle(title, workspace = "") {
	const value = String(title ?? "").trim();
	if (!value) return true;
	if (value === "新会话") return true;
	if (value.startsWith("SuperMemory 中枢")) return true;
	if (/^新会话\s*·/.test(value)) return true;
	const label = workspaceLabel(workspace);
	if (/·\s*新会话$/.test(value)) return true;
	return label ? value === label + " · 新会话" : false;
}
/** Validate a MANUAL title. Too long is an explicit error, never a silent cut. */
function validateManualTitle(input) {
	const value = firstLine(cleanTitleText(String(input ?? ""))).trim();
	if (!value) return {
		ok: false,
		error: "标题不能为空"
	};
	if (value.length > 500) return {
		ok: false,
		error: "标题过长（上限 500 字）"
	};
	if (byteLength(value) > 80) return {
		ok: false,
		error: "标题超过 80 个 UTF-8 字节（当前 " + byteLength(value) + " 字节，约 26 个汉字），请缩短"
	};
	return {
		ok: true,
		title: value
	};
}
// src/session-title/state.ts
/** One table row, or undefined when the session was never named by the plugin. */
function titleRow(store, sessionId) {
	if (!store || !sessionId) return void 0;
	try {
		const table = store.sessionTitles;
		return table && typeof table.get === "function" ? table.get(sessionId) : void 0;
	} catch {
		return;
	}
}
/** The positive hub record of one session, when any. */
function hubRecord(store, sessionId) {
	if (!store || !sessionId) return void 0;
	try {
		const table = store.hubs;
		return table && typeof table.get === "function" ? table.get(sessionId) : void 0;
	} catch {
		return;
	}
}
/**
* Read the row or create it with the given identity. Idempotent: a concurrent
* create (two paths racing) is resolved by re-reading after the write.
*/
async function ensureTitleRow(store, input) {
	const existing = titleRow(store, input.sessionId);
	if (existing) return existing;
	const now = Date.now();
	const row = {
		workspaceKey: String(input.workspaceKey ?? ""),
		sessionId: input.sessionId,
		kind: input.kind ?? "other",
		state: "provisional",
		desiredTitle: "",
		autoTitle: "",
		desiredFull: "",
		topic: "",
		lastWrittenTitle: "",
		source: input.source ?? "",
		attempts: 0,
		lastError: "",
		lockedReason: "",
		createdAt: now,
		updatedAt: now
	};
	try {
		await store.sessionTitles.put(input.sessionId, row);
	} catch {
		return row;
	}
	return titleRow(store, input.sessionId) ?? row;
}
/** Merge a patch into one row (creating it when absent). */
async function patchTitleRow(store, sessionId, patch) {
	const current = titleRow(store, sessionId);
	if (!current) return void 0;
	const next = {
		...current,
		...patch,
		sessionId,
		createdAt: current.createdAt,
		updatedAt: Date.now()
	};
	try {
		await store.sessionTitles.put(sessionId, next);
	} catch {
		return next;
	}
	return next;
}
/** The recorded title of one topic-set member (root or fork), if any. */
function memberTitleOf(store, sessionId) {
	if (!store || !sessionId) return "";
	try {
		for (const [, topicSet] of store.topicsets.entries()) {
			const member = (topicSet.members ?? []).find((row) => row.sessionId === sessionId);
			if (member && typeof member.title === "string" && member.title.trim()) return member.title.trim();
		}
	} catch {}
	return "";
}
/**
* Mirror the accepted title into the positive hub record (the panel rail's
* fallback). Never creates a record for a non-hub session; the record keeps
* its original provenance (recordHubSession preserves `source`).
*/
async function mirrorHubTitle(store, sessionId, title, workspaceKey = "") {
	if (!store || !sessionId || !title) return;
	const record = hubRecord(store, sessionId);
	if (!record) return;
	await recordHubSession(store, {
		sessionId,
		workspaceKey: workspaceKey || record.workspaceKey,
		title
	});
}
// src/session-title/resolve.ts
/** A topic-bearing, non-legacy title, trimmed; '' otherwise. */
function usable(title, workspace) {
	const value = String(title ?? "").trim();
	if (!value) return "";
	if (isNeutralTitle(value, workspace)) return "";
	return value;
}
/**
* Best non-neutral title of one session (host → naming row → hub mirror →
* topic-set member). Returns '' when nothing topic-bearing is known.
*/
function resolveSessionTitle(ctx, store, sessionId) {
	if (!sessionId) return "";
	const row = titleRow(store, sessionId);
	const workspace = row?.workspaceKey ?? hubRecord(store, sessionId)?.workspaceKey ?? "";
	const host = usable(readHostTitle(ctx, sessionId)?.title, workspace);
	if (host) return host;
	const mirror = usable(hubRecord(store, sessionId)?.title, workspace);
	if (mirror) return mirror;
	const intent = usable(row?.desiredTitle, workspace) || usable(row?.lastWrittenTitle, workspace);
	if (intent) return intent;
	return "";
}
/**
* R32 需求③ / R59: the best display title of a source session for a card or a
* chat header. Delegates to {@link resolveSessionTitle} so a neutral host title
* falls back to the hub mirror instead of showing 「新会话」.
*/
function sessionTitleOf(ctx, store, sessionId) {
	return resolveSessionTitle(ctx, store, sessionId) || memberTitleOf(store, sessionId);
}
/** Dispatch states that still owe the hub a relay (see observe.ts settle rules). */
const OPEN_STATUSES = /* @__PURE__ */ new Set([
	"queued",
	"dispatched",
	"observed",
	"summarized"
]);
/** Terminal failure states: the branch is idle, but the work did NOT land. */
const FAILED_STATUSES = /* @__PURE__ */ new Set(["failed", "interrupted"]);
/** True while a branch still has work that must reach the hub. */
function isOpenDispatch(record) {
	return OPEN_STATUSES.has(record.status);
}
/** True when a dispatch ended in failure/interruption and has not been ignored by the user. */
function isUnresolvedFailure(record) {
	return FAILED_STATUSES.has(record.status) && !record.failureIgnoredAt;
}
/**
* Chronological order for dispatches on one branch (newest dispatch first).
*
* `createdAt` is primary because a later dispatch attempt on a branch always
* supersedes an earlier one, even when a background sweep or metadata patch
* later touches the older row's `updatedAt`. `updatedAt` breaks ties.
*/
function compareDispatchesNewestFirst(a, b) {
	const aCreated = Number(a.createdAt) || Number(a.updatedAt) || 0;
	const bCreated = Number(b.createdAt) || Number(b.updatedAt) || 0;
	if (bCreated !== aCreated) return bCreated - aCreated;
	return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
}
/** The first topic-set member row for a branch (archived sets included). */
function memberOf(store, branchSessionId) {
	for (const [topicSetId, topicSet] of store.topicsets.entries()) {
		const member = topicSet.members.find((row) => row.sessionId === branchSessionId);
		if (member) return {
			topicSetId,
			topicSet,
			member
		};
	}
}
/**
* A one-line task excerpt (the branch has no title yet / not a member).
*
* R47: delegates to the shared {@link clipMarked} so the cut lands on a
* sentence boundary (the old char-`slice` could stop mid-word) and always
* carries the `…` marker. The empty-text fallback is preserved.
*/
function taskExcerpt(task, max = 32) {
	const text = String(task ?? "").replace(/\s+/g, " ").trim();
	if (!text) return "（无任务描述）";
	return clipMarked(text, max);
}
/** Human relative time for cards (coarse on purpose: the card is context, not a log). */
function relativeAgo(at, now = Date.now()) {
	if (!Number.isFinite(at) || at <= 0) return "未知时间";
	const delta = Math.max(0, now - at);
	const minute = 6e4;
	const hour = 60 * minute;
	const day = 24 * hour;
	if (delta < minute) return "刚刚";
	if (delta < hour) return `${Math.floor(delta / minute)} 分钟前`;
	if (delta < day) return `${Math.floor(delta / hour)} 小时前`;
	return `${Math.floor(delta / day)} 天前`;
}
/**
* Project one group of dispatch rows into one branch row.
*
* `hubSessionId` only scopes the projection (which rows are considered); the
* resulting row still reports every hub that dispatched into the branch, so a
* shared branch is visibly shared rather than silently re-labelled per hub.
*/
function projectBranch(store, branchSessionId, rows, memberHint) {
	if (rows.length === 0) return void 0;
	const sorted = [...rows].sort(compareDispatchesNewestFirst);
	const latest = sorted[0];
	const memberInfo = memberHint === void 0 ? memberOf(store, branchSessionId) : memberHint ?? void 0;
	const member = memberInfo?.member;
	const topicSetId = memberInfo?.topicSetId ?? latest.topicSetId;
	const topicSet = memberInfo?.topicSet ?? (topicSetId ? store.topicsets.get(topicSetId) : void 0);
	const hubs = [];
	for (const row of sorted) if (row.hubSessionId && !hubs.includes(row.hubSessionId)) hubs.push(row.hubSessionId);
	const openDispatches = rows.filter(isOpenDispatch).length;
	const lastTerminal = sorted.find((row) => !isOpenDispatch(row));
	const status = openDispatches > 0 ? "working" : lastTerminal && isUnresolvedFailure(lastTerminal) ? "failed" : "idle";
	const lastActivityAt = Math.max(...rows.map((row) => Math.max(Number(row.updatedAt) || 0, Number(row.lastActivityAt) || 0)), Number(member?.lastActiveAt) || 0);
	const titled = sorted.find((row) => String(row.title ?? "").trim());
	const tagged = sorted.find((row) => (row.tags ?? []).length > 0);
	const view = {
		branchSessionId,
		title: String(titled?.title ?? "").trim() || (member?.title ?? "").trim() || taskExcerpt(latest.task, 48),
		tags: [...tagged?.tags ?? []],
		task: latest.task,
		hubSessionId: latest.hubSessionId,
		status,
		openDispatches,
		dispatches: rows.length,
		lastActivityAt,
		hubs,
		shared: hubs.length > 1
	};
	if (topicSetId) view.topicSetId = topicSetId;
	if (topicSet) view.topicSetTitle = topicSet.title;
	if (latest.groupId) view.groupId = latest.groupId;
	const purposeLabel = String(member?.purpose ?? "").trim();
	if (purposeLabel) view.purpose = purposeLabel;
	if (member?.sealed === true) view.sealed = true;
	if (typeof member?.reuseCount === "number" && member.reuseCount > 0) view.reuseCount = member.reuseCount;
	const naming = titleRow(store, branchSessionId);
	view.titleState = naming?.state ?? "";
	view.autoTitleAvailable = Boolean(naming?.autoTitle || naming?.desiredTitle);
	return view;
}
/** Group dispatch rows by branch session id (insertion order of first sighting). */
function groupByBranch(rows) {
	const out = /* @__PURE__ */ new Map();
	for (const [, row] of rows) {
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId) continue;
		const bucket = out.get(branchId);
		if (bucket) bucket.push(row);
		else out.set(branchId, [row]);
	}
	return out;
}
/** Every branch of the store, keyed by branch id, carrying ALL hubs' rows. */
function allBranches(store) {
	return groupByBranch([...store.dispatches.entries()]);
}
/**
* Project the selected branch ids against the COMPLETE row set of each branch.
*
* This is what makes sharing honest: `listHubBranches` selects branches by the
* caller's hub, but a branch's status/activity/hub set must include dispatches
* from every hub, otherwise a shared branch would look idle to hub B while hub A
* is still working in it (and `shared` would always be false).
*/
function projectSelected(store, all, branchIds, limit, cap) {
	const out = [];
	for (const branchSessionId of branchIds) {
		const view = projectBranch(store, branchSessionId, all.get(branchSessionId) ?? []);
		if (view) out.push(view);
	}
	out.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
	return out.slice(0, Math.max(1, Math.min(cap, Number(limit) || cap)));
}
/**
* Branches one hub dispatched into, newest activity first.
*
* @param store - plugin store (dispatch rows + topic-set membership).
* @param hubSessionId - the hub whose association is projected.
* @param limit - maximum rows (default {@link HUB_BRANCH_LIMIT}).
*/
function listHubBranches(store, hubSessionId, limit = 20) {
	const id = String(hubSessionId ?? "").trim();
	if (!store || !id) return [];
	const all = allBranches(store);
	const selected = /* @__PURE__ */ new Set();
	for (const [dispatchId, row] of store.dispatches.entries()) if (row.hubSessionId === id && row.branchSessionId) selected.add(String(row.branchSessionId));
	return projectSelected(store, all, selected, limit, 20);
}
/** Every branch of one topic set, whoever dispatched into it (共享视图). */
function listTopicSetBranches(store, topicSetId, limit = 20) {
	const id = String(topicSetId ?? "").trim();
	if (!store || !id) return [];
	const all = allBranches(store);
	const selected = /* @__PURE__ */ new Set();
	for (const [dispatchId, row] of store.dispatches.entries()) if (row.topicSetId === id && row.branchSessionId) selected.add(String(row.branchSessionId));
	return projectSelected(store, all, selected, limit, 20);
}
/**
* Every branch of one workspace's topic sets (the console's cross-hub view).
*
* A dispatch row carries a topicSetId, not a workspaceKey, so the workspace is
* resolved through the set (sets are workspace-scoped since v1).
*/
function listWorkspaceBranches(store, workspaceKey, limit = 100) {
	if (!store || !workspaceKey) return [];
	const all = allBranches(store);
	const selected = /* @__PURE__ */ new Set();
	for (const [dispatchId, row] of store.dispatches.entries()) {
		if (!row.branchSessionId) continue;
		const topicSet = row.topicSetId ? store.topicsets.get(row.topicSetId) : void 0;
		if (!(topicSet ? topicSet.workspaceKey === workspaceKey : (row.tags ?? []).includes("ws:" + workspaceKey))) continue;
		selected.add(String(row.branchSessionId));
	}
	return projectSelected(store, all, selected, limit, 1e3);
}
/**
* branchSessionId → the latest task dispatched into it (newest row wins).
*
* The panel's topic-set branch rows carry this excerpt so a preserved branch
* stays identifiable after a restart: title + owning set + task summary, read
* from the durable ledger alone (no live handle required).
*/
function latestTaskByBranch(store) {
	const latest = /* @__PURE__ */ new Map();
	if (store) for (const [, row] of store.dispatches.entries()) {
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId) continue;
		const current = latest.get(branchId);
		if (!current || compareDispatchesNewestFirst(row, current.row) <= 0) latest.set(branchId, {
			task: String(row.task ?? ""),
			row
		});
	}
	const out = /* @__PURE__ */ new Map();
	for (const [branchId, row] of latest) out.set(branchId, row.task);
	return out;
}
/** branchSessionId → the hubs that dispatched into it (panel branch cards). */
function hubsByBranch(store) {
	const map = /* @__PURE__ */ new Map();
	if (!store) return map;
	for (const [, row] of store.dispatches.entries()) {
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId || !row.hubSessionId) continue;
		const list = map.get(branchId);
		if (list) {
			if (!list.includes(row.hubSessionId)) list.push(row.hubSessionId);
		} else map.set(branchId, [row.hubSessionId]);
	}
	return map;
}
/**
* The hub-facing context card (R19 需求②): "these are your branches right now".
*
* Deliberately terse and bounded: the card is appended on every user step, so a
* 20-branch list would tax every turn. It is omitted entirely when the hub has
* no associated branch, and it always ends with the dispatch rule that keeps the
* hub from re-dispatching a branch that is merely idle.
*
* R30 需求⑤.2: when the round's recall matched topic sets, the card also carries
* those sets' branch lists (标题/标签/状态/最后活动) — the "按话题集检索其下分支
* 会话" half of the retrieval routing, read from the durable ledger (no host
* call). Bounded like the hub section: at most the caller's sections, each
* capped at `maxItems` rows.
*/
function renderHubBranchesCard(rows, options = {}) {
	const now = options.now ?? Date.now();
	const maxItems = Math.max(1, Math.min(20, options.maxItems ?? 8));
	const setSections = (options.topicSets ?? []).filter((section) => section.rows.length > 0);
	if (rows.length === 0 && setSections.length === 0) return "";
	const lines = [];
	if (rows.length > 0) {
		const working = rows.filter((row) => row.status === "working").length;
		const failed = rows.filter((row) => row.status === "failed").length;
		lines.push(injectionTitle("branch") + " 本会话在该话题集拉起的分支：");
		for (const row of rows.slice(0, maxItems)) {
			const parts = [
				`${row.status === "working" ? "工作中" : row.status === "failed" ? "失败待处理" : "空闲"}`,
				row.topicSetTitle ? `话题集「${row.topicSetTitle}」` : "无话题集",
				relativeAgo(row.lastActivityAt, now)
			];
			if (row.tags.length > 0) parts.push(`标签 ${row.tags.join(" / ")}`);
			if (row.purpose) parts.push(`用途 ${row.purpose}`);
			if (row.sealed) parts.push("已封存");
			if (row.reuseCount && row.reuseCount > 0) parts.push(`复用 ${row.reuseCount} 次`);
			if (row.shared) parts.push(`与另外 ${row.hubs.length - 1} 个中枢共享`);
			lines.push(`- ${row.title}（${parts.join(" · ")}）`);
		}
		if (rows.length > maxItems) lines.push(`- …另有 ${rows.length - maxItems} 个分支（面板可查看全部）`);
		lines.push(`共 ${rows.length} 个分支：${working} 工作中 / ${failed} 失败 / ${rows.length - working - failed} 空闲。`);
		lines.push("同一任务的直接后续用 mode=continue（忙则排队）；mode=auto 只在同一用途的直接后续时复用，主题相近但职责不同会新建并附前序结论摘要。并行新任务用 tasks[]，每个任务独占一个分支并统一汇总。");
	}
	for (const section of setSections) {
		lines.push("");
		lines.push(`话题集「${section.title}」的分支（按话题集检索，可继续/复用）：`);
		for (const row of section.rows.slice(0, maxItems)) {
			const parts = [row.status === "working" ? "工作中" : row.status === "failed" ? "失败待处理" : "空闲", relativeAgo(row.lastActivityAt, now)];
			if (row.tags.length > 0) parts.push(`标签 ${row.tags.join(" / ")}`);
			if (row.shared) parts.push(`与另外 ${row.hubs.length - 1} 个中枢共享`);
			lines.push(`- ${row.title}（${parts.join(" · ")}）`);
		}
		if (section.rows.length > maxItems) lines.push(`- …另有 ${section.rows.length - maxItems} 个分支（面板可查看全部）`);
	}
	return lines.join("\n");
}
/**
* Is this agent a HUB session of its workspace?
*
* R33 需求②: a hub is a POSITIVE mark, never "a top-level session with no
* parentSession". That negation classified every ordinary conversation as a hub
* (the guard then denied bash/write/subagent in all of them) and contradicted
* the branch rule for a root member reused as a branch. {@link resolveRole}
* owns the single decision: branch facts win, hub marks are workspace-scoped,
* everything else is an ordinary session.
*
* Never throws: a store read failure answers `false` (ordinary), which keeps the
* prompt gate and the guard total.
*/
function isHubSession(store, agent) {
	try {
		return resolveRole(store, agent).role === "hub";
	} catch {
		return false;
	}
}
/** Prefix of every host-native session the plugin creates as a hub (`newId('session')` in panel.ts). */
const HUB_ID_PREFIX = "session-";
/**
* R31 需求①: the historical flavour prefix of plugin hub titles
* (`SuperMemory 中枢 · <id4>`). R41 stopped GENERATING it — a session name is now
* a direct description of its work — but the constant stays because the one-time
* migrations still recognize those old rows (hub records + rename pass).
*/
const HUB_TITLE_PREFIX = "SuperMemory 中枢";
/** The pre-R31 hub title prefix ('新会话 · <id4>'); hub-title-migration renames it. */
const LEGACY_HUB_TITLE_PREFIX = "新会话";
/**
* R59 Phase 1b: the legacy/neutral predicates are the POLICY's — the rail, the
* panel, the migration and the gate must never disagree about what counts as a
* topic-less name. Kept as named wrappers for the existing callers.
*/
function isLegacyHubTitle(title) {
	return isLegacyTitle(title);
}
/**
* R41 需求③ / R43 需求②③: the title a plugin-created hub session gets.
*
* R41 named it after the work alone, so a hub opened before its first message
* (sidebar 新建会话 / 「＋新中枢会话」 with an empty composer) showed the bare
* neutral 「新会话」 — which says nothing about the session, and (see R43 ①)
* even made the shell's New-session capture interceptor treat the chat card of
* such a hub as a 新建会话 control. R43 makes the name meaningful by default:
*
*   `<工作区名> · <主题/首条消息摘要>`   (≤ 80 UTF-8 bytes, see policy)
*   `<工作区名> · 新会话`                (no topic yet — still says WHICH workspace)
*
* R59 Phase 1b: the composition is the POLICY's ({@link composeHubTitle}) — no
* local budget, no second truncation rule. A durable copy written by this helper
* is therefore byte-identical to what the gate writes to the host.
*
* @param _sessionId - kept in the signature for callers/tests; an id suffix is
*   not a description and is never part of the title.
* @param firstMessage - opening message used as the work summary.
* @param cwd - workspace path (or its canonical key) for the label.
*/
function hubSessionTitle(_sessionId, firstMessage = "", cwd = "") {
	return composeHubTitle(cwd, firstMessage);
}
/**
* R43 需求②: does this title carry NO topic — i.e. is it the neutral default of
* ANY generation? The upgrade paths (panel send, first-message event hook and
* the startup rename pass) use it so they never overwrite a name a person or
* the host title service chose. Recognised neutral shapes:
*   - empty / the bare fallback 「新会话」;
*   - the R31 brand prefix 「SuperMemory 中枢 …」 and the pre-R31 「新会话 · id」;
*   - the R43 default `<工作区名> · 新会话` (with the caller's workspace, or any
*     workspace when the path is unknown).
*/
function isNeutralHubTitle(title, cwd = "") {
	return isNeutralTitle(title, cwd);
}
/**
* Is this id minted by the plugin as a WORK BRANCH? Fresh dispatches use
* `branch-*` and forks `fork-*`. This is the static half of the hub/branch
* rule: dispatch records a fresh branch with `kind:'root'` (it is a root of its
* own new session, not a fork), so `kind` alone cannot distinguish it from a
* topic-set hub. The prefix can.
*/
function isPluginBranchId(sessionId) {
	return sessionId.startsWith("branch-") || sessionId.startsWith("fork-");
}
function serviceOf(ctx, name) {
	try {
		return ctx.get?.(name);
	} catch {
		return;
	}
}
/**
* Build the "is this session running right now?" probe for the rail's dot.
*
* `Agent.status` is the host's ONLY positive activity signal (`idle` ⇄
* `running`; agent disposal removes the registry entry — see dsh-agent
* runtime-types). Session attachment (`ctx.sessions` / `sessionQuery` `live`) is
* NOT activity: a session that ended its turn stays attached, which is exactly
* why the old `live` mapping showed green dots on ended conversations.
*
* One `agents.list()` enumeration is preferred (O(sessions)); a host that only
* exposes `agents.get()` degrades to one lookup per row. Every failure mode —
* no agents service, a thrown lookup, a malformed value — answers `false`,
* because the requirement is "unknown stays dark".
*/
function runningProbe(ctx) {
	if (!ctx) return () => false;
	const agents = serviceOf(ctx, "agents");
	if (!agents) return () => false;
	try {
		if (typeof agents.list === "function") {
			const rows = agents.list();
			if (Array.isArray(rows)) {
				const running = /* @__PURE__ */ new Set();
				for (const agent of rows) {
					if (agent?.status !== "running") continue;
					const id = String(agent.id ?? "");
					if (id) running.add(id);
				}
				return (sessionId) => running.has(sessionId);
			}
		}
	} catch {}
	const get = agents.get;
	if (typeof get !== "function") return () => false;
	return (sessionId) => {
		try {
			return get.call(agents, sessionId)?.status === "running";
		} catch {
			return false;
		}
	};
}
/**
* Every FORK member id of any topic set (archived sets included) — the actual
* branch sessions. Root members are the topic-set's own hub conversation and
* must stay in the rail.
*/
function topicSetBranchIds(store) {
	const ids = /* @__PURE__ */ new Set();
	if (!store) return ids;
	for (const [, topicSet] of store.topicsets.entries()) for (const member of topicSet.members) if (member.kind === "fork") ids.add(member.sessionId);
	return ids;
}
/**
* The active topic set that owns one session as its ROOT member, newest
* `lastActiveAt` first. Used to badge a hub conversation with its set.
*/
function topicSetOfRootMember(store, sessionId) {
	if (!store) return void 0;
	let best;
	for (const [id, topicSet] of store.topicsets.entries()) {
		if (topicSet.status !== "active") continue;
		for (const member of topicSet.members) {
			if (member.sessionId !== sessionId || member.kind !== "root") continue;
			if (!best || member.lastActiveAt > best.at) best = {
				id,
				title: topicSet.title,
				at: member.lastActiveAt
			};
		}
	}
	return best ? {
		id: best.id,
		title: best.title
	} : void 0;
}
/** A fallback title when the title seam is unavailable. */
function fallbackTitle(sessionId) {
	return `未命名会话 ${sessionId.slice(-4)}`;
}
/**
* Distinct branch sessions one hub dispatched into, and how many of those still
* have an open dispatch. Reads the dispatch table (the existing hub↔branch
* relation) instead of adding a second bookkeeping row.
*/
function branchStatsOf(store, hubSessionId) {
	if (!store) return {
		total: 0,
		working: 0
	};
	const all = /* @__PURE__ */ new Set();
	const working = /* @__PURE__ */ new Set();
	for (const [, row] of store.dispatches.entries()) {
		if (row.hubSessionId !== hubSessionId) continue;
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId) continue;
		all.add(branchId);
		if (isOpenDispatch(row)) working.add(branchId);
	}
	return {
		total: all.size,
		working: working.size
	};
}
/**
* List the hub sessions of one workspace, newest activity first.
*
* R35: despite the historical name/field (`origin: 'hub'`), this is a discovery
* list — see the module header ("DISCOVERY VIEW, NOT ROLE AUTHORITY"). Role
* authority is resolveRole only.
*
* @param ctx - host context (sessionQuery/sessions are read with `get`).
* @param store - the plugin store (topic-set membership + workspace facts).
* @param cwd - workspace root the panel currently points at.
* @param limit - maximum rows (default {@link HUB_SESSION_LIMIT}).
*/
async function listHubSessions(ctx, store, cwd, limit = 50) {
	if (!ctx || !cwd) return [];
	const workspaceKey = workspaceKeyOf(cwd);
	const branchIds = topicSetBranchIds(store);
	let records;
	const query = serviceOf(ctx, "sessionQuery");
	if (query && typeof query.listSessions === "function") try {
		records = await query.listSessions();
	} catch {
		records = void 0;
	}
	if (!records) try {
		const live = serviceOf(ctx, "sessions");
		records = (typeof live?.list === "function" ? live.list() : []).map((session) => ({
			header: session.header ?? { id: session.id },
			live: true,
			persisted: false
		}));
	} catch {
		records = [];
	}
	const hubs = [];
	for (const record of records) {
		const header = record?.header ?? {};
		const sessionId = String(header.id ?? "");
		if (!sessionId) continue;
		if (!header.cwd || workspaceKeyOf(header.cwd) !== workspaceKey) continue;
		if (header.parentSession) continue;
		if (header.origin === "subagent" || header.origin === "side") continue;
		if (isPluginBranchId(sessionId)) continue;
		if (branchIds.has(sessionId)) continue;
		hubs.push({
			record,
			sessionId
		});
	}
	if (hubs.length === 0) return [];
	const titles = /* @__PURE__ */ new Map();
	if (query && typeof query.readTitleSnapshots === "function") try {
		const observations = await query.readTitleSnapshots(hubs.map((hub) => hub.sessionId));
		for (const observation of observations) {
			if (!observation || observation.status !== "fulfilled") continue;
			const sessionId = String(observation.sessionId ?? "");
			const title = observation.value?.title?.title;
			if (!sessionId || typeof title !== "string" || !title.trim()) continue;
			titles.set(sessionId, {
				title: title.trim(),
				...typeof observation.value?.title?.updatedAt === "number" ? { updatedAt: observation.value.title.updatedAt } : {}
			});
		}
	} catch {}
	const isRunning = runningProbe(ctx);
	const rows = hubs.map(({ record, sessionId }) => {
		const title = titles.get(sessionId);
		const createdAt = typeof record.header.createdAt === "number" ? record.header.createdAt : 0;
		const sessionCwd = String(record.header.cwd ?? cwd);
		const owner = topicSetOfRootMember(store, sessionId);
		const branchStats = branchStatsOf(store, sessionId);
		const hostTitle = title?.title ?? fallbackTitle(sessionId);
		const shown = resolveSessionTitle(ctx, store, sessionId) || hostTitle;
		const naming = titleRow(store, sessionId);
		const hostNeedsName = !title?.title || isNeutralHubTitle(title.title, sessionCwd) || isLegacyHubTitle(title.title);
		return {
			sessionId,
			title: shown,
			titleState: naming?.state ?? "",
			autoTitleAvailable: Boolean(naming?.autoTitle || naming?.desiredTitle),
			titleRepairable: Boolean(naming?.state !== "user-locked" && (!naming || naming.state === "deferred" || hostNeedsName)),
			live: isRunning(sessionId),
			online: record.live === true,
			updatedAt: title?.updatedAt ?? createdAt,
			createdAt,
			origin: "hub",
			cwd: sessionCwd,
			workspaceKey: workspaceKeyOf(sessionCwd),
			...owner ? {
				topicSetId: owner.id,
				topicSetTitle: owner.title
			} : {},
			branches: branchStats.total,
			workingBranches: branchStats.working
		};
	});
	rows.sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
	const cap = Math.max(1, Math.min(50, Number(limit) || 50));
	return rows.slice(0, cap);
}
// src/memory-versions.ts
/**
* R30 需求①: 记忆的版本控制（就地更新 + 升版 + 历史归档）。
*
* 模型（与「记忆集合 + 条目」两级模型并行的第三维度）：
* - `memories` 行永远只有一条（同一 key 不新开行）：更新 = 就地修改
*   title/text/tags/集合，version+1；
* - `memory_versions` 是完整的版本日志：每个版本一行完整快照（标题/标签/
*   正文/集合），当前版本同时存在于 memories 行与最后一条历史行；
* - 写入语义：create=新建 v1 并归档 v1（changeType 'create'）；update=就地
*   更新升版并归档新版本（changeType 'update'）；migrate=旧记忆惰性迁移补的
*   v1 历史（changeType 'migrate'，不丢数据、不改写正文）。
*
* 本模块是版本化读写的**唯一入口**（类似 questions.ts 对 questions 表的模式）：
* tools.ts 的 memory_remember、panel.ts 的面板新建/编辑、webui.ts 的管理台
* 编辑、maintenance.ts 的自动抽取都走这里，任何路径都不允许绕过版本化直接
* `memories.put/update`。
*
* 兼容：旧介质没有 memory_versions 表（或宿主降级存储）时，写路径退化为
* 「只改 memories 行、不写历史」，读路径退化为「只有当前版本」——与
* questions.ts 的 questionsOf 同一套容错。
* @module supermemory/memory-versions
*/
/** True when this store can persist memory history rows. */
function memoryVersionsSupported(store) {
	const table = store?.memoryVersions;
	return !!table && typeof table.put === "function" && typeof table.entries === "function";
}
/** 当前记忆的版本号（旧记录没有 version 字段时读作 1，与 zod 默认值一致）。 */
function currentVersionOf(memory) {
	const version = Number(memory?.version);
	return Number.isInteger(version) && version > 0 ? version : 1;
}
/**
* 版本化创建：写入 memories 行（version=1）并归档一条 v1 历史
* （changeType 'create'）。返回新记忆 id；没有历史表时只写 memories 行。
*/
async function createMemoryVersioned(store, workspaceKey, input, now = Date.now()) {
	const memoryId = newId("mem");
	const memory = {
		workspaceKey,
		title: input.title ?? "",
		text: input.text,
		keywords: [...input.tags ?? []],
		...input.key ? { key: input.key } : {},
		...input.collectionId ? { collectionId: input.collectionId } : {},
		sourceSessionId: input.sourceSessionId,
		sourceSeq: input.sourceSeq,
		status: "active",
		version: 1,
		createdAt: now,
		updatedAt: now
	};
	await store.memories.put(memoryId, memory);
	await archiveVersion(store, {
		workspaceKey,
		memoryId,
		version: 1,
		title: memory.title,
		text: memory.text,
		tags: memory.keywords,
		collectionId: input.collectionId,
		updatedAt: now,
		changeType: "create"
	});
	return memoryId;
}
function sameText(left, right) {
	return textFormatKey(left) === textFormatKey(right);
}
/**
* M1（Q04）: 标题比较走格式归一键（压空白 + 去首尾 + 大小写折叠），
* `contentChanged` 与 `memoryContentUnchanged` 共用，
* 因此「只改大小写 / 只多一个尾空格」不会再产生一次正式升版。
*/
function sameTitle(left, right) {
	return titleFormatKey(left) === titleFormatKey(right);
}
function sameTags(left, right) {
	const a = (left ?? []).map((tag) => String(tag).trim().toLowerCase()).filter(Boolean);
	const b = (right ?? []).map((tag) => String(tag).trim().toLowerCase()).filter(Boolean);
	if (a.length !== b.length) return false;
	const set = new Set(b);
	return a.every((tag) => set.has(tag));
}
/** 内容是否变化（正文/标题/标签/集合任一不同即算变化，集合变更也记入历史）。 */
function contentChanged(memory, patch) {
	if (patch.text !== void 0 && !sameText(memory.text, patch.text)) return true;
	if (patch.title !== void 0 && !sameTitle(memory.title, patch.title)) return true;
	if (patch.tags !== void 0 && !sameTags(memory.keywords, patch.tags)) return true;
	if (patch.collectionId !== void 0 && (patch.collectionId ?? "") !== (memory.collectionId ?? "")) return true;
	if (patch.key !== void 0 && (patch.key ?? "") !== (memory.key ?? "")) return true;
	return false;
}
/**
* 内容三要素（标题/正文/标签）是否都没变——集合归属另算。
*
* 写路径用它做「幂等快速判定」：内容没变时不必去解析集合归属，否则一次
* 完全相同内容的重写可能顺手新建一个空集合（记忆却没被挂上去）。
*/
function memoryContentUnchanged(memory, patch) {
	if (patch.text !== void 0 && !sameText(memory.text, patch.text)) return false;
	if (patch.title !== void 0 && !sameTitle(memory.title, patch.title)) return false;
	if (patch.tags !== void 0 && !sameTags(memory.keywords, patch.tags)) return false;
	return true;
}
/**
* 版本化就地更新：同 key 不同内容时直接改当前记忆并 version+1，把新版本整体
* 归档进 memory_versions（旧版本从它创建/上一次更新起就已在档）。
*
* 幂等：内容完全相同 → 不升版、不写历史（status 'unchanged'）。
* 记忆不存在 / 不属于该工作区时返回 undefined（调用方自行报错）。
*/
async function updateMemoryVersioned(store, workspaceKey, memoryId, patch, now = Date.now()) {
	const memory = store.memories.get(memoryId);
	if (!memory || memory.workspaceKey !== workspaceKey) return void 0;
	const version = currentVersionOf(memory);
	if (!contentChanged(memory, patch)) return {
		status: "unchanged",
		version,
		memoryId
	};
	const next = {
		...memory,
		...patch.text !== void 0 ? { text: patch.text } : {},
		...patch.title !== void 0 ? { title: patch.title } : {},
		...patch.tags !== void 0 ? { keywords: [...patch.tags] } : {},
		...patch.collectionId !== void 0 ? patch.collectionId ? { collectionId: patch.collectionId } : { collectionId: void 0 } : {},
		...patch.key !== void 0 ? patch.key ? { key: patch.key } : { key: void 0 } : {},
		version: version + 1,
		updatedAt: now
	};
	await store.memories.update(memoryId, () => next);
	await archiveVersion(store, {
		workspaceKey,
		memoryId,
		version: next.version,
		title: next.title,
		text: next.text,
		tags: next.keywords,
		collectionId: next.collectionId,
		updatedAt: now,
		changeType: "update"
	});
	return {
		status: "updated",
		version: next.version,
		memoryId
	};
}
/** 归档一条历史版本（内部入口；没有历史表时静默跳过）。 */
async function archiveVersion(store, row) {
	const table = store.memoryVersions;
	if (!table) return;
	const record = {
		workspaceKey: row.workspaceKey,
		memoryId: row.memoryId,
		version: row.version,
		title: row.title ?? "",
		text: row.text,
		tags: [...row.tags ?? []],
		...row.collectionId ? { collectionId: row.collectionId } : {},
		updatedAt: row.updatedAt,
		changeType: row.changeType
	};
	await table.put(newId("memv"), record);
}
/** 一条记忆的全部历史版本（按版本号升序；没有历史表时返回空数组）。 */
function memoryHistoryOf(store, memoryId) {
	const table = store.memoryVersions;
	if (!table) return [];
	const rows = [];
	for (const [, row] of table.entries()) {
		if (row.memoryId !== memoryId) continue;
		rows.push(row);
	}
	rows.sort((a, b) => a.version - b.version || a.updatedAt - b.updatedAt);
	return rows;
}
/** 同一工作区、active、带该 key 的记忆（用于「同 key → 就地更新」判定）。 */
function findMemoryByKey(store, workspaceKey, key) {
	for (const entry of store.memories.entries()) {
		const [id, memory] = entry;
		if (memory.workspaceKey !== workspaceKey || memory.status !== "active") continue;
		if (memory.key !== key) continue;
		return [id, memory];
	}
}
/**
* 惰性迁移：给「没有任何历史行」的旧记忆补一条 v1 历史（changeType 'migrate'），
* 不改写正文/标题/标签/集合，也不动 version（旧记录读时即 version=1）。
*
* 判重按 memoryId 查历史表，所以天然幂等：新写入的记忆create 时已在档，
* 不会重复补；可以像 migrateFlatMemories 一样在 recall/remember 前调用。
*/
async function migrateMemoryVersions(store, workspaceKey, now = Date.now()) {
	const table = store.memoryVersions;
	if (!table) return { migrated: 0 };
	const seen = /* @__PURE__ */ new Set();
	for (const [, row] of table.entries()) {
		if (row.workspaceKey !== workspaceKey) continue;
		seen.add(row.memoryId);
	}
	let migrated = 0;
	for (const [id, memory] of store.memories.entries()) {
		if (memory.workspaceKey !== workspaceKey) continue;
		if (seen.has(id)) continue;
		await archiveVersion(store, {
			workspaceKey,
			memoryId: id,
			version: currentVersionOf(memory),
			title: memory.title ?? "",
			text: memory.text,
			tags: memory.keywords ?? [],
			collectionId: memory.collectionId,
			updatedAt: memory.updatedAt ?? now,
			changeType: "migrate"
		});
		migrated += 1;
	}
	return { migrated };
}
export { stripLeadingDescription as $, resolveSessionTitle as A, composeBranchTitleFull as B, listHubBranches as C, relativeAgo as D, projectBranch as E, mirrorHubTitle as F, isNeutralTitle as G, composeHubTitleFull as H, patchTitleRow as I, clipEllipsis as J, validateManualTitle as K, titleRow as L, ensureTitleRow as M, hubRecord as N, renderHubBranchesCard as O, memberTitleOf as P, sessionTitleFor as Q, clipTitleBytes as R, latestTaskByBranch as S, listWorkspaceBranches as T, composeRecordedHubTitle as U, composeHubTitle as V, isLegacyTitle as W, describeSessionTitle as X, currentSessionTitle as Y, firstLine as Z, compareDispatchesNewestFirst as _, memoryHistoryOf as a, isOpenDispatch as b, updateMemoryVersioned as c, LEGACY_HUB_TITLE_PREFIX as d, errorText as et, hubSessionTitle as f, listHubSessions as g, isPluginBranchId as h, memoryContentUnchanged as i, sessionTitleOf as j, taskExcerpt as k, HUB_ID_PREFIX as l, isNeutralHubTitle as m, currentVersionOf as n, readHostTitle as nt, memoryVersionsSupported as o, isLegacyHubTitle as p, cleanTitleText as q, findMemoryByKey as r, writeHostTitle as rt, migrateMemoryVersions as s, createMemoryVersioned as t, isSessionLive as tt, HUB_TITLE_PREFIX as u, hubsByBranch as v, listTopicSetBranches as w, isUnresolvedFailure as x, isHubSession as y, composeBranchTitle as z };
