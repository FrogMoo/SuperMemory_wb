import { t as __exportAll } from "./rolldown-runtime-BJohB4LM.js";
import { t as newId } from "./store-Bvz7NA8J.js";
import { S as topicSetIdsOf, i as clipWithNote, n as clipAtBoundary, r as clipMarked } from "./clip-geG78TXY.js";
// src/questions.ts
/** Dispatch states that no longer own the branch's work. */
const TERMINAL = /* @__PURE__ */ new Set([
	"delivered",
	"failed",
	"interrupted"
]);
/**
* Structural view of the questions table that tolerates a partial store
* (older test double / a medium opened before the table existed). Every reader
* goes through this instead of assuming `store.questions`.
*/
function questionsOf(store) {
	return store?.questions;
}
/** The dispatch a branch currently belongs to, preferring a still-open one. */
function dispatchOfBranch(store, branchSessionId) {
	let newest;
	let newestOpen;
	for (const [dispatchId, record] of store.dispatches.entries()) {
		if (record.branchSessionId !== branchSessionId) continue;
		if (!newest || record.createdAt >= newest[1].createdAt) newest = [dispatchId, record];
		if (TERMINAL.has(String(record.status))) continue;
		if (!newestOpen || record.createdAt >= newestOpen[1].createdAt) newestOpen = [dispatchId, record];
	}
	return newestOpen ?? newest;
}
/** Open questions of one dispatch, oldest first. */
function openQuestionsOfDispatch(store, dispatchId) {
	const table = questionsOf(store);
	if (!table || !store) return [];
	const rows = [];
	for (const [, question] of table.entries()) {
		if (question.status !== "open" || question.dispatchId !== dispatchId) continue;
		rows.push(question);
	}
	rows.sort((a, b) => a.createdAt - b.createdAt);
	return rows;
}
/** R61: ids of the open blocking model-error questions of one dispatch. */
function openModelQuestionIdsOfDispatch(store, dispatchId) {
	const table = questionsOf(store);
	if (!table) return [];
	const ids = [];
	for (const [id, question] of table.entries()) {
		if (question.status !== "open" || question.dispatchId !== dispatchId) continue;
		if (!question.blocking || !question.title.startsWith("模型错误需裁决：")) continue;
		ids.push(id);
	}
	return ids;
}
/** Open questions of one parallel group (all members), oldest first. */
function openQuestionsOfGroup(store, groupId) {
	const table = questionsOf(store);
	if (!table || !store) return [];
	const rows = [];
	for (const [, question] of table.entries()) {
		if (question.status !== "open" || question.groupId !== groupId) continue;
		rows.push(question);
	}
	rows.sort((a, b) => a.createdAt - b.createdAt);
	return rows;
}
/**
* Open questions visible to one hub: everything whose topic set belongs to the
* hub's workspace, plus anything dispatched by this very hub (a dispatch always
* resolves a topic set, so the second arm is only a safety net).
*/
function questionsForHub(store, workspaceKey, hubSessionId, status = "open") {
	const table = questionsOf(store);
	if (!table || !store) return [];
	const ownSets = topicSetIdsOf(store, workspaceKey);
	const rows = [];
	for (const [id, question] of table.entries()) {
		if (status !== "all" && question.status !== status) continue;
		if (!(question.topicSetId ? ownSets.has(question.topicSetId) : false) && (!hubSessionId || question.hubSessionId !== hubSessionId)) continue;
		rows.push({
			id,
			question
		});
	}
	rows.sort((a, b) => a.question.createdAt - b.question.createdAt);
	return rows;
}
/**
* R61: the first UNRESOLVED blocking model/quota question of one workspace.
* This is the dispatch gate's evidence: while a user decision is pending, new
* dispatches must not silently pile more work onto the same exhausted route.
*/
function openModelBlockingQuestion(store, workspaceKey) {
	const table = questionsOf(store);
	if (!table || !store) return void 0;
	const ownSets = topicSetIdsOf(store, workspaceKey);
	for (const [id, question] of table.entries()) {
		if (question.status !== "open" || !question.blocking) continue;
		if (!question.title.startsWith("模型错误需裁决：")) continue;
		if (!question.topicSetId || !ownSets.has(question.topicSetId)) continue;
		return {
			id,
			question
		};
	}
}
function normalizeSeverity(raw) {
	return raw === "low" || raw === "high" ? raw : "medium";
}
/**
* Normalise one stored string to its budget.
*
* R47: the LONG fields (question / progress / defaultPlan / answer) are clipped
* at a sentence boundary with an omission note instead of a raw `slice` — the
* hub reads these verbatim in the relay block, and a mid-sentence cut hid the
* fact that anything was missing. Short label fields keep the plain clip (a
* note would overwhelm them). Stored notes carry no re-fetch clue (`hint: ''`):
* a question is not a memory.
*/
function clip(raw, max) {
	return String(raw ?? "").trim().slice(0, max);
}
function clipLong(raw, max) {
	const text = String(raw ?? "").trim();
	if (Array.from(text).length <= max) return text;
	return clipWithNote(text, max, "");
}
/**
* Persist one branch question against the dispatch that owns the branch.
*
* Refuses when the caller is not a branch: a hub that needs a user decision
* must use `ask_user_question` directly, never this channel (the hub is the one
* that aggregates, so a hub question stored here would never be asked).
*/
async function raiseQuestion(store, branchSessionId, input) {
	const found = dispatchOfBranch(store, branchSessionId);
	if (!found) return {
		status: "error",
		message: "memory_raise_question 仅分支会话使用：当前会话没有对应的派发记录。中枢需要用户裁决时直接用 ask_user_question；不需要裁决时按最合理解释继续。"
	};
	return raiseQuestionForDispatch(store, found[0], input);
}
/**
* R61: persist one question against an EXACT dispatch id.
*
* The observe/dispatch failure paths have the dispatch row in hand and must not
* let dispatchOfBranch pick a sibling. Idempotent per (dispatchId, title): a
* repeated settle tick reuses the open question instead of duplicating it.
*/
async function raiseQuestionForDispatch(store, dispatchId, input) {
	const table = questionsOf(store);
	if (!table) return {
		status: "error",
		message: "问题存储不可用（存储域未打开），问题未上交；请把该问题写进最终汇报。"
	};
	const dispatch = store.dispatches.get(dispatchId);
	if (!dispatch) return {
		status: "error",
		message: "派发 " + dispatchId + " 不存在，问题无法关联。"
	};
	const branchSessionId = dispatch.branchSessionId;
	const title = clip(input.title, 80);
	const text = clipLong(input.question, 2e3);
	if (!title) return {
		status: "error",
		message: "title 不能为空：给出一句可扫读的问题标题。"
	};
	if (!text) return {
		status: "error",
		message: "question 不能为空：写清要用户裁决什么。"
	};
	for (const [id, existing] of table.entries()) if (existing.status === "open" && existing.dispatchId === dispatchId && existing.title === title) return {
		status: "recorded",
		questionId: id,
		dispatchId,
		blocking: existing.blocking,
		message: "该派发已存在同一问题（" + id + "），未重复登记。"
	};
	const options = (input.options ?? []).map((option) => clipMarked(option, 120)).filter(Boolean).slice(0, 8);
	const blocking = input.blocking === true;
	const now = Date.now();
	const questionId = newId("q");
	const record = {
		dispatchId,
		...dispatch.groupId ? { groupId: dispatch.groupId } : {},
		...dispatch.topicSetId ? { topicSetId: dispatch.topicSetId } : {},
		branchSessionId,
		...dispatch.hubSessionId ? { hubSessionId: dispatch.hubSessionId } : {},
		branchTask: clipMarked(dispatch.task, 200),
		title,
		question: text,
		options,
		severity: normalizeSeverity(input.severity),
		blocking,
		progress: clipLong(input.progress, 1500),
		defaultPlan: clipLong(input.defaultPlan, 1e3),
		status: "open",
		createdAt: now,
		updatedAt: now
	};
	await table.put(questionId, record);
	return {
		status: "recorded",
		questionId,
		dispatchId,
		blocking,
		message: blocking ? `已上交中枢（${questionId}）。这是阻塞问题：中枢汇总所有分支的问题后一次性向用户提问。请结束本轮并在汇报里写清已完成的进度与默认备选方案，不要在本分支里等待用户。` : `已上交中枢（${questionId}）。blocking=false：不要等待用户，继续按最合理解释推进并完成实质工作，把做出的假设写进最终汇报。`
	};
}
/** Mark questions resolved, optionally recording the user's answer. */
async function resolveQuestions(store, ids, answer) {
	const table = questionsOf(store);
	if (!table) return 0;
	let resolved = 0;
	const takenAnswer = clipLong(answer, 2e3);
	for (const id of ids) {
		const row = table.get(id);
		if (!row || row.status === "resolved") continue;
		await table.update(id, (record) => ({
			...record,
			status: "resolved",
			...takenAnswer ? { answer: takenAnswer } : {},
			updatedAt: Date.now()
		}));
		resolved++;
	}
	return resolved;
}
/** One rendered line block per question, shared by relays and the hub listing. */
function questionLines(question) {
	const lines = [`- ${question.blocking ? "[阻塞]" : "[非阻塞]"} ${question.title}：${question.question}`];
	if (question.options.length > 0) lines.push(`  可选：${question.options.join(" / ")}`);
	if (question.progress) lines.push(`  已完成：${question.progress}`);
	if (question.defaultPlan) lines.push(`  默认备选：${question.defaultPlan}`);
	return lines;
}
/**
* The relay block a hub sees after a dispatch/group settles. Empty when the
* branch raised nothing, so existing relay texts stay byte-identical.
*/
function renderQuestionsBlock(questions, title = "本分支上交的问题（中枢汇总后统一向用户提问）：") {
	if (questions.length === 0) return "";
	const blocking = questions.filter((question) => question.blocking).length;
	const lines = [`[supermemory-questions] ${title} 共 ${questions.length} 个（阻塞 ${blocking} / 非阻塞 ${questions.length - blocking}）。`];
	for (const question of questions) lines.push(...questionLines(question));
	lines.push("请中枢调用 memory_questions 汇总所有分支的问题，用 ask_user_question 一次向用户提问；不要逐个转发。");
	return lines.join("\n");
}
/** Hub-facing listing rows of `memory_questions`, including the source branch. */
function renderQuestionList(rows) {
	if (rows.length === 0) return "（当前工作区没有待处理的已上交问题）";
	const blocking = rows.filter((row) => row.question.blocking).length;
	const lines = [`待处理问题 ${rows.length} 个（阻塞 ${blocking} / 非阻塞 ${rows.length - blocking}）：`];
	for (const row of rows) {
		const question = row.question;
		const task = question.branchTask ? ` · 分支任务「${clipMarked(question.branchTask, 40)}」` : "";
		lines.push(`${question.blocking ? "⛔" : "•"} ${question.title}（${question.branchSessionId}${task}）`);
		lines.push(`  ${question.question}`);
		if (question.options.length > 0) lines.push(`  可选：${question.options.join(" / ")}`);
		if (question.progress) lines.push(`  已完成：${question.progress}`);
		if (question.defaultPlan) lines.push(`  默认备选：${question.defaultPlan}`);
		if (question.severity !== "medium") lines.push(`  严重度：${question.severity}`);
	}
	lines.push("请去重、按主题合并后，用一次 ask_user_question 向用户提问；用户答复后把裁决派回对应分支（memory_dispatch）。");
	return lines.join("\n");
}
// src/relay-text.ts
/**
* Relay safety valve, NOT a content policy: an answer larger than this is a
* runaway turn, and pushing it whole into the hub's context would crowd out
* everything else. The marker says so and names where the rest lives, instead
* of silently cutting the branch's work the way the old 400-char clip did.
*/
const RELAY_RESULT_MAX_CHARS = 65536;
/** The branch's full answer: `result`, falling back to the short `summary` for
*  episodes written before `result` existed. */
function episodeResult(episode) {
	return episode?.result || episode?.summary || "";
}
/**
* Clip a relay body at the safety valve, saying so instead of cutting silently.
*
* R47: the cut now lands on a sentence boundary (the old raw `slice` could stop
* mid-sentence) and the note reports both sizes plus where the full answer
* lives, so a clipped result is visibly a clip and remains recoverable.
*/
function clipRelayResult(text, branchSessionId) {
	const source = String(text ?? "");
	if (Array.from(source).length <= 65536) return source;
	const kept = clipAtBoundary(source, RELAY_RESULT_MAX_CHARS);
	const omitted = Array.from(source).length - Array.from(kept).length;
	return `${kept}\n……（结果超过 ${RELAY_RESULT_MAX_CHARS} 字，已省略 ${omitted} 字，已截断；完整内容见分支会话 ${branchSessionId} 的记录）`;
}
// src/model-errors.ts
const CATEGORY_LABELS = Object.freeze({
	quota: "额度/配额用尽",
	billing: "计费/订阅不可用",
	auth: "鉴权失败",
	"model-route": "模型路由不可用",
	context: "上下文/令牌超限",
	"rate-limit": "限流（可恢复）",
	timeout: "请求超时（可恢复）",
	network: "网络错误（可恢复）",
	server: "服务端 5xx（可恢复）",
	aborted: "被中止",
	"max-tokens": "输出达到上限",
	unknown: "未知失败"
});
const STAGE_LABELS = Object.freeze({
	"branch-acquire": "分支创建前",
	"branch-wake": "分支唤醒时",
	"branch-turn": "分支执行中",
	"group-member": "并行组成员",
	"group-blocked": "并行组后续成员（已停止派发）"
});
/** True when this category needs a user/model decision (never auto-retry). */
function isDeterministicCategory(category) {
	return category === "quota" || category === "billing" || category === "auth" || category === "model-route" || category === "context";
}
/**
* R61: should a parallel group STOP dispatching after this member?
* Only a deterministic model/quota/auth/context failure qualifies; a retryable
* transient error is reported but must not abort the remaining members.
*/
function groupStopBlock(record) {
	if (record.status !== "failed") return void 0;
	if (!isDeterministicCategory(record.errorCategory)) return void 0;
	return {
		category: String(record.errorCategory),
		message: String(record.errorMessage ?? "")
	};
}
/** Human label for one category. */
function categoryLabel(category) {
	return CATEGORY_LABELS[category] ?? category;
}
/** Human label for one stage. */
function stageLabel(stage) {
	return STAGE_LABELS[stage] ?? stage;
}
/** Remove credentials that adapters sometimes echo back in an error message. */
function redactSensitive(text) {
	return String(text ?? "").replace(/\bsk-[A-Za-z0-9_-]{6,}/g, "sk-***").replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1***").replace(/((?:api[_-]?key|access[_-]?token|secret|password|authorization)\s*[:=]\s*)[^\s,;]+/gi, "$1***");
}
function clipText(text, max) {
	const value = String(text ?? "").trim();
	return value.length <= max ? value : value.slice(0, max - 1) + "…";
}
function stringField(source, key) {
	if (!source || typeof source !== "object") return void 0;
	const value = source[key];
	if (typeof value === "string" && value.trim()) return value.trim();
	if (typeof value === "number") return String(value);
}
/**
* Extract the real failure from a turn/end reason (or any thrown value).
*
* Real shape observed in this workspace's branch logs:
*   { kind: 'error', error: { message: '400: {"message":"…","type":"…"}',
*     code: 'INVALID_REQUEST' } }
* A status-prefixed JSON message is unpacked so the hub sees the provider's
* own sentence, not the HTTP envelope.
*/
function extractBranchError(reason) {
	if (reason === void 0 || reason === null) return {
		message: "（未记录失败原因）",
		raw: ""
	};
	if (typeof reason === "string") return unpackMessage(reason, { raw: redactSensitive(reason) });
	if (reason instanceof Error) return unpackMessage(reason.message, {
		raw: redactSensitive(reason.stack || reason.message),
		...typeof reason.code === "string" ? { code: String(reason.code) } : {}
	});
	if (typeof reason !== "object") return {
		message: redactSensitive(String(reason)),
		raw: redactSensitive(String(reason))
	};
	const record = reason;
	const kind = stringField(record, "kind");
	const turn = typeof record.turn === "number" ? record.turn : void 0;
	const nested = record.error && typeof record.error === "object" ? record.error : void 0;
	const directMessage = stringField(record, "message");
	const nestedMessage = nested ? stringField(nested, "message") : void 0;
	const code = nested ? stringField(nested, "code") : stringField(record, "code");
	const retryable = typeof record.retryable === "boolean" ? record.retryable : typeof nested?.retryable === "boolean" ? Boolean(nested.retryable) : void 0;
	return unpackMessage(nestedMessage ?? directMessage ?? (nested ? safeStringify(nested) : safeStringify(record)), {
		...kind ? { kind } : {},
		...code ? { code } : {},
		...retryable !== void 0 ? { retryableHint: retryable } : {},
		...turn !== void 0 ? { turn } : {},
		raw: redactSensitive(safeStringify(reason))
	});
}
function safeStringify(value) {
	try {
		const text = JSON.stringify(value);
		return typeof text === "string" ? text : String(value);
	} catch {
		return String(value);
	}
}
function unpackMessage(message, base) {
	const raw = redactSensitive(String(message ?? ""));
	const match = /^\s*(\d{3})\s*:\s*(\{[\s\S]*\})\s*$/.exec(raw);
	if (!match) return {
		...base,
		message: clipText(raw, 1200),
		raw: base.raw || raw
	};
	const httpStatus = Number(match[1]);
	try {
		const body = JSON.parse(match[2]);
		const nestedMessage = stringField(body, "message") ?? stringField(body, "error_description") ?? raw;
		const nestedCode = stringField(body, "type") ?? stringField(body, "code");
		return {
			...base,
			...base.code ? {} : nestedCode ? { code: nestedCode } : {},
			httpStatus: Number.isFinite(httpStatus) ? httpStatus : void 0,
			message: clipText(redactSensitive(nestedMessage), 1200),
			raw
		};
	} catch {
		return {
			...base,
			httpStatus: Number.isFinite(httpStatus) ? httpStatus : void 0,
			message: clipText(raw, 1200),
			raw
		};
	}
}
/** Lower-cased haystack combining message, code, kind and raw evidence. */
function haystack(input) {
	return [
		input.message,
		input.code ?? "",
		input.kind ?? "",
		input.raw ?? ""
	].join(" ").toLowerCase();
}
const QUOTA_RE = /(\bquota\b|\bbilling\b|insufficient|\bcredits?\b|\bbalance\b|subscription|no active .*plan|payment|\b402\b|额度|配额|余额|欠费|套餐|订阅|计费|付费)/;
const AUTH_RE = /(invalid.*(api[_-]?key|token|credential)|unauthori[sz]ed|forbidden|\b401\b|\b403\b|permission denied|鉴权|密钥|无权)/;
const MODEL_ROUTE_RE = /(model.*(not found|does not exist|not exist|unsupported|not supported|unknown|invalid)|no such model|invalid model|模型.*(不存在|不支持|未知|无效)|provider.*(not found|unknown)|route.*(not found|unsupported))/;
const CONTEXT_RE = /(context (length|window)|maximum context|too many tokens|token limit|prompt is too long|上下文.*(超|上限)|超出.*上下文)/;
const RATE_RE = /(\b429\b|rate.?limit|too many requests|throttl|限流|频率过高|请求过于频繁)/;
const TIMEOUT_RE = /(timeout|timed out|etimedout|deadline exceeded|超时)/;
const NETWORK_RE = /(econnreset|econnrefused|enotfound|eai_again|socket hang up|network error|fetch failed|connection (reset|refused|closed)|epipe|网络错误|连接.*(重置|拒绝|关闭))/;
const SERVER_RE = /(\b5\d{2}\b|internal server error|service unavailable|bad gateway|gateway timeout|upstream error|服务端错误)/;
const ABORT_RE = /(abort|cancel|被中止|已取消)/;
/**
* Classify one extracted failure.
*
* Deterministic families (quota/billing/auth/model-route/context) produce a
* blocking user question; retryable families are reported with retryability
* but this plugin never retries them automatically.
*/
function classifyBranchError(input) {
	const extracted = input.extracted;
	const text = haystack(extracted);
	let category = "unknown";
	if (QUOTA_RE.test(text)) category = "quota";
	else if (AUTH_RE.test(text)) category = "auth";
	else if (MODEL_ROUTE_RE.test(text)) category = "model-route";
	else if (CONTEXT_RE.test(text)) category = "context";
	else if (RATE_RE.test(text)) category = "rate-limit";
	else if (TIMEOUT_RE.test(text)) category = "timeout";
	else if (NETWORK_RE.test(text)) category = "network";
	else if (SERVER_RE.test(text)) category = "server";
	else if (ABORT_RE.test(text)) category = "aborted";
	else if (extracted.kind === "max-tokens") category = "max-tokens";
	const deterministic = category === "quota" || category === "auth" || category === "model-route" || category === "context";
	const retryable = category === "rate-limit" || category === "timeout" || category === "network" || category === "server";
	return {
		stage: input.stage,
		category,
		...extracted.code ? { code: extracted.code } : {},
		message: extracted.message,
		...extracted.raw ? { raw: extracted.raw } : {},
		...extracted.httpStatus !== void 0 ? { httpStatus: extracted.httpStatus } : {},
		...input.route?.provider ? { provider: input.route.provider } : {},
		...input.route?.model ? { model: input.route.model } : {},
		...input.route?.reasoningEffort ? { reasoningEffort: input.route.reasoningEffort } : {},
		retryable,
		deterministic,
		action: deterministic ? "ask-user" : "report",
		...extracted.turn !== void 0 ? { turn: extracted.turn } : {}
	};
}
/** The route used by the failed turn: last request/header, else model/selection. */
function routeFromEvents(events) {
	let route;
	for (const event of events) if (event.type === "model/selection") {
		const data = event.data;
		if (data?.provider && data.model) route = {
			provider: data.provider,
			model: data.model,
			...data.reasoningEffort ? { reasoningEffort: data.reasoningEffort } : {}
		};
	} else if (event.type === "request/header") {
		const config = (event.data?.header)?.config;
		if (config?.provider && config.model) route = {
			provider: config.provider,
			model: config.model,
			...config.reasoningEffort ? { reasoningEffort: config.reasoningEffort } : {}
		};
	}
	return route;
}
/** Provider/model/effort display ("unknown" is explicit, never invented). */
function routeText(info) {
	if (info.provider && info.model) return info.provider + "/" + info.model + (info.reasoningEffort ? "（思考强度 " + info.reasoningEffort + "）" : "");
	return "（日志未记录模型路由）";
}
/** The honest failure block embedded in the hub relay. */
function describeBranchError(info) {
	const lines = [];
	lines.push("真实错误（阶段：" + stageLabel(info.stage) + (info.turn !== void 0 ? "，第 " + info.turn + " 轮" : "") + "）");
	lines.push("- 模型：" + routeText(info));
	lines.push("- 错误类型：" + categoryLabel(info.category) + (info.code ? "（code " + info.code + "）" : "") + (info.httpStatus ? " · HTTP " + info.httpStatus : ""));
	lines.push("- 错误消息：" + clipText(info.message, 1200));
	lines.push("- 可重试：" + (info.retryable ? "是（瞬时错误；本插件仍不会自动重试）" : info.deterministic ? "否（确定性错误，原样重试不会恢复）" : "否/未知（不做自动重试）"));
	lines.push("- 已执行动作：" + (info.deterministic ? "未自动重试、未自动换模型、未继续派发后续成员；已生成阻塞问题，等待中枢汇总后询问用户。" : "未自动重试；已把错误回执送到中枢。"));
	lines.push("- 后续入口：" + (info.deterministic ? "用户裁决后用 memory_resume 带 dispatchId + provider/model（可选 reasoningEffort）继续原分支；确定性错误不接受 retrySameModel。" : "如需重试，用 memory_resume 带 dispatchId + allowFailed=true + retrySameModel=true（或改模型）。"));
	return lines.join("\n");
}
/** Durable dispatch fields for the error (all optional in the schema). */
function branchErrorPatch(info, now = Date.now()) {
	return {
		errorStage: String(info.stage),
		errorCategory: info.category,
		...info.code ? { errorCode: info.code } : {},
		errorMessage: clipText(info.message, 2e3),
		errorRetryable: info.retryable,
		...info.provider ? { errorProvider: info.provider } : {},
		...info.model ? { errorModel: info.model } : {},
		errorAt: now
	};
}
/** One-line failure summary for relayText's "结果：分支未成功完成（…）". */
function failureSummary(info) {
	const route = info.provider && info.model ? " · " + info.provider + "/" + info.model : "";
	return categoryLabel(info.category) + (info.code ? " · " + info.code : "") + route + " · 阶段 " + stageLabel(info.stage);
}
/**
* Build the blocking decision for one deterministic model failure.
*
* Options are intentionally limited to what the mechanism can actually do:
* change the model (then continue the SAME branch through memory_resume), retry
* the same model only when the error is retryable, or stop. A deterministic
* quota/auth/model-route error does not offer "retry same model".
*/
function branchErrorQuestion(input) {
	const { info } = input;
	const route = routeText(info);
	const options = [];
	if (info.deterministic) options.push(input.canContinue ? "修改模型后继续（memory_resume 带 provider/model/reasoningEffort）" : "修改模型后重新派发（memory_dispatch）");
	else {
		if (input.canContinue) options.push("原模型重试（仅可重试错误；memory_resume allowFailed=true）");
		options.push(input.canContinue ? "修改模型后继续（memory_resume）" : "修改模型后重新派发（memory_dispatch）");
	}
	options.push("停止（保留现场，不重试）");
	const lines = [
		"分支 " + (input.branchSessionId || "（未创建）") + " 在「" + stageLabel(info.stage) + "」失败，属于" + categoryLabel(info.category) + "。",
		"模型：" + route,
		"错误码：" + (info.code || "—") + (info.httpStatus ? " · HTTP " + info.httpStatus : ""),
		"错误消息：" + clipText(info.message, 900),
		"可重试：" + (info.retryable ? "是（但仍不会自动重试）" : "否（确定性错误）"),
		"影响：" + (info.deterministic ? "不会自动重试/换模型/继续派发后续成员，等待用户裁决。" : "不会自动重试。"),
		"分支任务：" + clipText(input.task, 200)
	];
	return {
		title: clipText("模型错误需裁决：" + categoryLabel(info.category) + "（" + input.dispatchId + "）", 80),
		question: lines.join("\n"),
		options,
		progress: clipText(input.partial || "（分支没有可保留的完成内容）", 1200),
		defaultPlan: input.canContinue ? "保持失败现场不重试；若改用其他模型，用 memory_resume 带 dispatchId + provider/model/reasoningEffort 继续原分支（会携带原任务、已完成部分与错误上下文），避免重复已完成副作用。" : "保持失败现场不重试；若改用其他模型，用 memory_dispatch 重新派发（分支从未创建，无法续跑）。",
		severity: "high",
		blocking: true
	};
}
// src/group.ts
var group_exports = /* @__PURE__ */ __exportAll({ groupMembers: () => groupMembers });
/** Members of one group, in creation order. */
function groupMembers(store, groupId) {
	const out = [];
	for (const [dispatchId, record] of store.dispatches.entries()) if (record.groupId === groupId) out.push([dispatchId, record]);
	out.sort((a, b) => a[1].createdAt - b[1].createdAt);
	return out;
}
/**
* Dispatch states that end a member's life. `interrupted` (timeout / stop /
* plugin reload) is terminal exactly like `failed`: excluding it kept
* `groupComplete` false forever, so one silent member withheld the WHOLE group's
* single relay. It is still annotated as an interruption, never as success.
*/
const TERMINAL_MEMBER_STATUSES = /* @__PURE__ */ new Set([
	"delivered",
	"failed",
	"interrupted"
]);
/** True when every member reached a terminal state. */
function groupComplete(store, groupId) {
	const members = groupMembers(store, groupId);
	if (members.length === 0) return false;
	return members.every(([, record]) => TERMINAL_MEMBER_STATUSES.has(record.status));
}
/** The hub-facing group relay text: one line per member, failures/interrupts annotated. */
function groupRelayText(store, groupId, episodes) {
	const members = groupMembers(store, groupId);
	const lines = [`[supermemory-group-relay ${groupId}]`, `共 ${members.length} 个分支任务：`];
	let ok = 0;
	let failed = 0;
	let interrupted = 0;
	members.forEach(([, record], index) => {
		const label = clipMarked(record.task, 40);
		if (record.status === "delivered") {
			ok++;
			const summary = episodes.get(record.branchSessionId) ?? "（已完成）";
			lines.push(`${index + 1}. ✅ ${label}\n   ${summary}`);
		} else if (record.status === "interrupted") {
			interrupted++;
			lines.push(`${index + 1}. ⏹ ${label}\n   中断终态：${record.turnEndReason ?? "unknown"}（未伪装成答案）`);
		} else {
			failed++;
			const error = record.errorCategory ? "\n   真实错误：" + categoryLabel(record.errorCategory) + (record.errorCode ? " · " + record.errorCode : "") + (record.errorStage ? " · 阶段 " + stageLabel(record.errorStage) : "") + (record.errorMessage ? "\n   " + record.errorMessage : "") : "";
			lines.push(`${index + 1}. ❌ ${label}\n   失败终态：${record.turnEndReason ?? "unknown"}（未伪装成答案）${error}`);
		}
	});
	lines.push(`汇总：${ok} 成功 / ${failed} 失败 / ${interrupted} 中断。`);
	const questions = renderQuestionsBlock(openQuestionsOfGroup(store, groupId), "并行组各分支上交的问题（中枢汇总后统一向用户提问）：");
	if (questions) lines.push("", questions);
	return lines.join("\n");
}
/** Collect the episode results (full answers) of a group's delivered members. */
function groupEpisodeSummaries(store, groupId) {
	const out = /* @__PURE__ */ new Map();
	const members = groupMembers(store, groupId);
	const branchIds = new Set(members.map(([, r]) => r.branchSessionId));
	for (const [, episode] of store.episodes.entries()) {
		const text = episodeResult(episode);
		if (episode.branchSessionId && branchIds.has(episode.branchSessionId) && text) out.set(episode.branchSessionId, clipRelayResult(text, episode.branchSessionId));
	}
	return out;
}
/** Whether a group relay was already enqueued (idempotency guard). */
function groupRelayExists(store, groupId) {
	for (const [, item] of store.outbox.entries()) if (item.groupId === groupId) return true;
	return false;
}
/** Stable group id for a dispatch round. */
function newGroupId() {
	return newId("grp");
}
export { openQuestionsOfDispatch as C, renderQuestionList as D, raiseQuestionForDispatch as E, renderQuestionsBlock as O, openModelQuestionIdsOfDispatch as S, raiseQuestion as T, routeFromEvents as _, groupRelayText as a, episodeResult as b, branchErrorPatch as c, classifyBranchError as d, describeBranchError as f, isDeterministicCategory as g, groupStopBlock as h, groupRelayExists as i, resolveQuestions as k, branchErrorQuestion as l, failureSummary as m, groupEpisodeSummaries as n, group_exports as o, extractBranchError as p, groupMembers as r, newGroupId as s, groupComplete as t, categoryLabel as u, stageLabel as v, questionsForHub as w, openModelBlockingQuestion as x, clipRelayResult as y };
