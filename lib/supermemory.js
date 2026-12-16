import { C as touchTopicSet, E as updateTopicSetSummary, S as topicSetIdsOf, _ as restoreRoutingActivation, a as dropNote, c as clearRoutingActivation, d as getTopicSet, f as listTopicSets, i as clipWithNote, l as createTopicSet, n as clipAtBoundary, r as clipMarked, t as charCount, u as getRouting, v as sameWorkspaceKey, w as updateMember, x as stickySuspension, y as setRouting } from "./clip-geG78TXY.js";
import { $ as resolveTopicName, B as agentWorkspaceKey, D as capabilityToolName, F as TOPIC_ACTIVE_CARD_NOTE, G as fillTopicShapeOnCreate, H as recordHubSession, I as attachRoute, J as autoTopicCandidateItems, K as noteTopicSetActivated, L as renderCard, M as scopeContains, N as PLUGIN_REPO_ROOT, O as isExecutable, P as CAPABILITY_ROUTING_RULES, Q as rerenderTopicCard, R as createTopicTurnResolver, T as capabilityRows, U as resolveRole, V as backfillHubRecords, W as injectionSource, Y as normalizeTopicKey, Z as rankTopicSetsForRecall, et as allocateSharedBudget, g as sortCapabilityIndexRows, h as renderCapabilityIndex, it as shadowCompare, m as capabilityIndexRelevance, nt as planRecall, rt as renderDiagnosticLine, tt as createRerankCache, v as callerCwdOf, w as capabilityAppliesToWorkspace, z as resolveTopicTurnOnce } from "./capability-aPnHSeq2.js";
import { $ as stripLeadingDescription, C as listHubBranches, J as clipEllipsis, O as renderHubBranchesCard, Q as sessionTitleFor, X as describeSessionTitle, Y as currentSessionTitle, Z as firstLine, a as memoryHistoryOf, c as updateMemoryVersioned, d as LEGACY_HUB_TITLE_PREFIX, f as hubSessionTitle, h as isPluginBranchId, i as memoryContentUnchanged, j as sessionTitleOf, m as isNeutralHubTitle, n as currentVersionOf, o as memoryVersionsSupported, q as cleanTitleText, r as findMemoryByKey, s as migrateMemoryVersions, t as createMemoryVersioned, u as HUB_TITLE_PREFIX, w as listTopicSetBranches, y as isHubSession } from "./memory-versions-Cq1NVqKu.js";
import { D as recallMemories, F as mergeTags, G as tagKey, H as collapseWhitespace, I as normalizeTags, L as renderRecordLine, N as assessConclusion, O as renderRecallCard, P as deriveTitle, R as tagsOfBody, S as isGenericTerm, U as isNoiseTag, W as isQualityAutoTag, a as findMemoryConflict, b as hashText, d as askLlmJson, f as applyModelSelection, i as collectionWritePolicy, j as injectionTitle, k as tokenize, l as resolveCollectionForEntry, m as enumerateModels, n as collectionRows, p as askDefaultModel, r as collectionTierNote, s as migrateFlatMemories, t as bestCollectionFor, u as touchCollection, v as estimateTokens, x as isFlowToken, y as extractToolEvidence, z as extractFacts } from "./memory-collections-CnF2oEgJ.js";
import { A as attachBranchToWorkspace, B as relaySource, C as flushObserve, D as settleInterruptedDispatches, E as reportBranchFailure, F as noModelMessage, G as verifyTopicSetTitle, H as ensureMemberTitle, I as readAgentSelection, L as resolveModelForSession, M as agentCwdOf, N as describeSelection, O as settleOpenDispatches, P as ensureAgentModel, R as sourceLabel, S as attachObserve, T as relayCardFields, U as findVerifyTopicSet, V as applySessionTitle, W as topicSetPairScore, _ as compositionSetup, a as isHubAllowedTool, b as parseMemberModel, c as splitMemoryEntries, d as migrateSessionTitles, f as listInterruptedDispatches, g as branchHandles, h as resumeDispatch, i as isCapabilityExecutionTool, j as unarchiveAllKnownLegacyBranches, k as RESUME_NEXT_ACTION, l as attachSessionTitleObserver, m as renderInterruptedList, o as mergeLockedHubPolicies, p as notifyInterruptedDispatches, s as readHubPolicy, t as attachPanel, u as reconcileTitles, v as detachIdleBranches, w as isDispatchInput, x as runDispatch, y as hubComposition, z as dispatchSource } from "./panel-B3CdEnwO.js";
import { i as loadHostModule, n as openStoreWithRetry, r as workspaceKeyOf, t as newId } from "./store-Bvz7NA8J.js";
import { i as rememberRequirements, r as extractRequirements } from "./export-DGZrbPry.js";
import { C as openQuestionsOfDispatch, D as renderQuestionList, O as renderQuestionsBlock, T as raiseQuestion, k as resolveQuestions, w as questionsForHub } from "./group-B__lsKOZ.js";
import { t as attachWebui } from "./webui-QTkJJfPk.js";
import Schema from "@deepseek-ai/schemastery";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
/** 外区话题集在报告里的占位标题（永不展示外区内容）。 */
const DOCTOR_FOREIGN_TITLE_PLACEHOLDER = "[其他工作区 · 标题不展示]";
/** 空标题占位。 */
const DOCTOR_EMPTY_TITLE_PLACEHOLDER = "[空标题]";
function cmpStr(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function codepointLength(text) {
	return Array.from(text).length;
}
/** 稳定 JSON：对象键排序、丢弃 undefined（digest 与幂等的基础）。 */
function stableValue(value) {
	if (Array.isArray(value)) return value.map(stableValue);
	if (value && typeof value === "object") {
		const record = value;
		const out = {};
		for (const key of Object.keys(record).sort()) {
			if (record[key] === void 0) continue;
			out[key] = stableValue(record[key]);
		}
		return out;
	}
	return value;
}
function stableJson(value) {
	return JSON.stringify(stableValue(value));
}
/** 可安全展示的标题：剥 Markdown/括号、压空白、按码点裁剪。 */
function safeTitle(text) {
	const line = collapseWhitespace(firstLine(cleanTitleText(String(text ?? ""))));
	return line ? clipEllipsis(line, 48) : "";
}
/** 可安全展示的标签：去掉控制字符、压空白、裁剪。 */
function safeLabel(text, max = 24) {
	const value = collapseWhitespace(String(text ?? "").replace(/[\u0000-\u001f\u007f]/g, " "));
	return value ? clipEllipsis(value, max) : "";
}
/**
* 摘要分段：只按维护路径实际使用的「空格 + 斜杠 + 空格」分隔（要求两侧空白），
* 避免切坏 src/title.ts 这类正常正文。
*/
function summarySegments(summary) {
	const text = String(summary ?? "");
	const pattern = /\s+\/\s+|\s+／\s+/g;
	const out = [];
	let cursor = 0;
	let match;
	while ((match = pattern.exec(text)) !== null) {
		out.push({
			start: cursor,
			end: match.index,
			text: text.slice(cursor, match.index)
		});
		cursor = match.index + match[0].length;
		if (match[0].length === 0) pattern.lastIndex += 1;
	}
	out.push({
		start: cursor,
		end: text.length,
		text: text.slice(cursor)
	});
	return out;
}
const ROUND_PREFIX_RE = /^(?:(?:R|r)\d{1,3}(?:-[A-Za-z]{1,3})?|第\s*\d+\s*轮|Round\s*\d+)/i;
/**
* 标题前缀类别（只输出类别，不回显前缀文本）。
*
* 判定本身完全交给 title.ts 的 stripLeadingDescription（它只有「轮次令牌」和
* 「标签」两种形态，且标签表会随 P0 演进）；这里只把已确认的前缀分成两类，
* 不再复制一份标签清单，避免两套规则漂移。
*/
function titlePrefixKind(title) {
	return ROUND_PREFIX_RE.test(String(title ?? "").trim()) ? "round-token" : "label";
}
/** 摘要模板/故障令牌。kind 是固定代码，永不含原文。 */
const SUMMARY_TEMPLATE_PATTERNS = [
	{
		kind: "placeholder-braces",
		re: /\{\{[^}\n]{0,60}\}\}/
	},
	{
		kind: "placeholder-dollar",
		re: /\$\{[^}\n]{0,60}\}/
	},
	{
		kind: "placeholder-word",
		re: /(?:^|[^A-Za-z])(?:TODO|TBD|FIXME|placeholder|PLACEHOLDER|lorem ipsum)(?:[^A-Za-z]|$)/i
	},
	{
		kind: "placeholder-cn",
		re: /待补充|待填写|占位|示例文本|此处填写/
	},
	{
		kind: "placeholder-x",
		re: /(?:^|[^A-Za-z])[Xx]{3,}(?:[^A-Za-z]|$)/
	},
	{
		kind: "glitch-token",
		re: /(?:^|[^A-Za-z])(?:undefined|NaN|\[object Object\])(?:[^A-Za-z]|$)/
	},
	{
		kind: "dispatch-envelope",
		re: /\[\s*supermemory-|本任务是并行组|本轮能力边界|提问约定（必须遵守）|(?:分支会话|中枢会话)[:：]\s*[a-z0-9-]+/i
	}
];
const QUOTED_SPEECH_RE = /(?:用户原话|用户说|原话|他说|她说|我说过|对方说)\s*[：:]/;
const FIRST_PERSON_RE = /[我俺咱]/;
const REQUEST_RE = /帮我|帮忙|请你|请您|你能|您能|能否|可不可以|麻烦(?:你|您)?|给我|我要|我想|请教|说说/;
const INTERROGATIVE_RE = /怎么|为什么|为何|如何|是否|哪些|哪个|多少|吗|呢|\?|？/;
/** 摘要模板/故障/信封/重复片段检测（只返回类别与偏移）。 */
function detectSummaryTemplate(summary) {
	const kinds = /* @__PURE__ */ new Set();
	let matches = 0;
	let firstOffset = -1;
	for (const pattern of SUMMARY_TEMPLATE_PATTERNS) {
		const flags = pattern.re.flags.includes("g") ? pattern.re.flags : pattern.re.flags + "g";
		const global = new RegExp(pattern.re.source, flags);
		let hit;
		let count = 0;
		while ((hit = global.exec(summary)) !== null) {
			count += 1;
			if (firstOffset < 0 || hit.index < firstOffset) firstOffset = hit.index;
			if (hit[0].length === 0) global.lastIndex += 1;
			if (count >= 20) break;
		}
		if (count > 0) {
			kinds.add(pattern.kind);
			matches += count;
		}
	}
	const segments = summarySegments(summary).map((segment) => collapseWhitespace(segment.text).toLowerCase()).filter((segment) => codepointLength(segment) >= 8);
	const seen = /* @__PURE__ */ new Map();
	let repeated = 0;
	for (const segment of segments) {
		const next = (seen.get(segment) ?? 0) + 1;
		seen.set(segment, next);
		if (next >= 2) {
			repeated += 1;
			if (kinds.size === 0) {
				const index = summary.toLowerCase().lastIndexOf(segment);
				if (index >= 0 && (firstOffset < 0 || index < firstOffset)) firstOffset = index;
			}
		}
	}
	if (repeated > 0) {
		kinds.add("repeated-segment");
		matches += repeated;
	}
	if (kinds.size === 0) return void 0;
	return {
		kinds: [...kinds].sort(cmpStr),
		matches,
		firstOffset: firstOffset < 0 ? 0 : firstOffset
	};
}
/**
* 「疑似原话污染」检测。维护路径把用户消息前 60 字符追加到摘要尾部，
* 因此只检查尾部分段（最多回看 3 段），要求至少两个独立信号，避免把含「我」
* 的正常结论误判。命中显式「用户说：」标记时直接判定。
*/
function detectRawUtterance(summary, minChars) {
	const quoted = QUOTED_SPEECH_RE.exec(summary);
	if (quoted) return {
		start: quoted.index,
		length: quoted[0].length,
		signals: ["quoted-speech"],
		segments: 1
	};
	const segments = summarySegments(summary);
	if (segments.length < 2) return void 0;
	const from = Math.max(1, segments.length - 3);
	for (let index = segments.length - 1; index >= from; index -= 1) {
		const segment = segments[index];
		const text = collapseWhitespace(segment.text);
		if (codepointLength(text) < minChars) continue;
		const signals = [];
		if (FIRST_PERSON_RE.test(text)) signals.push("first-person");
		if (REQUEST_RE.test(text)) signals.push("request");
		if (INTERROGATIVE_RE.test(text)) signals.push("interrogative");
		if (signals.length >= 2) return {
			start: segment.start,
			length: segment.text.length,
			signals,
			segments: segments.length
		};
	}
}
function makeAction(kind, label) {
	return {
		kind,
		label,
		manual: true,
		dryRunOnly: true
	};
}
const ACTION_RENAME = () => makeAction("manual-rename", "人工改名（预览后再写入；改名会改变检索索引）");
const ACTION_MERGE = () => makeAction("manual-merge", "人工评估合并（先跑 /memory merge 预览，确认后执行；合并只归档不删除）");
const ACTION_ARCHIVE = () => makeAction("manual-archive", "人工复核后归档（归档不参与匹配，不删除历史）");
const ACTION_KEYWORD_EDIT = () => makeAction("manual-keyword-edit", "人工编辑标签（去掉泛化/重复标签）");
const ACTION_SUMMARY_EDIT = () => makeAction("manual-summary-edit", "人工重写摘要（去掉模板/原话/超长内容）");
const ACTION_ROUTING_CLEANUP = () => makeAction("manual-routing-cleanup", "人工清理该会话 routing（显式取消激活后不会自动继承）");
const ACTION_REVIEW = () => makeAction("manual-review", "人工复核并决定保留/合并/归档");
/** 稳定诊断 id：32 位短 hash，只用于同一快照的去重/对照，不是安全标识。 */
function findingId(parts) {
	return "tdf-" + hashText(parts.map((part) => String(part ?? "")).join("|"), 10);
}
function normalizeTopicSetRow(topicSetId, row) {
	const keywords = Array.isArray(row?.keywords) ? row.keywords.filter((tag) => typeof tag === "string") : [];
	const members = Array.isArray(row?.members) ? row.members : [];
	return {
		topicSetId,
		title: typeof row?.title === "string" ? row.title : "",
		summary: typeof row?.summary === "string" ? row.summary : "",
		keywords,
		status: row?.status === "archived" ? "archived" : "active",
		memberCount: members.length,
		createdAt: typeof row?.createdAt === "number" ? row.createdAt : 0,
		updatedAt: typeof row?.updatedAt === "number" ? row.updatedAt : 0,
		lastActiveAt: typeof row?.lastActiveAt === "number" ? row.lastActiveAt : 0
	};
}
/**
* 从只读 store 视图采集一份体检快照。
*
* 只调用 entries()；不 put/update/delete，不打开 domain，不触发迁移。
* 其它工作区的话题集只保留 id；其它工作区的 routing 行直接排除并计数；
* 会话归属只保留本工作区的映射（不把外区 cwd/路径写进快照）。
*/
function collectTopicSetDoctorSnapshot(store, options) {
	const workspaceKey = String(options.workspaceKey ?? "");
	const marks = /* @__PURE__ */ new Map();
	for (const table of [store.hubs, store.sessionTitles]) {
		if (!table) continue;
		for (const [key, row] of table.entries()) {
			const sessionId = typeof row?.sessionId === "string" && row.sessionId ? row.sessionId : key;
			const markWorkspace = typeof row?.workspaceKey === "string" ? row.workspaceKey : "";
			if (!sessionId || !markWorkspace) continue;
			if (!marks.has(sessionId)) marks.set(sessionId, markWorkspace);
		}
	}
	for (const [sessionId, markWorkspace] of Object.entries(options.sessionWorkspaceKeys ?? {})) if (typeof sessionId === "string" && sessionId && typeof markWorkspace === "string" && markWorkspace) marks.set(sessionId, markWorkspace);
	const topicSets = [];
	const foreignTopicSetIds = [];
	for (const [topicSetId, row] of store.topicsets.entries()) if (row?.workspaceKey === workspaceKey) topicSets.push(normalizeTopicSetRow(topicSetId, row));
	else foreignTopicSetIds.push(topicSetId);
	topicSets.sort((a, b) => cmpStr(a.topicSetId, b.topicSetId));
	foreignTopicSetIds.sort(cmpStr);
	const routing = [];
	let excludedForeignRoutingRows = 0;
	for (const [sessionId, row] of store.routing.entries()) {
		const sessionWorkspace = marks.get(sessionId);
		if (sessionWorkspace !== void 0 && sessionWorkspace !== workspaceKey) {
			excludedForeignRoutingRows += 1;
			continue;
		}
		const target = typeof row?.activeTopicSetId === "string" && row.activeTopicSetId ? row.activeTopicSetId : void 0;
		routing.push({
			sessionId,
			...target ? { activeTopicSetId: target } : {},
			...typeof row?.driftCount === "number" ? { driftCount: row.driftCount } : {},
			...typeof row?.updatedAt === "number" ? { updatedAt: row.updatedAt } : {},
			sessionScope: sessionWorkspace === workspaceKey ? "workspace" : "unknown"
		});
	}
	routing.sort((a, b) => cmpStr(a.sessionId, b.sessionId));
	const sessionWorkspaceKeys = {};
	for (const [sessionId, markWorkspace] of marks.entries()) if (markWorkspace === workspaceKey) sessionWorkspaceKeys[sessionId] = markWorkspace;
	return {
		workspaceKey,
		topicSets,
		routing,
		sessionWorkspaceKeys,
		foreignTopicSetIds,
		excludedForeignRoutingRows,
		capturedAt: typeof options.capturedAt === "number" ? options.capturedAt : 0
	};
}
/** 归一化标题键：与标题清洗共用规则（stripLeadingDescription 之后再折叠空白）。 */
function titleKeyOf(title) {
	return collapseWhitespace(stripLeadingDescription(cleanTitleText(String(title ?? "")))).toLowerCase();
}
function keywordKeysOf(row) {
	const keys = /* @__PURE__ */ new Set();
	for (const tag of row.keywords) {
		const key = tagKey(tag);
		if (key) keys.add(key);
	}
	return keys;
}
function duplicatePairReasons(a, b) {
	const reasons = [];
	const aKey = titleKeyOf(a.title);
	const bKey = titleKeyOf(b.title);
	if (aKey && bKey) {
		if (aKey === bKey) reasons.push("title-equal");
		else {
			const shorter = codepointLength(aKey) <= codepointLength(bKey) ? aKey : bKey;
			const longer = shorter === aKey ? bKey : aKey;
			if (codepointLength(shorter) >= 8 && longer.startsWith(shorter)) reasons.push("title-prefix");
		}
	}
	const aTags = keywordKeysOf(a);
	const bTags = keywordKeysOf(b);
	let shared = 0;
	for (const tag of aTags) if (bTags.has(tag)) shared += 1;
	const union = aTags.size + bTags.size - shared;
	if (shared >= 3 && union > 0 && shared / union >= .6) reasons.push("keywords-overlap");
	return reasons;
}
function buildDuplicateClusters(rows) {
	const active = [...rows].sort((a, b) => cmpStr(a.topicSetId, b.topicSetId));
	const parent = /* @__PURE__ */ new Map();
	const find = (id) => {
		let cursor = id;
		while (parent.get(cursor) !== void 0 && parent.get(cursor) !== cursor) {
			const next = parent.get(cursor);
			parent.set(cursor, parent.get(next) ?? next);
			cursor = next;
		}
		return cursor;
	};
	const union = (left, right) => {
		const a = find(left);
		const b = find(right);
		if (a === b) return;
		if (cmpStr(a, b) <= 0) parent.set(b, a);
		else parent.set(a, b);
	};
	for (const row of active) parent.set(row.topicSetId, row.topicSetId);
	const pairReasons = [];
	for (let i = 0; i < active.length; i += 1) for (let j = i + 1; j < active.length; j += 1) {
		const reasons = duplicatePairReasons(active[i], active[j]);
		if (reasons.length === 0) continue;
		pairReasons.push({
			left: active[i].topicSetId,
			right: active[j].topicSetId,
			reasons
		});
		union(active[i].topicSetId, active[j].topicSetId);
	}
	const byRoot = /* @__PURE__ */ new Map();
	for (const row of active) {
		const root = find(row.topicSetId);
		const bucket = byRoot.get(root);
		if (bucket) bucket.push(row);
		else byRoot.set(root, [row]);
	}
	const clusters = [];
	for (const members of byRoot.values()) {
		if (members.length < 2) continue;
		const ids = members.map((member) => member.topicSetId).sort(cmpStr);
		const reasons = /* @__PURE__ */ new Set();
		for (const pair of pairReasons) if (ids.includes(pair.left) && ids.includes(pair.right)) for (const reason of pair.reasons) reasons.add(reason);
		clusters.push({
			clusterId: "tsd-cluster-" + hashText(ids.join("|"), 10),
			topicSetIds: ids,
			titles: ids.map((id) => safeTitle(members.find((member) => member.topicSetId === id)?.title ?? "")),
			memberCounts: ids.map((id) => members.find((member) => member.topicSetId === id)?.memberCount ?? 0),
			reasons: [...reasons].sort(cmpStr)
		});
	}
	clusters.sort((a, b) => cmpStr(a.clusterId, b.clusterId));
	return clusters;
}
const SEVERITY_RANK = {
	high: 3,
	medium: 2,
	low: 1,
	info: 0
};
function compareFindings(a, b) {
	return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || cmpStr(a.rule, b.rule) || cmpStr(String(a.topicSetId ?? ""), String(b.topicSetId ?? "")) || cmpStr(String(a.sessionId ?? ""), String(b.sessionId ?? "")) || cmpStr(a.location.field, b.location.field) || (a.location.index ?? -1) - (b.location.index ?? -1) || (a.location.charOffset ?? -1) - (b.location.charOffset ?? -1) || cmpStr(a.id, b.id);
}
const STATIC_LIMITATIONS = [
	"只读：不写库、不合并、不改名、不归档、不清 routing，也不触发惰性迁移；apply 不属于本模块。",
	"建议动作只是人工操作方向，不是可执行承诺；每一步都需要人工确认，默认 dry-run。",
	"摘要问题只报告位置/长度/信号类别；不输出摘要正文、用户原话或敏感内容。",
	"快照只含成员数量、不含成员标题/摘要；空集判定只保证「成员数为 0」，不代表没有 episode/requirement/dispatch 引用（归档前请用 /memory merge 预览确认）。",
	"外区话题集只以 id 出现（用于区分跨区引用与目标缺失），本模块不读取、不输出外区标题/摘要/标签。",
	"快照需携带完整的 foreignTopicSetIds（外区 id）：缺失时跨区引用会降级为「目标缺失」，两种判定都不读取外区内容。",
	"会话归属来自 hub_sessions/session_titles 的显式标记或调用方提供的映射；没有标记的会话按「归属未知」处理，不按 cwd 猜测。",
	"严重度表示人工处理优先级，不是自动执行条件。"
];
/**
* 纯分析：把一个显式快照变成结构化报告。不接触 store、不读写文件、不取当前
* 时间（除非调用方传 options.now），因此同一快照重复运行结果逐字节一致。
*/
function runTopicSetDoctor(snapshot, options = {}) {
	const workspaceKey = String(snapshot?.workspaceKey ?? "");
	const titleMaxChars = Math.max(8, Math.floor(options.titleMaxChars ?? 60));
	const summaryMaxChars = Math.max(40, Math.floor(options.summaryMaxChars ?? 800));
	const rawMinChars = Math.max(4, Math.floor(options.rawUtteranceMinChars ?? 12));
	const includeArchivedQuality = options.includeArchivedQuality === true;
	const includeDuplicateClusters = options.includeDuplicateClusters !== false;
	const generatedAt = typeof options.now === "number" ? options.now : typeof snapshot?.capturedAt === "number" ? snapshot.capturedAt : 0;
	const rows = Array.isArray(snapshot?.topicSets) ? [...snapshot.topicSets] : [];
	rows.sort((a, b) => cmpStr(String(a?.topicSetId ?? ""), String(b?.topicSetId ?? "")));
	const routingRows = Array.isArray(snapshot?.routing) ? [...snapshot.routing] : [];
	routingRows.sort((a, b) => cmpStr(String(a?.sessionId ?? ""), String(b?.sessionId ?? "")));
	const foreignIds = new Set(Array.isArray(snapshot?.foreignTopicSetIds) ? snapshot.foreignTopicSetIds.filter((id) => typeof id === "string") : []);
	const byId = /* @__PURE__ */ new Map();
	for (const row of rows) {
		const id = String(row?.topicSetId ?? "");
		if (!id || byId.has(id)) continue;
		byId.set(id, row);
	}
	const findings = [];
	const push = (finding) => {
		findings.push(finding);
	};
	let activeSets = 0;
	let archivedSets = 0;
	for (const row of byId.values()) {
		const display = safeTitle(row.title) || "[空标题]";
		if (row.status === "archived") archivedSets += 1;
		else activeSets += 1;
		if (!(row.status === "active" || includeArchivedQuality)) continue;
		const rawTitle = String(row.title ?? "");
		const cleanTitle = safeTitle(rawTitle);
		if (!cleanTitle) push({
			id: findingId([
				workspaceKey,
				"TITLE_EMPTY",
				row.topicSetId
			]),
			rule: "TITLE_EMPTY",
			severity: "high",
			topicSetId: row.topicSetId,
			title: DOCTOR_EMPTY_TITLE_PLACEHOLDER,
			location: {
				field: "title",
				label: "标题"
			},
			evidence: {
				titleChars: 0,
				status: row.status
			},
			actions: [ACTION_RENAME(), ACTION_REVIEW()]
		});
		else if (stripLeadingDescription(rawTitle) !== rawTitle.trim()) {
			const prefixKind = titlePrefixKind(rawTitle) ?? "other";
			push({
				id: findingId([
					workspaceKey,
					"TITLE_DESCRIPTION_PREFIX",
					row.topicSetId
				]),
				rule: "TITLE_DESCRIPTION_PREFIX",
				severity: "medium",
				topicSetId: row.topicSetId,
				title: display,
				location: {
					field: "title",
					label: "标题开头"
				},
				evidence: {
					prefixKind,
					titleChars: codepointLength(rawTitle.trim())
				},
				actions: [ACTION_RENAME()]
			});
		}
		const titleChars = codepointLength(rawTitle.trim());
		if (cleanTitle && titleChars > titleMaxChars) push({
			id: findingId([
				workspaceKey,
				"TITLE_TOO_LONG",
				row.topicSetId
			]),
			rule: "TITLE_TOO_LONG",
			severity: "low",
			topicSetId: row.topicSetId,
			title: display,
			location: {
				field: "title",
				label: "标题"
			},
			evidence: {
				titleChars,
				limitChars: titleMaxChars
			},
			actions: [ACTION_RENAME()]
		});
		const seenKeys = /* @__PURE__ */ new Map();
		const keywords = Array.isArray(row.keywords) ? row.keywords : [];
		for (let index = 0; index < keywords.length; index += 1) {
			const raw = collapseWhitespace(String(keywords[index] ?? ""));
			const key = tagKey(raw);
			const location = {
				field: "keywords",
				index,
				label: "标签#" + (index + 1)
			};
			const tagLabel = safeLabel(raw) || "[空标题]";
			if (key && seenKeys.has(key)) push({
				id: findingId([
					workspaceKey,
					"KEYWORD_DUPLICATE",
					row.topicSetId,
					index
				]),
				rule: "KEYWORD_DUPLICATE",
				severity: "low",
				topicSetId: row.topicSetId,
				title: display,
				location,
				evidence: {
					tag: tagLabel,
					firstIndex: seenKeys.get(key),
					normalizedChars: codepointLength(key)
				},
				actions: [ACTION_KEYWORD_EDIT()]
			});
			else if (key) seenKeys.set(key, index);
			const reasons = [];
			if (!key) reasons.push("empty");
			else {
				if (isNoiseTag(raw)) reasons.push("flow-or-round-token");
				if (isFlowToken(raw)) reasons.push("flow-token");
				if (isGenericTerm(raw)) reasons.push("generic-term");
				if (!isQualityAutoTag(raw)) reasons.push("below-quality-bar");
			}
			if (reasons.length > 0) push({
				id: findingId([
					workspaceKey,
					"KEYWORD_GENERIC",
					row.topicSetId,
					index
				]),
				rule: "KEYWORD_GENERIC",
				severity: "low",
				topicSetId: row.topicSetId,
				title: display,
				location,
				evidence: {
					tag: tagLabel,
					reason: reasons.join(",")
				},
				actions: [ACTION_KEYWORD_EDIT()]
			});
		}
		const summary = String(row.summary ?? "");
		const summaryChars = codepointLength(summary);
		if (summary.trim() && summaryChars > summaryMaxChars) push({
			id: findingId([
				workspaceKey,
				"SUMMARY_TOO_LONG",
				row.topicSetId
			]),
			rule: "SUMMARY_TOO_LONG",
			severity: "low",
			topicSetId: row.topicSetId,
			title: display,
			location: {
				field: "summary",
				label: "摘要（全文）",
				charLength: summaryChars
			},
			evidence: {
				chars: summaryChars,
				limitChars: summaryMaxChars
			},
			actions: [ACTION_SUMMARY_EDIT()]
		});
		if (summary.trim()) {
			const template = detectSummaryTemplate(summary);
			if (template) {
				const severity = template.kinds.includes("dispatch-envelope") ? "medium" : "low";
				push({
					id: findingId([
						workspaceKey,
						"SUMMARY_TEMPLATED",
						row.topicSetId
					]),
					rule: "SUMMARY_TEMPLATED",
					severity,
					topicSetId: row.topicSetId,
					title: display,
					location: {
						field: "summary",
						label: "摘要",
						charOffset: template.firstOffset
					},
					evidence: {
						kinds: template.kinds.join(","),
						matches: template.matches
					},
					actions: [ACTION_SUMMARY_EDIT()]
				});
			}
			const raw = detectRawUtterance(summary, rawMinChars);
			if (raw) push({
				id: findingId([
					workspaceKey,
					"SUMMARY_SUSPECTED_RAW_UTTERANCE",
					row.topicSetId
				]),
				rule: "SUMMARY_SUSPECTED_RAW_UTTERANCE",
				severity: "medium",
				topicSetId: row.topicSetId,
				title: display,
				location: {
					field: "summary",
					label: "摘要末尾片段",
					charOffset: raw.start,
					charLength: raw.length
				},
				evidence: {
					signals: raw.signals.join(","),
					segmentCount: raw.segments
				},
				actions: [ACTION_SUMMARY_EDIT()]
			});
		}
		if (row.memberCount === 0) push({
			id: findingId([
				workspaceKey,
				"TOPICSET_EMPTY",
				row.topicSetId
			]),
			rule: "TOPICSET_EMPTY",
			severity: "medium",
			topicSetId: row.topicSetId,
			title: display,
			location: {
				field: "members",
				label: "成员列表"
			},
			evidence: {
				memberCount: 0,
				status: row.status,
				createdAt: row.createdAt ?? 0
			},
			actions: [ACTION_REVIEW(), ACTION_ARCHIVE()]
		});
	}
	const clusters = includeDuplicateClusters ? buildDuplicateClusters([...byId.values()]) : [];
	for (const cluster of clusters) {
		const primaryId = cluster.topicSetIds.slice().sort((a, b) => {
			const left = cluster.memberCounts[cluster.topicSetIds.indexOf(a)] ?? 0;
			return (cluster.memberCounts[cluster.topicSetIds.indexOf(b)] ?? 0) - left || cmpStr(a, b);
		})[0];
		const primary = byId.get(primaryId);
		findings.push({
			id: findingId([
				workspaceKey,
				"TOPICSET_DUPLICATE_CLUSTER",
				cluster.clusterId
			]),
			rule: "TOPICSET_DUPLICATE_CLUSTER",
			severity: "medium",
			topicSetId: primaryId,
			title: safeTitle(primary?.title ?? "") || "[空标题]",
			location: {
				field: "cluster",
				label: "重复/碎片化候选簇"
			},
			evidence: {
				clusterId: cluster.clusterId,
				sets: cluster.topicSetIds.length,
				totalMembers: cluster.memberCounts.reduce((sum, count) => sum + count, 0),
				reasons: cluster.reasons.join(",")
			},
			relatedTopicSetIds: cluster.topicSetIds.filter((id) => id !== primaryId),
			actions: [ACTION_MERGE(), ACTION_REVIEW()]
		});
	}
	const archivedRefs = /* @__PURE__ */ new Map();
	let routingUnknownSession = 0;
	let unattributedRoutingRows = 0;
	const foreignReferenced = /* @__PURE__ */ new Set();
	for (const row of routingRows) {
		const sessionId = String(row?.sessionId ?? "");
		if (!sessionId) continue;
		if (row?.sessionScope !== "workspace") routingUnknownSession += 1;
		const targetId = typeof row?.activeTopicSetId === "string" ? row.activeTopicSetId : "";
		if (!targetId) continue;
		const own = byId.get(targetId);
		if (own) {
			if (own.status !== "archived") continue;
			const list = archivedRefs.get(targetId);
			if (list) list.push(sessionId);
			else archivedRefs.set(targetId, [sessionId]);
			push({
				id: findingId([
					workspaceKey,
					"ROUTING_ARCHIVED_TARGET",
					sessionId,
					targetId
				]),
				rule: "ROUTING_ARCHIVED_TARGET",
				severity: "medium",
				topicSetId: targetId,
				sessionId,
				title: safeTitle(own.title) || "[空标题]",
				location: {
					field: "routing",
					label: "routing.activeTopicSetId"
				},
				evidence: {
					targetStatus: "archived",
					driftCount: typeof row?.driftCount === "number" ? row.driftCount : 0
				},
				actions: [ACTION_ROUTING_CLEANUP(), ACTION_REVIEW()]
			});
			continue;
		}
		if (foreignIds.has(targetId)) {
			if (row?.sessionScope !== "workspace") {
				unattributedRoutingRows += 1;
				continue;
			}
			foreignReferenced.add(targetId);
			push({
				id: findingId([
					workspaceKey,
					"ROUTING_CROSS_WORKSPACE",
					sessionId,
					targetId
				]),
				rule: "ROUTING_CROSS_WORKSPACE",
				severity: "high",
				sessionId,
				title: DOCTOR_FOREIGN_TITLE_PLACEHOLDER,
				location: {
					field: "routing",
					label: "routing.activeTopicSetId"
				},
				evidence: {
					targetTopicSetId: targetId,
					targetWorkspace: "other",
					titleShown: false
				},
				actions: [ACTION_ROUTING_CLEANUP(), ACTION_REVIEW()]
			});
			continue;
		}
		if (row?.sessionScope !== "workspace") {
			unattributedRoutingRows += 1;
			continue;
		}
		push({
			id: findingId([
				workspaceKey,
				"ROUTING_TARGET_MISSING",
				sessionId,
				targetId
			]),
			rule: "ROUTING_TARGET_MISSING",
			severity: "high",
			sessionId,
			title: "(目标话题集不存在)",
			location: {
				field: "routing",
				label: "routing.activeTopicSetId"
			},
			evidence: {
				targetTopicSetId: targetId,
				targetStatus: "missing"
			},
			actions: [ACTION_ROUTING_CLEANUP(), ACTION_REVIEW()]
		});
	}
	for (const [targetId, sessionIds] of archivedRefs.entries()) {
		const own = byId.get(targetId);
		const sorted = [...sessionIds].sort(cmpStr);
		findings.push({
			id: findingId([
				workspaceKey,
				"TOPICSET_ARCHIVED_STILL_ROUTED",
				targetId
			]),
			rule: "TOPICSET_ARCHIVED_STILL_ROUTED",
			severity: "high",
			topicSetId: targetId,
			title: safeTitle(own?.title ?? "") || "[空标题]",
			location: {
				field: "status",
				label: "状态（archived）"
			},
			evidence: {
				status: "archived",
				referencingSessions: sorted.length,
				sessionSample: sorted.slice(0, 5).join(","),
				sampleTruncated: sorted.length > 5
			},
			actions: [ACTION_ROUTING_CLEANUP(), ACTION_REVIEW()]
		});
	}
	findings.sort(compareFindings);
	const bySeverity = {
		high: 0,
		medium: 0,
		low: 0,
		info: 0
	};
	const ruleCounts = /* @__PURE__ */ new Map();
	for (const finding of findings) {
		bySeverity[finding.severity] += 1;
		ruleCounts.set(finding.rule, (ruleCounts.get(finding.rule) ?? 0) + 1);
	}
	const byRule = [...ruleCounts.entries()].sort((a, b) => cmpStr(a[0], b[0])).map(([rule, count]) => ({
		rule,
		count
	}));
	const limitations = [...STATIC_LIMITATIONS];
	if (!includeArchivedQuality) limitations.push("标题/标签/摘要/空集规则只作用于 active 集；archived 集只在被 routing 引用时报告。");
	if (routingUnknownSession > 0) limitations.push("有 " + routingUnknownSession + " 行 routing 的会话工作区未知（存储里没有 hub_sessions/session_titles 标记）：只有目标属于本工作区时才纳入报告，其余计为未归属，不做推断。");
	const excluded = typeof snapshot?.excludedForeignRoutingRows === "number" ? snapshot.excludedForeignRoutingRows : 0;
	if (excluded > 0) limitations.push("采集阶段已排除 " + excluded + " 行明确属于其它工作区的 routing；本报告不读取外区会话信息。");
	const payload = {
		reportVersion: 1,
		workspaceKey,
		generatedAt,
		policy: {
			readOnly: true,
			dryRunOnly: true,
			autoApply: false,
			storeWrites: 0,
			mergesExecuted: 0,
			renamesExecuted: 0,
			archivesExecuted: 0,
			routingCleared: 0,
			lazyMigrationsTriggered: false
		},
		scope: {
			workspaceKey,
			activeSets,
			archivedSets,
			routingRows: routingRows.length,
			routingUnknownSession,
			foreignSetsReferenced: foreignReferenced.size,
			excludedForeignRoutingRows: excluded,
			unattributedRoutingRows,
			duplicateClusters: clusters.length
		},
		bySeverity,
		byRule,
		findings,
		clusters,
		limitations
	};
	const { generatedAt: _ignoredGeneratedAt, ...digestPayload } = payload;
	const digest = "d7-" + hashText(stableJson(digestPayload), 8);
	return {
		...payload,
		digest
	};
}
/** 采集 + 分析的一步式入口（仍然只读）。 */
function diagnoseTopicSets(store, options = { workspaceKey: "" }) {
	const snapshot = collectTopicSetDoctorSnapshot(store, {
		workspaceKey: options.workspaceKey,
		...typeof options.capturedAt === "number" ? { capturedAt: options.capturedAt } : {},
		...options.sessionWorkspaceKeys ? { sessionWorkspaceKeys: options.sessionWorkspaceKeys } : {}
	});
	const analysisOptions = {};
	if (typeof options.now === "number") analysisOptions.now = options.now;
	if (typeof options.titleMaxChars === "number") analysisOptions.titleMaxChars = options.titleMaxChars;
	if (typeof options.summaryMaxChars === "number") analysisOptions.summaryMaxChars = options.summaryMaxChars;
	if (typeof options.rawUtteranceMinChars === "number") analysisOptions.rawUtteranceMinChars = options.rawUtteranceMinChars;
	if (typeof options.includeArchivedQuality === "boolean") analysisOptions.includeArchivedQuality = options.includeArchivedQuality;
	if (typeof options.includeDuplicateClusters === "boolean") analysisOptions.includeDuplicateClusters = options.includeDuplicateClusters;
	return runTopicSetDoctor(snapshot, analysisOptions);
}
/** 一行发现的目标展示（话题集/session）。 */
function findingTarget(finding) {
	const parts = [];
	if (finding.topicSetId) parts.push("话题集 " + finding.topicSetId + " 《" + finding.title + "》");
	else if (finding.title) parts.push(finding.title);
	if (finding.sessionId) parts.push("会话 " + finding.sessionId);
	if (finding.relatedTopicSetIds && finding.relatedTopicSetIds.length > 0) parts.push("关联 " + finding.relatedTopicSetIds.join(","));
	return parts.join(" · ");
}
/** 一行发现 → 多行文本（CLI）。 */
function renderFinding(finding) {
	const lines = [];
	lines.push("  [" + finding.severity + "] " + finding.rule);
	lines.push("    对象: " + findingTarget(finding));
	lines.push("    位置: " + finding.location.label);
	lines.push("    建议: " + finding.actions.map((action) => action.label).join(" / "));
	return lines.join("\n");
}
/** 报告 → 可直接打印的多行文本（不包含任何摘要正文/外区内容）。 */
function renderTopicSetDoctorText(report) {
	const lines = [];
	lines.push("话题集体检 · 只读 dry-run（不写库/不合并/不改名/不归档/不清 routing/不触发迁移）");
	lines.push("工作区: " + report.workspaceKey);
	lines.push("范围: 话题集 " + (report.scope.activeSets + report.scope.archivedSets) + "（active " + report.scope.activeSets + " / archived " + report.scope.archivedSets + "） · routing " + report.scope.routingRows + " 行" + (report.scope.routingUnknownSession > 0 ? "（会话归属未知 " + report.scope.routingUnknownSession + "）" : ""));
	lines.push("结果: " + report.findings.length + " 项 · high " + report.bySeverity.high + " / medium " + report.bySeverity.medium + " / low " + report.bySeverity.low + (report.bySeverity.info > 0 ? " / info " + report.bySeverity.info : ""));
	if (report.byRule.length > 0) lines.push("按规则: " + report.byRule.map((entry) => entry.rule + " " + entry.count).join(" · "));
	if (report.clusters.length > 0) lines.push("重复候选簇: " + report.clusters.length + " 簇（" + report.scope.duplicateClusters + " 个发现；合并前请先预览）");
	lines.push("报告指纹: " + report.digest);
	if (report.findings.length > 0) {
		lines.push("发现:");
		for (const finding of report.findings) lines.push(renderFinding(finding));
	} else lines.push("发现: 无（在当前规则与阈值下）");
	lines.push("说明与限制:");
	for (const limitation of report.limitations) lines.push("  - " + limitation);
	return lines.join("\n");
}
// src/topicset-actions.ts
/**
* 规范化名字 → 唯一话题集（D5）。
*
* 匹配规则**不在本文件实现**：与显式 @ 共用 `topicset-plan.resolveTopicName`
* 这一套两级语义（完整标题逐字相等 → 受边界约束的首词/短 ID）。`/memory
* switch`、memory_topicsets 的 activate 与 route 的 @ 因此不可能各说各话。
* 归档集只用于给出「已归档，不能激活」的明确拒绝，绝不参与唯一命中。
*/
function resolveTopicSetByName(store, workspaceKey, name) {
	const active = [];
	const archived = [];
	for (const [id, record] of store.topicsets.entries()) {
		if (!sameWorkspaceKey(record.workspaceKey, workspaceKey)) continue;
		const entry = {
			id,
			title: String(record.title ?? "")
		};
		if (record.status === "active") active.push(entry);
		else archived.push(entry);
	}
	const available = active.slice(0, 8);
	if (!normalizeTopicKey(name)) return {
		kind: "none",
		available
	};
	const resolved = resolveTopicName(active, name);
	if (resolved.kind === "one") return {
		kind: "one",
		id: resolved.records[0].id,
		title: resolved.records[0].title
	};
	if (resolved.kind === "many") return {
		kind: "many",
		exact: resolved.matchedBy === "full-exact",
		candidates: resolved.records.map(({ id, title }) => ({
			id,
			title
		}))
	};
	const archivedResolved = resolveTopicName(archived, name);
	if (archivedResolved.records.length > 0) return {
		kind: "archived",
		id: archivedResolved.records[0].id,
		title: archivedResolved.records[0].title
	};
	return {
		kind: "none",
		available
	};
}
/** 「取消激活」的名字/短语（/memory switch off|none|取消 与工具 deactivate 共用）。 */
function isDeactivateName(name) {
	return /^(?:off|none|cancel|deactivate|关闭|取消|取消激活|停用)$/i.test(String(name ?? "").trim());
}
/** 显式激活/恢复（/memory switch / 工具 activate）。返回可直接展示的文本。 */
async function switchTopicSet(store, input, options = {}) {
	if (isDeactivateName(input.name)) {
		await clearRoutingActivation(store, input.sessionId);
		return {
			ok: true,
			message: "已取消当前会话的激活话题集（历史归属、成员、episode、requirement 全部保留；需要时可用 /memory switch <名称> 恢复）。"
		};
	}
	const resolution = resolveTopicSetByName(store, input.workspaceKey, input.name);
	if (resolution.kind === "none") {
		const hint = resolution.available.length > 0 ? "\n当前工作区可用话题集：" + resolution.available.map((row) => `『${row.title}』`).join("、") : "";
		return {
			ok: false,
			message: `未找到话题集『${input.name}』；未切换激活集。${hint}`
		};
	}
	if (resolution.kind === "many") return {
		ok: false,
		message: "显式名字命中多个话题集，尚未切换。请改用更精确的名称：\n" + resolution.candidates.map((row) => `- 『${row.title}』（${row.id}）`).join("\n") + "\n（候选不等于激活；确认后再执行一次 /memory switch <完整名称>。）"
	};
	if (resolution.kind === "archived") return {
		ok: false,
		message: `话题集『${resolution.title}』已归档，不能激活。归档不等于删除，但不再参与匹配；请先恢复为 active。`
	};
	const restored = await restoreRoutingActivation(store, input.sessionId, resolution.id, input.workspaceKey);
	if (!restored.ok) return {
		ok: false,
		message: restored.message
	};
	await touchTopicSet(store, resolution.id);
	if (options.ctx) noteTopicSetActivated({
		ctx: options.ctx,
		store,
		logger: options.logger ?? { warn: () => {} }
	}, resolution.id);
	return {
		ok: true,
		message: `已激活话题集『${resolution.title}』（driftCount 清零，恢复注入与继承）。`,
		topicSetId: resolution.id,
		activeTopicSetId: resolution.id
	};
}
/** 显式取消激活（工具/命令）。 */
async function deactivateTopicSet(store, sessionId) {
	await clearRoutingActivation(store, sessionId);
	return {
		ok: true,
		message: "已取消当前会话的激活话题集（历史归属保留；需要时再显式激活即可恢复）。"
	};
}
/** 只读 doctor（/memory doctor）：不写库、不合并、不改名、不归档、不清 routing。 */
function topicSetDoctorForWorkspace(store, workspaceKey, now = Date.now()) {
	const report = diagnoseTopicSets(store, {
		workspaceKey,
		now
	});
	return {
		report,
		text: renderTopicSetDoctorText(report)
	};
}
/** The legacy dispatch auto-create wrote title = firstTask.slice(0, 12). */
const LEGACY_TOPIC_TITLE_CHARS = 12;
/** The legacy every-other-path slice: title.slice(0, 40), no ellipsis. */
const LEGACY_TITLE_SLICE_CHARS = 40;
/**
* The auto-creating dispatch is recorded within seconds of the set's
* creation; a much later dispatch did NOT create the set (its title came
* from somewhere else, so that task text is not the title's source).
*/
const AUTOCREATE_GAP_MS = 6e5;
/** The meta-table row key of the migration marker. */
const MARKER_KEY$3 = "titles";
function emptyPlan() {
	return {
		topicSets: [],
		members: [],
		unrecoverable: [],
		topicSetsTotal: 0,
		membersTotal: 0
	};
}
/** The legacy 12-character slice of a task, exactly as the old code cut it. */
function legacyTopicSlice(task) {
	if (task === void 0) return void 0;
	return String(task ?? "").trim().slice(0, LEGACY_TOPIC_TITLE_CHARS);
}
/** Earliest dispatch row (creation order) matching one predicate. */
function earliestDispatch(rows, match) {
	let best;
	for (const row of rows) {
		if (!match(row)) continue;
		if (!best || (row.createdAt || 0) < (best.createdAt || 0) || (row.createdAt || 0) === (best.createdAt || 0) && row.id < best.id) best = row;
	}
	return best;
}
/**
* Compute the repair plan without writing anything. Pure over the store's
* topicsets + dispatches tables, so it is unit-testable with a fake store.
*/
function planTitlesMigration(store) {
	const plan = emptyPlan();
	const rows = [...store.dispatches.entries()].map(([id, row]) => ({
		id,
		...row
	}));
	const refreshedTopicTitles = /* @__PURE__ */ new Map();
	for (const [topicSetId, topicSet] of store.topicsets.entries()) {
		plan.topicSetsTotal += 1;
		const first = earliestDispatch(rows, (row) => row.topicSetId === topicSetId);
		const legacy = legacyTopicSlice(first?.task);
		const title = String(topicSet.title ?? "");
		if (!!first && title === legacy && legacy !== void 0 && legacy.length < String(first.task ?? "").trim().length && first) {
			const to = clipEllipsis(firstLine(cleanTitleText(first.task)), 60);
			if (to && to !== title) {
				plan.topicSets.push({
					topicSetId,
					from: title,
					to,
					source: "dispatch-task"
				});
				refreshedTopicTitles.set(topicSetId, to);
				continue;
			}
		}
		const withinGap = !!first && Math.abs((first.createdAt || 0) - (topicSet.createdAt || 0)) <= AUTOCREATE_GAP_MS;
		if (Array.from(title).length === LEGACY_TOPIC_TITLE_CHARS && !withinGap) plan.unrecoverable.push({
			topicSetId,
			title,
			reason: "疑似被旧「派发自动创建 slice(0,12)」截断，但创建它的派发记录不在台账，无源文本可恢复"
		});
		else if (Array.from(title).length === LEGACY_TITLE_SLICE_CHARS && !withinGap) plan.unrecoverable.push({
			topicSetId,
			title,
			reason: "疑似被旧「slice(0,40)」截断（/memory new、面板、工具或管理台路径），原始完整标题无留存，不可恢复"
		});
	}
	for (const [topicSetId, topicSet] of store.topicsets.entries()) {
		for (const member of topicSet.members) plan.membersTotal += 1;
		const topicTitle = refreshedTopicTitles.get(topicSetId) ?? String(topicSet.title ?? "");
		const oldTopicTitle = String(topicSet.title ?? "");
		const members = topicSet.members;
		const taken = /* @__PURE__ */ new Set();
		for (const member of members) {
			const task = earliestDispatch(rows, (row) => row.branchSessionId === member.sessionId)?.task;
			const topicDerived = !task && member.title.trim() === oldTopicTitle && topicTitle !== oldTopicTitle;
			if (!task && !topicDerived && member.title.trim()) taken.add(member.title.trim());
		}
		for (const member of members) {
			const from = String(member.title ?? "");
			const task = earliestDispatch(rows, (row) => row.branchSessionId === member.sessionId)?.task;
			if (task) {
				const to = sessionTitleFor(topicTitle, task, taken);
				taken.add(to);
				if (to !== from) plan.members.push({
					topicSetId,
					sessionId: member.sessionId,
					from,
					to,
					source: "dispatch-task"
				});
				continue;
			}
			if (from.trim() === oldTopicTitle && topicTitle !== oldTopicTitle) {
				const to = sessionTitleFor(topicTitle, "", taken);
				taken.add(to);
				if (to !== from) plan.members.push({
					topicSetId,
					sessionId: member.sessionId,
					from,
					to,
					source: "topic-title"
				});
				continue;
			}
			if (!from.trim()) continue;
			if (!from.includes(" · ") && Array.from(from).length === 16) plan.unrecoverable.push({
				topicSetId,
				sessionId: member.sessionId,
				title: from,
				reason: "疑似旧「任务前 16 字」片段标题，但该分支无派发记录，无源文本可恢复"
			});
		}
	}
	return plan;
}
/** Write the plan's store rows (topic-set titles, then member titles). */
async function applyPlanToStore$1(store, plan) {
	const now = Date.now();
	for (const item of plan.topicSets) await store.topicsets.update(item.topicSetId, (record) => record && record.title !== item.to ? {
		...record,
		title: item.to,
		updatedAt: now
	} : record).catch(() => {});
	for (const item of plan.members) await store.topicsets.update(item.topicSetId, (record) => {
		if (!record) return record;
		if (record.members.some((m) => m.sessionId === item.sessionId && m.title === item.to)) return record;
		return {
			...record,
			members: record.members.map((m) => m.sessionId === item.sessionId ? {
				...m,
				title: item.to
			} : m),
			updatedAt: now
		};
	}).catch(() => {});
}
/**
* Apply the plan's member titles to the HOST sessions. A session whose live
* host title was changed by somebody else (user rename, another plugin) is
* skipped rather than overwritten.
*/
async function applyPlanToHost$1(ctx, store, plan, logger) {
	let renamed = 0;
	let skipped = 0;
	for (const item of plan.members) try {
		const current = currentSessionTitle(ctx, item.sessionId);
		if (current && current !== item.from) {
			skipped += 1;
			logger.info("supermemory: title migration skipped " + item.sessionId + " — the host title was renamed by somebody else");
			continue;
		}
		const outcome = await applySessionTitle({
			ctx,
			store,
			logger
		}, {
			sessionId: item.sessionId,
			kind: "other",
			explicitTitle: item.to,
			source: "migration",
			force: true
		});
		if (outcome.outcome === "host" || outcome.outcome === "fallback") renamed += 1;
	} catch (error) {
		logger.warn("supermemory: title migration host apply failed for " + item.sessionId + ": " + String(error).slice(0, 160));
	}
	return {
		renamed,
		skipped
	};
}
/** The persisted migration marker (undefined when never run). */
async function titlesMigrationMarker(store) {
	return store.meta?.get(MARKER_KEY$3);
}
/** Record a successful run so a restart does not rescan. */
async function writeTitlesMigrationMarker(store) {
	await store.meta?.put(MARKER_KEY$3, {
		titlesMigratedAt: Date.now(),
		titlesMigrationVersion: 1
	});
}
/**
* Run (or preview) the repair. Startup calls it with no options (marker-
* guarded); the /memory command calls it with ignoreMarker so a manual
* re-scan is always possible, and dryRun to preview without writing.
*/
async function migrateTruncatedTitles(deps, options = {}) {
	const { ctx, store, logger } = deps;
	const zeros = {
		topicSets: 0,
		members: 0,
		hostRenamed: 0,
		hostSkipped: 0
	};
	if (!options.ignoreMarker) {
		const marker = await titlesMigrationMarker(store);
		if (marker && (marker.titlesMigrationVersion ?? 0) >= 1) return {
			...emptyPlan(),
			status: "already-done",
			applied: zeros
		};
	}
	const plan = planTitlesMigration(store);
	if (options.dryRun) return {
		...plan,
		status: "planned",
		applied: zeros
	};
	await applyPlanToStore$1(store, plan);
	const host = await applyPlanToHost$1(ctx, store, plan, logger);
	await writeTitlesMigrationMarker(store);
	logger.info("supermemory: title migration applied — topic sets " + plan.topicSets.length + ", members " + plan.members.length + " (host renamed " + host.renamed + ", skipped " + host.skipped + ")");
	return {
		...plan,
		status: "applied",
		applied: {
			topicSets: plan.topicSets.length,
			members: plan.members.length,
			hostRenamed: host.renamed,
			hostSkipped: host.skipped
		}
	};
}
/** Human-readable report for the /memory command. */
function renderTitlesMigrationReport(result) {
	const lines = ["标题补正刷新（" + (result.status === "applied" ? "已执行并写库" : result.status === "already-done" ? "迁移标记已存在，未重扫（内容幂等，手动重扫也找不到待刷标题）" : "预演（未写库）") + "）："];
	lines.push("- 话题集标题：存量 " + result.topicSetsTotal + " 条，本次刷新 " + result.topicSets.length + " 条");
	for (const item of result.topicSets) lines.push("  · 「" + item.from + "」→「" + item.to + "」");
	lines.push("- 分支成员标题：存量 " + result.membersTotal + " 条，本次刷新 " + result.members.length + " 条");
	for (const item of result.members) lines.push("  · 「" + item.from + "」→「" + item.to + "」");
	if (result.unrecoverable.length > 0) {
		lines.push("- 不可恢复（保持不动）" + result.unrecoverable.length + " 条：");
		for (const item of result.unrecoverable) {
			const who = item.sessionId ? item.sessionId + " " : item.topicSetId ? item.topicSetId + " " : "";
			lines.push("  · " + who + "「" + item.title + "」（" + item.reason + "）");
		}
	}
	if (result.status === "applied") {
		lines.push("- 宿主会话改名 " + result.applied.hostRenamed + " 个；跳过（已被他人改名）" + result.applied.hostSkipped + " 个");
		lines.push("- 迁移标记已写入 store.meta.titles；重启不会重复执行。");
	}
	return lines.join("\n");
}
/** The meta-table row key of the merge marker. */
const MARKER_KEY$2 = "merges";
/**
* A cluster whose every set reads as one-shot verification (title or summary
* mentions 验证/复测/终验) merges INTO the workspace's verification set —
* the funnel `kind:'verify'` dispatches use — creating it when absent.
*/
const VERIFY_NATURE_RE = /验证|复测|终验/;
/** Merged summary cap (2× the 500-char create cap; keeps the field bounded). */
const MERGED_SUMMARY_MAX = 1e3;
function zeroCounts() {
	return {
		dispatches: 0,
		episodes: 0,
		requirements: 0,
		questions: 0,
		routing: 0
	};
}
function addCounts(a, b) {
	return {
		dispatches: a.dispatches + b.dispatches,
		episodes: a.episodes + b.episodes,
		requirements: a.requirements + b.requirements,
		questions: a.questions + b.questions,
		routing: a.routing + b.routing
	};
}
/** Every record that points at one topic set (the FK inventory). */
function recordCounts(store, topicSetId) {
	const counts = zeroCounts();
	for (const [, row] of store.dispatches.entries()) if (row.topicSetId === topicSetId) counts.dispatches += 1;
	for (const [, row] of store.episodes.entries()) if (row.topicSetId === topicSetId) counts.episodes += 1;
	for (const [, row] of store.requirements.entries()) if (row.topicSetId === topicSetId) counts.requirements += 1;
	for (const [, row] of store.questions.entries()) if (row.topicSetId === topicSetId) counts.questions += 1;
	for (const [, row] of store.routing.entries()) if (row.activeTopicSetId === topicSetId) counts.routing += 1;
	return counts;
}
/** Earliest dispatch task per branch session (the text that named it). */
function firstTaskBySession(store) {
	const best = /* @__PURE__ */ new Map();
	for (const [, row] of store.dispatches.entries()) {
		const task = String(row.task ?? "").trim();
		if (!task || !row.branchSessionId) continue;
		const prev = best.get(row.branchSessionId);
		if (!prev || (row.createdAt || 0) < prev.createdAt) best.set(row.branchSessionId, {
			createdAt: row.createdAt || 0,
			task
		});
	}
	const out = /* @__PURE__ */ new Map();
	for (const [sessionId, row] of best) out.set(sessionId, row.task);
	return out;
}
/** Primary-set rule: most members > earliest created > most complete index. */
function completeness(record) {
	return record.keywords.length + (String(record.summary ?? "").trim() ? 1 : 0);
}
function pickTarget(entries) {
	let best = entries[0];
	for (const entry of entries.slice(1)) {
		const cur = best[1];
		const cand = entry[1];
		if (cand.members.length !== cur.members.length) {
			if (cand.members.length > cur.members.length) best = entry;
			continue;
		}
		if ((cand.createdAt ?? 0) !== (cur.createdAt ?? 0)) {
			if ((cand.createdAt ?? 0) < (cur.createdAt ?? 0)) best = entry;
			continue;
		}
		if (completeness(cand) !== completeness(cur)) {
			if (completeness(cand) > completeness(cur)) best = entry;
			continue;
		}
		if (entry[0] < best[0]) best = entry;
	}
	const record = best[1];
	const reason = entries.every((entry) => entry[1].members.length <= record.members.length) && record.members.length > 0 ? `成员最多（${record.members.length} 个）` : "成员数相同，取创建最早且索引最完整者";
	return {
		id: best[0],
		reason
	};
}
/** Cluster signature: stable across re-plans, so the marker can dedupe. */
function clusterSignature(workspaceKey, targetKey, sourceIds) {
	return `v1|${workspaceKey}|${targetKey}|${[...sourceIds].sort().join("+")}`;
}
/**
* Merge member lists: target members first, then each source's; one row per
* sessionId (a session that belongs to several sets is kept ONCE), and a
* kind conflict resolves to 'root' (a set-owning hub outranks a work branch).
* Pure — used by the plan and by apply so both agree on the outcome.
*/
function mergeMemberLists(target, sources) {
	const merged = /* @__PURE__ */ new Map();
	const take = (member) => {
		const existing = merged.get(member.sessionId);
		if (!existing) {
			merged.set(member.sessionId, { ...member });
			return;
		}
		const kind = existing.kind === "root" || member.kind === "root" ? "root" : existing.kind;
		const title = existing.title.trim() ? existing.title : member.title;
		const lastActiveAt = Math.max(existing.lastActiveAt || 0, member.lastActiveAt || 0);
		merged.set(member.sessionId, {
			...existing,
			kind,
			title,
			lastActiveAt
		});
	};
	for (const member of target?.members ?? []) take(member);
	for (const source of sources) for (const member of source.members) take(member);
	return [...merged.values()];
}
/**
* Recompute every merged member's title against the (new) topic-set title,
* keeping the in-set ordinal de-duplication. Sources, in order: the
* branch's first dispatch task; else the snippet after ' · ' of the old
* title; else the old topic-set title alone (a panel root session). A title
* with none of those is left untouched — never guessed.
*/
function planMemberTitles(members, targetTitle, tasks, sourceTitles) {
	const changes = [];
	const taken = /* @__PURE__ */ new Set();
	for (const member of members) {
		const from = String(member.title ?? "");
		const task = tasks.get(member.sessionId);
		let to;
		if (task) to = sessionTitleFor(targetTitle, task, taken);
		else if (from.includes(" · ")) {
			const snippet = from.slice(from.indexOf(" · ") + 3);
			to = sessionTitleFor(targetTitle, snippet, taken);
		} else if (from.trim() && from.trim() === (sourceTitles.get(member.sessionId) ?? "")) to = sessionTitleFor(targetTitle, "", taken);
		else to = from;
		taken.add(to);
		if (to !== from) changes.push({
			sessionId: member.sessionId,
			from,
			to
		});
	}
	return changes;
}
/** The persisted merge marker (undefined when never run). */
function mergeMarker(store) {
	return store.meta?.get(MARKER_KEY$2);
}
/**
* Compute the merge plan without writing anything. Pure over the store's
* topicsets + record tables, so it is unit-testable with a fake store and
* safe to run against the REAL store as a dry-run.
*/
function planTopicSetMerges(store, options = {}) {
	const marker = mergeMarker(store);
	const executed = new Set(marker && (marker.mergesVersion ?? 0) >= 1 ? marker.mergeSignatures ?? [] : []);
	const tasks = firstTaskBySession(store);
	const byWorkspace = /* @__PURE__ */ new Map();
	for (const entry of store.topicsets.entries()) {
		const record = entry[1];
		if (record.status !== "active") continue;
		const arr = byWorkspace.get(record.workspaceKey) ?? [];
		arr.push(entry);
		byWorkspace.set(record.workspaceKey, arr);
	}
	const plan = {
		clusters: [],
		emptySets: [],
		borderline: [],
		orphans: [],
		totals: {
			activeSets: 0,
			clusteredSets: 0,
			toArchive: 0,
			dispatches: 0,
			episodes: 0,
			requirements: 0,
			questions: 0,
			routing: 0,
			membersAfter: 0,
			newTargets: 0
		},
		executedSignatures: [...executed]
	};
	const clustered = /* @__PURE__ */ new Set();
	const built = [];
	for (const [workspaceKey, entries] of byWorkspace) {
		plan.totals.activeSets += entries.length;
		const byId = new Map(entries);
		const pairs = [];
		for (let i = 0; i < entries.length; i += 1) for (let j = i + 1; j < entries.length; j += 1) {
			const score = topicSetPairScore(entries[i][1], entries[j][1]);
			if (score >= 6) pairs.push({
				a: entries[i][0],
				b: entries[j][0],
				score
			});
		}
		const parent = new Map(entries.map(([id]) => [id, id]));
		const find = (x) => {
			let root = x;
			while (parent.get(root) !== root) root = parent.get(root);
			while (parent.get(x) !== root) {
				const next = parent.get(x);
				parent.set(x, root);
				x = next;
			}
			return root;
		};
		for (const pair of pairs) {
			if (pair.score < 9) continue;
			const ra = find(pair.a);
			const rb = find(pair.b);
			if (ra !== rb) parent.set(ra, rb);
		}
		const groups = /* @__PURE__ */ new Map();
		for (const [id] of entries) {
			const root = find(id);
			groups.set(root, [...groups.get(root) ?? [], id]);
		}
		const clusterMembers = /* @__PURE__ */ new Set();
		for (const ids of groups.values()) if (ids.length > 1) for (const id of ids) clusterMembers.add(id);
		for (const ids of groups.values()) {
			if (ids.length < 2) continue;
			const records = ids.map((id) => byId.get(id));
			const verifyNature = records.every((record) => VERIFY_NATURE_RE.test(`${record.title ?? ""} ${record.summary ?? ""}`));
			const verifyId = verifyNature ? findVerifyTopicSet(store, workspaceKey) : void 0;
			const useVerifyTarget = verifyNature && (!verifyId || ids.includes(verifyId));
			let targetId = "";
			let targetReason = "";
			let targetRecord;
			if (useVerifyTarget && verifyId) {
				targetId = verifyId;
				targetRecord = byId.get(verifyId);
				targetReason = "验证类簇：目标即本工作区验证集（kind:\"verify\" 派发的既定归拢点）";
			} else if (useVerifyTarget) targetReason = `验证类簇：将新建「${verifyTopicSetTitle(workspaceKey)}」作为目标集（kind:"verify" 派发的既定归拢点）`;
			else {
				const picked = pickTarget(records.map((record, index) => [ids[index], record]));
				targetId = picked.id;
				targetRecord = byId.get(targetId);
				targetReason = picked.reason;
			}
			const sourceIds = useVerifyTarget ? ids.filter((id) => id !== targetId) : ids.filter((id) => id !== targetId);
			const signature = clusterSignature(workspaceKey, targetId || `new:${verifyTopicSetTitle(workspaceKey)}`, sourceIds);
			for (const id of ids) clustered.add(id);
			if (executed.has(signature)) continue;
			const targetTitle = targetRecord ? String(targetRecord.title ?? "") : verifyTopicSetTitle(workspaceKey);
			const sources = sourceIds.map((id) => {
				const record = byId.get(id);
				let best = 0;
				for (const other of records) {
					if (other === record) continue;
					const score = topicSetPairScore(record, other);
					if (score > best) best = score;
				}
				return {
					topicSetId: id,
					title: String(record.title ?? ""),
					members: record.members.length,
					createdAt: record.createdAt ?? 0,
					score: Math.round(best * 100) / 100,
					records: recordCounts(store, id)
				};
			});
			let records_ = zeroCounts();
			for (const source of sources) records_ = addCounts(records_, source.records);
			const merged = mergeMemberLists(targetRecord, sourceIds.map((id) => byId.get(id)));
			const sourceTitles = /* @__PURE__ */ new Map();
			for (const source of sources) for (const member of byId.get(source.topicSetId).members) if (!sourceTitles.has(member.sessionId)) sourceTitles.set(member.sessionId, String(byId.get(source.topicSetId).title ?? ""));
			const memberChanges = planMemberTitles(merged, targetTitle, tasks, sourceTitles);
			const keywordUnion = /* @__PURE__ */ new Set();
			if (targetRecord) for (const tag of targetRecord.keywords) keywordUnion.add(tag);
			for (const id of sourceIds) for (const tag of byId.get(id).keywords) keywordUnion.add(tag);
			const summaryParts = [];
			if (targetRecord && String(targetRecord.summary ?? "").trim()) summaryParts.push(String(targetRecord.summary).trim());
			for (const id of sourceIds) {
				const text = String(byId.get(id).summary ?? "").trim();
				if (text) summaryParts.push(text);
			}
			plan.clusters.push({
				signature,
				workspaceKey,
				target: {
					topicSetId: targetId,
					title: targetTitle,
					members: targetRecord ? targetRecord.members.length : 0,
					createdAt: targetRecord ? targetRecord.createdAt ?? 0 : 0,
					keywords: targetRecord ? [...targetRecord.keywords] : [],
					reason: targetReason,
					...targetRecord ? {} : { toCreate: true }
				},
				sources,
				records: records_,
				membersAfter: merged.length,
				memberChanges,
				keywordsAfter: normalizeTags([...keywordUnion]),
				summaryAfter: clipEllipsis(summaryParts.join("\n"), MERGED_SUMMARY_MAX),
				verifyNature
			});
			built.push({
				cluster: plan.clusters[plan.clusters.length - 1],
				members: merged,
				sourceTitles
			});
		}
		for (const [id, record] of entries) {
			if (clusterMembers.has(id)) continue;
			let best;
			for (const pair of pairs) {
				if (pair.a === id && (!best || pair.score > best.score)) best = {
					id: pair.b,
					score: pair.score
				};
				if (pair.b === id && (!best || pair.score > best.score)) best = {
					id: pair.a,
					score: pair.score
				};
			}
			if (best) plan.borderline.push({
				topicSetId: id,
				title: String(record.title ?? ""),
				partnerId: best.id,
				partnerTitle: String(byId.get(best.id).title ?? ""),
				score: Math.round(best.score * 100) / 100,
				partnerInCluster: clusterMembers.has(best.id)
			});
			const counts = recordCounts(store, id);
			const owned = counts.dispatches + counts.episodes + counts.requirements + counts.questions + counts.routing;
			if (record.members.length === 0 && owned === 0) plan.emptySets.push({
				topicSetId: id,
				title: String(record.title ?? ""),
				createdAt: record.createdAt ?? 0
			});
			else if (record.members.length === 0 && owned > 0) plan.orphans.push({
				topicSetId: id,
				title: String(record.title ?? ""),
				records: counts
			});
		}
	}
	if (options.rename !== void 0) {
		const wanted = String(options.rename ?? "").trim();
		if (!wanted) throw new Error("--rename 的标题不能为空。");
		const existing = plan.clusters.filter((cluster) => !cluster.target.toCreate);
		if (existing.length > 1) throw new Error("--rename 不明确：本批有 " + existing.length + " 个「已有主集」簇（" + existing.map((cluster) => "『" + cluster.target.title + "』").join("、") + "）；请分批执行，或在 SuperMemory 管理台逐个改名。");
		if (existing.length === 0) throw new Error("--rename 无可生效的目标：本批没有「已有主集」簇（一次性验证类簇会新建目标集，标题固定）。");
		const item = built.find((entry) => entry.cluster === existing[0]);
		const to = clipEllipsis(wanted, 60);
		if (item && to && to !== existing[0].target.title) {
			existing[0].target.renameFrom = existing[0].target.title;
			existing[0].target.title = to;
			existing[0].memberChanges = planMemberTitles(item.members, to, tasks, item.sourceTitles);
		}
	}
	for (const cluster of plan.clusters) {
		plan.totals.clusteredSets += cluster.sources.length + 1;
		plan.totals.toArchive += cluster.sources.length;
		plan.totals.membersAfter += cluster.membersAfter;
		plan.totals.dispatches += cluster.records.dispatches;
		plan.totals.episodes += cluster.records.episodes;
		plan.totals.requirements += cluster.records.requirements;
		plan.totals.questions += cluster.records.questions;
		plan.totals.routing += cluster.records.routing;
		if (cluster.target.toCreate) plan.totals.newTargets += 1;
	}
	plan.totals.toArchive += plan.emptySets.length;
	return plan;
}
/** Move every record that points at `from` over to `to`. */
async function moveReferences(store, from, to, now, moved) {
	for (const [id, row] of [...store.dispatches.entries()]) {
		if (row.topicSetId !== from) continue;
		await store.dispatches.update(id, (r) => ({
			...r,
			topicSetId: to,
			updatedAt: now
		})).catch(() => {});
		moved.dispatches += 1;
	}
	for (const [id, row] of [...store.episodes.entries()]) {
		if (row.topicSetId !== from) continue;
		await store.episodes.update(id, (r) => ({
			...r,
			topicSetId: to
		})).catch(() => {});
		moved.episodes += 1;
	}
	for (const [id, row] of [...store.requirements.entries()]) {
		if (row.topicSetId !== from) continue;
		await store.requirements.update(id, (r) => ({
			...r,
			topicSetId: to
		})).catch(() => {});
		moved.requirements += 1;
	}
	for (const [id, row] of [...store.questions.entries()]) {
		if (row.topicSetId !== from) continue;
		await store.questions.update(id, (r) => ({
			...r,
			topicSetId: to,
			updatedAt: now
		})).catch(() => {});
		moved.questions += 1;
	}
	for (const [id, row] of [...store.routing.entries()]) {
		if (row.activeTopicSetId !== from) continue;
		await store.routing.update(id, (r) => ({
			...r,
			activeTopicSetId: to,
			updatedAt: now
		})).catch(() => {});
		moved.routing += 1;
	}
}
/** Write the plan's store rows: mint targets, move references, archive sources. */
async function applyPlanToStore(store, plan) {
	const now = Date.now();
	const moved = zeroCounts();
	const archived = [];
	const created = [];
	const titleChanges = /* @__PURE__ */ new Map();
	for (const cluster of plan.clusters) for (const change of cluster.memberChanges) titleChanges.set(change.sessionId, change.to);
	for (const cluster of plan.clusters) {
		let targetId = cluster.target.topicSetId;
		if (cluster.target.toCreate) {
			targetId = newId("ts");
			await store.topicsets.put(targetId, {
				workspaceKey: cluster.workspaceKey,
				title: cluster.target.title,
				summary: "",
				keywords: [],
				status: "active",
				members: [],
				shapeFingerprint: "",
				shapeGeneratedAt: 0,
				createdAt: now,
				updatedAt: now,
				lastActiveAt: now
			}).catch(() => {});
			created.push(targetId);
		}
		const sourceRecords = cluster.sources.map((source) => ({
			id: source.topicSetId,
			record: store.topicsets.get(source.topicSetId)
		})).filter((row) => !!row.record);
		for (const source of sourceRecords) {
			await moveReferences(store, source.id, targetId, now, moved);
			await store.topicsets.update(source.id, (record) => record ? {
				...record,
				status: "archived",
				updatedAt: now
			} : record).catch(() => {});
			archived.push(source.id);
		}
		const merged = mergeMemberLists(store.topicsets.get(targetId), sourceRecords.map((row) => row.record));
		await store.topicsets.update(targetId, (record) => {
			if (!record) return record;
			return {
				...record,
				title: cluster.target.title,
				members: merged.map((member) => {
					const title = titleChanges.get(member.sessionId);
					return title ? {
						...member,
						title
					} : member;
				}),
				keywords: cluster.keywordsAfter,
				summary: cluster.summaryAfter,
				updatedAt: now,
				lastActiveAt: now
			};
		}).catch(() => {});
	}
	for (const item of plan.emptySets) {
		await store.topicsets.update(item.topicSetId, (record) => record && record.status === "active" ? {
			...record,
			status: "archived",
			updatedAt: now
		} : record).catch(() => {});
		archived.push(item.topicSetId);
	}
	const previous = mergeMarker(store)?.mergeSignatures ?? [];
	const signatures = [.../* @__PURE__ */ new Set([...previous, ...plan.clusters.map((cluster) => cluster.signature)])];
	await store.meta?.put(MARKER_KEY$2, {
		mergesVersion: 1,
		mergeSignatures: signatures,
		lastMergeAt: now
	}).catch(() => {});
	return {
		moved,
		archived,
		created
	};
}
/**
* Apply the plan's member titles to the HOST sessions. A session whose live
* host title was changed by somebody else is skipped, never overwritten.
*/
async function applyPlanToHost(ctx, store, plan, logger) {
	let renamed = 0;
	let skipped = 0;
	for (const cluster of plan.clusters) for (const change of cluster.memberChanges) try {
		const current = currentSessionTitle(ctx, change.sessionId);
		if (current && current !== change.from) {
			skipped += 1;
			logger.info("supermemory: merge title skip " + change.sessionId + " — the host title was renamed by somebody else");
			continue;
		}
		const outcome = await applySessionTitle({
			ctx,
			store,
			logger
		}, {
			sessionId: change.sessionId,
			kind: "other",
			explicitTitle: change.to,
			source: "topicset-merge",
			force: true
		});
		if (outcome.outcome === "host" || outcome.outcome === "fallback") renamed += 1;
	} catch (error) {
		logger.warn("supermemory: merge host title failed for " + change.sessionId + ": " + String(error).slice(0, 160));
	}
	return {
		renamed,
		skipped
	};
}
/**
* Plan (dry-run, the default) or apply the merge. Apply is only reached
* through an explicit caller decision (the /memory merge apply subcommand);
* this function never writes on its own.
*/
async function mergeTopicSets(deps, options = {}) {
	const zeros = {
		clusters: 0,
		archived: 0,
		created: 0,
		moved: zeroCounts(),
		hostRenamed: 0,
		hostSkipped: 0
	};
	const plan = planTopicSetMerges(deps.store, options.rename === void 0 ? {} : { rename: options.rename });
	if (plan.clusters.length === 0 && plan.emptySets.length === 0) return {
		...plan,
		status: "nothing-to-do",
		applied: zeros
	};
	if (options.dryRun !== false) return {
		...plan,
		status: "planned",
		applied: zeros
	};
	const storeResult = await applyPlanToStore(deps.store, plan);
	const host = await applyPlanToHost(deps.ctx, deps.store, plan, deps.logger);
	deps.logger.info("supermemory: topic-set merge applied — clusters " + plan.clusters.length + ", archived " + storeResult.archived.length + ", created " + storeResult.created.length + " (host renamed " + host.renamed + ", skipped " + host.skipped + ")");
	return {
		...plan,
		status: "applied",
		applied: {
			clusters: plan.clusters.length,
			archived: storeResult.archived.length,
			created: storeResult.created.length,
			moved: storeResult.moved,
			hostRenamed: host.renamed,
			hostSkipped: host.skipped
		}
	};
}
/** Human-readable report for the /memory command (and the approval flow). */
function renderMergeReport(result) {
	const lines = ["话题集合并（" + (result.status === "applied" ? "已执行并写库" : result.status === "nothing-to-do" ? "没有可合并的簇" : "预演（未写库，审批后 /memory merge apply 才写）") + "）："];
	lines.push("- 活跃话题集 " + result.totals.activeSets + " 个；拟并入 " + result.totals.clusteredSets + " 个为 " + result.clusters.length + " 簇；另拟归档空集 " + result.emptySets.length + " 个");
	lines.push("- 预计搬迁记录：派发 " + result.totals.dispatches + " / 归档 " + result.totals.episodes + " / 需求 " + result.totals.requirements + " / 问题 " + result.totals.questions + " / 路由 " + result.totals.routing + (result.totals.newTargets > 0 ? "；将新建目标集 " + result.totals.newTargets + " 个" : ""));
	result.clusters.forEach((cluster, index) => {
		lines.push("");
		lines.push("簇 " + (index + 1) + "（" + cluster.workspaceKey + (cluster.verifyNature ? "，一次性验证类" : "") + "）：");
		const target = cluster.target.topicSetId ? "『" + cluster.target.title + "』（" + cluster.target.topicSetId + "，成员 " + cluster.target.members + "）" : "（新建）『" + cluster.target.title + "』";
		lines.push("  · 主集：" + target + "——" + cluster.target.reason);
		if (cluster.target.renameFrom) lines.push("  · 目标集改名：「" + cluster.target.renameFrom + "」→「" + cluster.target.title + "」（成员标题与索引预览均按新标题计算；聚类按原标题进行，不受影响）");
		for (const source of cluster.sources) lines.push("  · 源集：『" + source.title + "』（" + source.topicSetId + "，成员 " + source.members + "，相似分 " + source.score + "；派发 " + source.records.dispatches + " / 归档 " + source.records.episodes + " / 需求 " + source.records.requirements + " / 问题 " + source.records.questions + " / 路由 " + source.records.routing + "）");
		lines.push("  · 合并后：" + (cluster.target.renameFrom ? "目标集改名为『" + cluster.target.title + "』；" : "标题不变；") + "keywords=[" + cluster.keywordsAfter.join("、") + "]；成员 " + cluster.membersAfter + " 个");
		if (cluster.summaryAfter) lines.push("  · 摘要预览：" + clipMarked(cluster.summaryAfter, 120));
		lines.push("  · 成员标题变化 " + cluster.memberChanges.length + " 条：");
		for (const change of cluster.memberChanges) lines.push("    - " + change.sessionId + "：「" + change.from + "」→「" + change.to + "」");
	});
	if (result.emptySets.length > 0) {
		lines.push("");
		lines.push("- 空集归档（0 成员 0 记录，apply 后 archived，不删）：");
		for (const item of result.emptySets) lines.push("  · 『" + item.title + "』（" + item.topicSetId + "）");
	}
	if (result.borderline.length > 0) {
		lines.push("");
		lines.push("- 边界候选（低于合并阈值 9，未合并，供人工判断）：");
		for (const item of result.borderline) lines.push("  · 『" + item.title + "』（" + item.topicSetId + "）↔ 『" + item.partnerTitle + "」（" + item.partnerId + "）" + item.score + " 分" + (item.partnerInCluster ? "（对方在拟议簇内）" : ""));
	}
	if (result.orphans.length > 0) {
		lines.push("");
		lines.push("- 待人工处理（0 成员但仍有记录，未匹配任何簇，保持不动）：");
		for (const item of result.orphans) lines.push("  · 『" + item.title + "』（" + item.topicSetId + "；派发 " + item.records.dispatches + " / 归档 " + item.records.episodes + " / 需求 " + item.records.requirements + " / 问题 " + item.records.questions + " / 路由 " + item.records.routing + "）");
	}
	if (result.status === "applied") {
		lines.push("");
		lines.push("- 源集已全部 archived（不物理删除）；宿主改名 " + result.applied.hostRenamed + " 个，跳过（已被他人改名）" + result.applied.hostSkipped + " 个");
		lines.push("- 合并标记已写入 store.meta.merges；已执行簇不会再次出现。");
	}
	return lines.join("\n");
}
/**
* The meta-table row key of the per-workspace marker. The key is a digest so a
* `per-record` storage layout (which restricts keys to [A-Za-z0-9_-]+) accepts
* it too; the human-readable workspace stays inside the record.
*/
function organizeMarkerKey(workspaceKey) {
	return `organize-${createHash("sha256").update(workspaceKey, "utf8").digest("hex").slice(0, 16)}`;
}
/** The fallback collection: created only when an unplanned entry cannot match anything. */
const ORGANIZE_FALLBACK = {
	key: "other",
	title: "其他结论（待归类）",
	keywords: [
		"supermemory",
		"其他",
		"待归类"
	],
	summary: "整理时尚无法归入现有主题的结论，后续可改名、合并或手动归类。"
};
/**
* The R23 plan. This workspace's ids are stable; on any other workspace the
* ids simply do not exist, so the pass reports "nothing-to-do" and writes
* nothing (a fresh clone never gets five empty collections).
*/
const ORGANIZE_PLAN = {
	version: 1,
	collections: [
		{
			key: "core",
			title: "记忆系统：集合、检索与写入",
			keywords: [
				"supermemory",
				"记忆集合",
				"两级检索",
				"标题标签正文",
				"写入去重",
				"R22"
			],
			summary: "记忆的「集合 + 条目」存储、标题×4/标签×3/正文×1 检索加权、写入侧集合复用与同 key 判定等设计结论。"
		},
		{
			key: "ui",
			title: "面板、管理台与前端交互",
			keywords: [
				"supermemory",
				"面板",
				"管理台",
				"composer",
				"页签",
				"交互修复"
			],
			summary: "SuperMemory 面板 / 管理台 / Web 控制台的布局、页签与交互结论，含 composer 改版、侧栏与前端 bug 修复。"
		},
		{
			key: "branch",
			title: "分支派发与协作机制",
			keywords: [
				"supermemory",
				"分支会话",
				"派发",
				"并行组",
				"问题上交",
				"能力边界"
			],
			summary: "中枢↔分支的派发与并行收敛、分支能力继承、分支提问上交中枢与一话题集多中枢等协作结论。"
		},
		{
			key: "gate",
			title: "构建、测试与重载闸门",
			keywords: [
				"supermemory",
				"typecheck",
				"smoke",
				"build",
				"回归闸门",
				"重载"
			],
			summary: "构建 / 测试 / 重载的验收闸门与典型根因修复，含 arity 漂移类回归的永久闸门与全量测试轮结论。"
		},
		{
			key: "env",
			title: "环境、路径与仓库同步",
			keywords: [
				"supermemory",
				"git同步",
				"GCM凭据",
				"scope推导",
				"工作区隔离"
			],
			summary: "仓库同步与推送凭据、内置能力 scope 从插件位置推导、工作区隔离与重载生效条件等环境类结论。"
		}
	],
	entries: [
		{
			memoryId: "mem-mwmcnex9-ucr9fc",
			collection: "core",
			title: "R22：八项修复完成并重载（记忆集合/派发卡/绿点/面板）",
			keywords: [
				"supermemory",
				"R22",
				"记忆集合",
				"派发卡片",
				"绿点",
				"面板"
			]
		},
		{
			memoryId: "mem-mwmceuq0-a8f89d",
			collection: "core",
			title: "记忆写入先做集合匹配（高/中相似复用、低相似新建）",
			keywords: [
				"supermemory",
				"记忆集合",
				"集合匹配",
				"相似度",
				"同key",
				"写入"
			],
			note: "与 mem-mwmc68di 近重复，保留本条的「并在回执注明」完整表述"
		},
		{
			memoryId: "mem-mwkvpvt2-o0krs2",
			collection: "core",
			title: "R9–R11：分支能力继承、标题/标签/正文检索、话题集页签",
			keywords: [
				"supermemory",
				"R9",
				"R10",
				"R11",
				"分支能力",
				"标题标签正文"
			]
		},
		{
			memoryId: "mem-mwkuup1h-rfvc6d",
			collection: "ui",
			title: "R14 需求：中枢会话改 composer 布局并就地触发对话",
			keywords: [
				"supermemory",
				"R14",
				"中枢会话",
				"composer",
				"就地触发",
				"面板"
			]
		},
		{
			memoryId: "mem-mwkv5n2p-vwum3n",
			collection: "ui",
			title: "R8：中枢会话 composer 布局与首条消息直送",
			keywords: [
				"supermemory",
				"R8",
				"composer",
				"firstMessage",
				"中枢会话",
				"面板"
			],
			appendText: `\n\n（后续更正：R9 起分支会话已继承中枢的文件/shell 能力，本条「分支会话没有文件/shell 工具」的限制已解除，见「R9–R11」条目。）`,
			expectTextSha256: "44ce7ef6cf57fabb4e56e28fa7b094ae2f91cf5dffb1bd31c3a1e66cd7b64a19",
			note: "原文保留，追加 R9 已修复「分支无文件/shell 工具」的更正注记"
		},
		{
			memoryId: "mem-mwkwzlw2-wszibc",
			collection: "ui",
			title: "R18：中枢侧栏/自动三层/分支能力/徽标修复/前端改版（含验收）",
			keywords: [
				"supermemory",
				"R18",
				"中枢侧栏",
				"分支能力",
				"徽标持久化",
				"前端改版",
				"验收"
			],
			text: "R18 完成并验收（2026-11-18，用户六项需求）：①中枢会话侧栏——新增 src/hub-sessions.ts（listHubSessions：过滤 parentSession/subagent/话题集成员含归档，批量读标题，50 条上限，sessionQuery 缺失降级 ctx.sessions.list），并新增 BRANCH_ID_PREFIX='branch-' 恒排除、HUB_ID_PREFIX='session-' 保留；宿主 panel.listHubSessions + wire 三处同步，客户端 panel-page.tsx 改 sm-shell 两栏（760px 折叠），左栏「中枢会话」列表+在线绿点+当前高亮+点击打开+「＋新中枢会话」；真实 /api/state 复测 hubs 11 条、branch- 前缀 0 条、live 1。②自动三层：createTopicSet(cwd,title,tags?,summary?)、memory_new_topicset 参数补齐 tags/summary（原 execute 读但参数未声明，中枢派分支修复）、memory_remember 描述强制 title+tags、面板新建记忆 onBlur 调 suggestMemoryShape 自动补全、新建话题集回读显示 title+tags、createTopicSetSession 首条消息 buildTopicSetOpening 带三层。③徽标 bug 根因：session-badge.tsx 的 badgeCache 永久缓存 {kind:'hub'}，分支后来入集也不显示；修法 branch 永久缓存、hub 8s TTL、导出 invalidateBadge + api.invalidateBadges()。④分支能力：src/capabilities.ts 四档（read/read-write/full/minimal）→ agentCtx.tools.restrict({deny})（必须 agent scope 调，全局 ctx 调会抛 requires a scoped context），src/script-delegation.ts buildDispatchScript 把「本轮能力边界」写进分支首条消息，memory_dispatch 新增 capabilities 参数（默认 read-write）。⑤中枢软约定：supermemory:hub-role systemPrompt（order 901，currentInitiator/scope 判定，分支不注入；已在会话 prompt 生效可见），不摘工具。⑥前端改版：面板 8px 栅格/10px 圆角/tab 下划线/空状态插画/按钮分层；管理台左侧固定五段导航+卡片列表+760px 折叠+明暗双主题。闸门（中枢复跑）：tsc 双 0 错、core 6 / mechanism 38（修复后）/ webui 27 / client-sim OK、build 宿主 9 文件（含 hub-sessions chunk）+ client 87298 字符（89065 bytes）。已 plugin_manager 对 include:supermemory 禁用→启用重载，需刷新 http://127.0.0.1:62590；管理台端口每次重载会变，用 memory_ui 取新令牌 URL。",
			expectTextSha256: "888ee36ce351ab96b015df3354df04554ab8bc55a56f09236f40904a556b2c21",
			note: "合并 R18 完成条目与 R18 最终验收条目（验收细节并入）"
		},
		{
			memoryId: "mem-mwkysqcq-jbbgqm",
			collection: "branch",
			title: "R19：并行多分支、关联分支展示与一话题集多中枢",
			keywords: [
				"supermemory",
				"R19",
				"并行分支",
				"关联分支",
				"分支共享",
				"中枢"
			]
		},
		{
			memoryId: "mem-mwkytofa-m9t57p",
			collection: "branch",
			title: "R20：分支先干活、问题上交中枢、中枢一次提问",
			keywords: [
				"supermemory",
				"R20",
				"分支提问",
				"中枢汇总",
				"派发",
				"协作"
			]
		},
		{
			memoryId: "mem-mwm4s24n-bly8s9",
			collection: "gate",
			title: "R21：全量测试轮、7 处前端 bug 与能力 exit 127 根治",
			keywords: [
				"supermemory",
				"R21",
				"全量测试",
				"前端bug",
				"capability",
				"回归闸门"
			]
		},
		{
			memoryId: "mem-mwm3gz5g-1f715w",
			collection: "gate",
			title: "面板「加载失败」根因：客户端 listTools 声明缺 cwd",
			keywords: [
				"supermemory",
				"面板",
				"listTools",
				"arity",
				"远程方法",
				"回归闸门"
			]
		},
		{
			memoryId: "mem-mwm2i0r9-63205r",
			collection: "env",
			title: "git 同步：origin/HEAD 状态、提交历史与 GCM 推送凭据",
			keywords: [
				"supermemory",
				"git",
				"同步",
				"GCM凭据",
				"origin",
				"HEAD"
			],
			text: "仓库 F:\\10-SuperMemory 的 git 同步状态与推送路径（2026-11-18 核实）：远程 origin = http://<内网 Gitee>/<旧帐号名>/SuperMemory.git（内网 Gitee，主机可达 HTTP 200），本地 main 跟踪 origin/main。R15–R20 的改动已打包为提交 897a02357b85a4a1a1813af56d7287c43192c405（49 文件，+12235/−1324，信息 feat(rounds-15-20): 面板注册自愈 / 中枢 composer 与侧栏 / 记忆记录形态 / 分支问题上交）并已推送，origin/main 与该提交一致。此后 HEAD 更新为 60f0f02「feat(round-26): 工作区隔离 / 能力持续维护 / 分支会话重启保留」，与 origin/main 完全一致，工作区干净、无未跟踪文件。后续同步流程：git fetch origin → 若 origin/main 领先则 pull --rebase；有本地源码改动则 add/commit 后 GIT_TERMINAL_PROMPT=0 git push origin main。凭据：scripts/git-sync-push.sh 的 store 凭据方案已失效（~/.git-credentials 不存在，脚本必报 could not read Username for 'http://<内网 Gitee>'，退出码 1）；当前可用默认 GCM（helper=manager，Windows 凭据存储），若 GCM 也失效再找用户要凭据。仓库内另有 scripts/git-sync-push.mjs / .sh 同步脚本。",
			expectTextSha256: "866e5b78b5c14e59251250f58dbca3d8d15ece8120c9e290f3d5e451752ff2e2",
			note: "合并 git 凭据条目与仓库同步条目（897a02 提交、GCM 路径并入）"
		},
		{
			memoryId: "mem-mwm3msyt-1unad2",
			collection: "env",
			title: "内置 git-sync 能力 scope 从插件位置推导（v2）",
			keywords: [
				"supermemory",
				"builtin",
				"git-sync",
				"scope",
				"工作区隔离",
				"路径推导"
			]
		}
	],
	deletes: [
		{
			memoryId: "mem-mwm3hbj6-0vrci3",
			title: "写入结论性记忆（标题+标签+正文：根因、修复位置、验证结果、生效条件）",
			reason: "占位：复述写入规则、无任何结论内容",
			expectTextSha256: "a308c3fef1f89ba9f5d7636e7dffe54059156714786e2204fd300fc2df09118d"
		},
		{
			memoryId: "mem-mwm3nb8q-7fi9ub",
			title: "写结论性记忆",
			reason: "占位：正文仅 7 字「写结论性记忆」，无结论内容",
			expectTextSha256: "6a1495c9f844cb14353f5456884541b0d7a7757151932661e882f8239a3cf89e"
		},
		{
			memoryId: "mem-mwm3sim8-2b610a",
			title: "本任务是并行组 grp-mwm3q5gw-df0g7d 的一员：只负责这一个任务",
			reason: "派发包装文本（并行组说明），是过程消息不是结论",
			expectTextSha256: "f35228f63b1ee98868fa42076dea60d29a80e8337673cef913703f22a2018a33"
		},
		{
			memoryId: "mem-mwmbx5th-pzz88r",
			title: "本任务是并行组 grp-mwmbphig-uy8ihi 的一员：只负责这一个任务",
			reason: "派发包装文本（并行组说明），是过程消息不是结论",
			expectTextSha256: "26260a72b997bc09e95b93011eb81ba40c4e3c8bb161957509bd63202bd94779"
		},
		{
			memoryId: "mem-mwm4wh5d-w3fk69",
			title: "本消息是被中断任务的续跑（原派发 dsp-mwkyjskq-92lsyb，原分支 branch…",
			reason: "续跑包装文本（被中断任务说明），是过程消息不是结论",
			expectTextSha256: "c13b03c147f22696c094ece2af374c8fb64e1caa5115dc5c2d676dfb49fa0aeb"
		},
		{
			memoryId: "mem-mwmcpcf1-i5qgso",
			title: "本消息是被中断任务的续跑（原派发 dsp-mwmbphig-ks97ye，原分支 branch…",
			reason: "续跑包装文本（被中断任务说明），是过程消息不是结论",
			expectTextSha256: "4322554de1e6f7898ac9f00b9e06d18835b9a4ca9e7071ec6d020267de136009"
		},
		{
			memoryId: "mem-mwmc68di-ybrsaz",
			title: "先做集合匹配（标题/标签/正文相似度，分高/中/低三档），高相似直接复用该集合新增条目，回执注…",
			reason: "与 mem-mwmceuq0 近重复；后者表述更完整（「并在回执注明」），本条无独有信息",
			mergedInto: "mem-mwmceuq0-a8f89d",
			expectTextSha256: "2c236b8df4babdffea87c01e14a7eea0e5c824ec804a0f241e357897431cae16"
		},
		{
			memoryId: "mem-mwl4tso5-mlaney",
			title: "SuperMemory 仓库同步：sync 脚本凭据方案失效，改用 GCM 默认路径推送",
			reason: "已并入 git 同步条目：凭据失效原因、GCM 路径、退出码 1 事实全部保留",
			mergedInto: "mem-mwm2i0r9-63205r",
			expectTextSha256: "5ddc730840d161a0e1ce00965280694f16ea2c14e4186ddfd0ecb216c3978526"
		},
		{
			memoryId: "mem-mwl4v8sy-jbnr4d",
			title: "SuperMemory 仓库已同步云端：origin 为内网 Gitee，main↔origin",
			reason: "已并入 git 同步条目：897a02 提交（49 文件/+12235/−1324）与推送事实全部保留",
			mergedInto: "mem-mwm2i0r9-63205r",
			expectTextSha256: "ed9cae27b0c45832f3eeec0f744c33f0477192b4ec82c5549192dac56befae2b"
		},
		{
			memoryId: "mem-mwkx49qw-dbeb4j",
			title: "R18 最终验收：六项需求全部生效（含两处修复：branch 过滤、topicset 工具参数）",
			reason: "已并入 R18 完成条目：BRANCH_ID_PREFIX 修复、/api/state 复测、参数补齐根因全部保留",
			mergedInto: "mem-mwkwzlw2-wszibc",
			expectTextSha256: "5bbdbbf150a122f75ab46d14c2b06bebf2324ae836618e54244aef9033f42c5b"
		}
	],
	oldCollectionIds: [
		"mc-mwmcnchi-ri6xeg",
		"mc-mwmcnely-8v9uoe",
		"mc-mwmcner7-xo93br",
		"mc-mwmcnet9-mf0vgb",
		"mc-mwmcneuy-z7ladr",
		"mc-mwmcnevu-dbwfyz"
	],
	oldCollectionTitles: {
		"mc-mwmcnchi-ri6xeg": "supermemory 记忆",
		"mc-mwmcnely-8v9uoe": "r8 记忆",
		"mc-mwmcner7-xo93br": "写入 记忆",
		"mc-mwmcnet9-mf0vgb": "grp-mwm3q5gw-df0g7d 记忆",
		"mc-mwmcneuy-z7ladr": "dsp-mwkyjskq-92lsyb 记忆",
		"mc-mwmcnevu-dbwfyz": "key 记忆"
	}
};
function sha256(text) {
	return createHash("sha256").update(String(text ?? ""), "utf8").digest("hex");
}
function activeEntries(store, workspaceKey) {
	return [...store.memories.entries()].filter(([, row]) => row.workspaceKey === workspaceKey && row.status === "active");
}
function activeCollections(store, workspaceKey) {
	return collectionRows(store).filter(([, row]) => row.workspaceKey === workspaceKey && row.status !== "archived");
}
function workspaceCollection(store, workspaceKey, id) {
	if (!id) return void 0;
	const found = store.memoryCollections.get(id);
	return found && found.workspaceKey === workspaceKey ? [id, found] : void 0;
}
/** Current-state projection by collection title (empty collections included). */
function organizeState(store, workspaceKey) {
	const active = activeEntries(store, workspaceKey);
	const views = activeCollections(store, workspaceKey).map(([id, row]) => ({
		id,
		title: row.title,
		keywords: [...row.keywords ?? []],
		summary: row.summary ?? "",
		entryCount: 0
	}));
	const byId = new Map(views.map((view) => [view.id, view]));
	let uncollected = 0;
	let inactive = 0;
	const uncollectedRows = [];
	for (const [memoryId, memory] of active) {
		const collection = memory.collectionId ? byId.get(memory.collectionId) : void 0;
		if (!collection) {
			uncollected += 1;
			uncollectedRows.push({
				memoryId,
				title: memory.title ?? ""
			});
			continue;
		}
		collection.entryCount += 1;
	}
	for (const [, memory] of store.memories.entries()) if (memory.workspaceKey === workspaceKey && memory.status !== "active") inactive += 1;
	return {
		counts: {
			collections: views.length,
			entries: active.length,
			uncollected,
			emptyCollections: views.filter((view) => view.entryCount === 0).length,
			inactive
		},
		collections: views,
		uncollected: uncollectedRows
	};
}
/** A pre-R23 collection still carries the title the plan was authored against. */
function isRetiredCollection(plan, id, title) {
	const expected = plan.oldCollectionTitles?.[id];
	return expected === void 0 || expected === title;
}
function collectionBag(spec, workspaceKey) {
	return [spec.key, {
		workspaceKey,
		title: spec.title,
		keywords: spec.keywords,
		summary: spec.summary,
		status: "active",
		createdAt: 0,
		updatedAt: 0
	}];
}
/**
* Build the current-state plan. Pure over the store; no writes. Missing rows
* make the plan smaller (the pass remains safe if it is re-run after a partial
* failure), and changed bodies are moved to `conflicts`, not overwritten.
*/
function planMemoryOrganize(store, workspaceKey, plan = ORGANIZE_PLAN) {
	const state = organizeState(store, workspaceKey);
	const collections = activeCollections(store, workspaceKey);
	const present = [];
	const missing = [];
	const conflicts = [];
	for (const item of plan.entries) {
		const memory = store.memories.get(item.memoryId);
		if (!memory || memory.workspaceKey !== workspaceKey || memory.status !== "active") {
			missing.push(item);
			continue;
		}
		const satisfied = item.text !== void 0 ? memory.text === item.text : item.appendText !== void 0 && memory.text.includes(item.appendText.trim());
		if (item.expectTextSha256 && (item.text !== void 0 || item.appendText !== void 0) && !satisfied && sha256(memory.text) !== item.expectTextSha256) {
			conflicts.push({
				memoryId: item.memoryId,
				title: memory.title ?? "",
				action: "replace-text",
				reason: "正文与整理计划制定时不一致（可能被手动编辑），保留现状不覆盖"
			});
			present.push({
				...item,
				text: void 0,
				appendText: void 0
			});
			continue;
		}
		present.push(item);
	}
	const presentIds = new Set(present.map((item) => item.memoryId));
	const deletions = [];
	for (const item of plan.deletes) {
		const memory = store.memories.get(item.memoryId);
		if (!memory || memory.workspaceKey !== workspaceKey) continue;
		let willDelete = true;
		if (sha256(memory.text) !== item.expectTextSha256) {
			willDelete = false;
			const blockedReason = "正文与整理计划制定时不一致，保留该条";
			deletions.push({
				...item,
				willDelete,
				blockedReason
			});
			conflicts.push({
				memoryId: item.memoryId,
				title: memory.title ?? item.title,
				action: item.mergedInto ? "merge" : "delete",
				reason: "正文与整理计划制定时不一致，保留该条（不删除、不合并）"
			});
			continue;
		}
		deletions.push({
			...item,
			willDelete
		});
	}
	const deleteIds = new Set(plan.deletes.map((item) => item.memoryId));
	const unknown = [];
	for (const [memoryId, memory] of activeEntries(store, workspaceKey)) {
		if (presentIds.has(memoryId) || deleteIds.has(memoryId)) continue;
		unknown.push({
			memoryId,
			title: memory.title ?? "",
			text: memory.text,
			...memory.collectionId ? { collectionId: memory.collectionId } : {}
		});
	}
	const collectionSpecs = plan.collections.map((spec) => {
		const existing = collections.find(([, row]) => row.title.trim().toLowerCase() === spec.title.trim().toLowerCase());
		return {
			...spec,
			...existing ? { existingId: existing[0] } : {}
		};
	});
	const oldCollections = collections.filter(([id, row]) => plan.oldCollectionIds.includes(id) && isRetiredCollection(plan, id, row.title));
	const nothingToDo = present.length === 0 && deletions.length === 0 && oldCollections.length === 0;
	return {
		nothingToDo,
		...nothingToDo ? { reason: "当前工作区没有与整理计划匹配的记忆/集合（计划只针对本插件仓库工作区），未写任何数据。" } : {},
		before: state.counts,
		collections: collectionSpecs,
		present,
		missing,
		deletions,
		conflicts,
		unknown,
		oldCollections
	};
}
/** Default backup directory: next to the storage file, never in the repo. */
function defaultBackupDir() {
	const home = process.env.DSH_HOME || join(homedir(), ".dsh");
	return join(home, "storages", "supermemory-backups");
}
async function writeBackup(store, workspaceKey, plan, now, dir) {
	const memories = {};
	for (const [id, row] of store.memories.entries()) if (row.workspaceKey === workspaceKey) memories[id] = row;
	const collections = {};
	for (const [id, row] of store.memoryCollections.entries()) if (row.workspaceKey === workspaceKey) collections[id] = row;
	const stamp = new Date(now).toISOString().replace(/[:.]/g, "-");
	const path = join(dir, `organize-v1-${stamp}.json`);
	await mkdir(dir, { recursive: true });
	await writeFile(path, JSON.stringify({
		kind: "supermemory-memory-organize-backup",
		version: 1,
		workspaceKey,
		createdAt: now,
		note: "R23 整理前快照：只含 memories / memory_collections 两个受影响表，可直接手工回填。",
		planned: {
			collections: plan.collections.map((spec) => spec.title),
			mappings: plan.present.map((item) => ({
				memoryId: item.memoryId,
				title: item.title
			})),
			deletions: plan.deletions.map((item) => ({
				memoryId: item.memoryId,
				title: item.title,
				reason: item.reason
			}))
		},
		memories,
		memoryCollections: collections
	}, null, 2), "utf8");
	return path;
}
function newCollection(workspaceKey, spec, now) {
	return {
		workspaceKey,
		title: spec.title.slice(0, 48),
		keywords: spec.keywords,
		summary: spec.summary,
		status: "active",
		createdAt: now,
		updatedAt: now
	};
}
function sameTags(left, right) {
	return left.length === right.length && left.every((tag, index) => tag === right[index]);
}
function cloneStore(store) {
	const cloneRows = (rows) => new Map([...rows].map(([key, value]) => [key, JSON.parse(JSON.stringify(value))]));
	const memories = cloneRows(store.memories.entries());
	const collections = cloneRows(store.memoryCollections.entries());
	const meta = cloneRows(store.meta.entries());
	const tableOf = (rows) => ({
		get: (key) => rows.get(key),
		entries: () => rows.entries(),
		put: async (key, value) => {
			rows.set(key, value);
		},
		update: async (key, fn) => {
			rows.set(key, fn(rows.get(key)));
		},
		delete: async (key) => rows.delete(key)
	});
	return {
		memories: tableOf(memories),
		memoryCollections: tableOf(collections),
		meta: tableOf(meta)
	};
}
/**
* Dry-run the plan on a deep copy of the store: the exact same code path as
* apply, so the projection cannot drift from what apply would do. Nothing is
* written to the real store, no backup file is created and no marker is set.
*/
async function previewMemoryOrganize(store, workspaceKey, plan = ORGANIZE_PLAN) {
	return applyMemoryOrganize(store, workspaceKey, {
		plan,
		dryRun: true,
		ignoreMarker: true
	});
}
/**
* Apply the plan through the live store.
*
* Ordering: backup → collections → entry updates → unknown assignment →
* deletions (only after a merge keeper was written) → old collection cleanup →
* verification sweep → marker. A failure before the marker leaves a partial
* state that a re-run completes (the plan is rebuilt from current state).
*/
async function applyMemoryOrganize(store, workspaceKey, options = {}) {
	const now = options.now ?? Date.now();
	const planData = options.plan ?? ORGANIZE_PLAN;
	const logger = options.logger;
	const markerKey = organizeMarkerKey(workspaceKey);
	if (options.dryRun) store = cloneStore(store);
	if (!options.ignoreMarker && !options.dryRun) {
		const marker = store.meta.get(markerKey);
		if (marker && (marker.organizeVersion ?? 0) >= planData.version) {
			const state = organizeState(store, workspaceKey);
			return {
				status: "already-done",
				before: state.counts,
				after: state.counts,
				collections: state.collections,
				mappings: [],
				deletions: [],
				conflicts: [],
				unknownAssignments: [],
				...marker.organizeBackup ? { backupPath: marker.organizeBackup } : {},
				marker: true,
				reason: `整理标记已存在（v${marker.organizeVersion}），未重复执行。`
			};
		}
	}
	const planned = planMemoryOrganize(store, workspaceKey, planData);
	if (planned.nothingToDo) return {
		status: "nothing-to-do",
		before: planned.before,
		collections: organizeState(store, workspaceKey).collections,
		mappings: [],
		deletions: [],
		conflicts: planned.conflicts,
		unknownAssignments: [],
		...planned.reason ? { reason: planned.reason } : {}
	};
	const backupPath = options.dryRun ? void 0 : await writeBackup(store, workspaceKey, planned, now, options.backupDir ?? defaultBackupDir());
	const collectionIds = /* @__PURE__ */ new Map();
	for (const spec of planned.collections) {
		const existing = activeCollections(store, workspaceKey).find(([, row]) => row.title.trim().toLowerCase() === spec.title.trim().toLowerCase());
		if (existing) {
			collectionIds.set(spec.key, existing[0]);
			continue;
		}
		const id = newId("mc");
		await store.memoryCollections.put(id, newCollection(workspaceKey, spec, now));
		collectionIds.set(spec.key, id);
	}
	const collectionIdFor = (key) => collectionIds.get(key);
	const mappings = [];
	for (const item of planned.present) {
		const memory = store.memories.get(item.memoryId);
		if (!memory) continue;
		const collectionId = collectionIdFor(item.collection);
		if (!collectionId) continue;
		const fromTitle = workspaceCollection(store, workspaceKey, memory.collectionId)?.[1].title ?? "";
		const spec = planData.collections.find((row) => row.key === item.collection);
		const next = {
			...memory,
			title: item.title.slice(0, 48),
			keywords: item.keywords,
			collectionId,
			updatedAt: now
		};
		if (item.text !== void 0) next.text = item.text;
		else if (item.appendText !== void 0 && !memory.text.includes(item.appendText.trim())) next.text = `${memory.text}${item.appendText}`;
		const textChanged = next.text !== memory.text;
		const titleChanged = next.title !== (memory.title ?? "");
		const tagsChanged = !sameTags(memory.keywords ?? [], item.keywords);
		if (textChanged || titleChanged || tagsChanged || memory.collectionId !== collectionId) await updateMemoryVersioned(store, workspaceKey, item.memoryId, {
			title: next.title,
			text: next.text,
			tags: next.keywords,
			collectionId
		}, now);
		mappings.push({
			memoryId: item.memoryId,
			title: item.title,
			fromCollection: fromTitle,
			toCollection: spec?.title ?? item.collection,
			titleChanged,
			tagsChanged,
			textChanged,
			...item.note ? { note: item.note } : {}
		});
	}
	const unknownAssignments = [];
	let fallbackId;
	const ensureFallback = async () => {
		if (fallbackId) return fallbackId;
		const existing = activeCollections(store, workspaceKey).find(([, row]) => row.title.trim().toLowerCase() === ORGANIZE_FALLBACK.title.trim().toLowerCase());
		if (existing) {
			fallbackId = existing[0];
			return fallbackId;
		}
		const id = newId("mc");
		await store.memoryCollections.put(id, newCollection(workspaceKey, ORGANIZE_FALLBACK, now));
		fallbackId = id;
		return id;
	};
	const assignUnknown = async (row) => {
		const memory = store.memories.get(row.memoryId);
		if (!memory) return;
		const match = bestCollectionFor({
			title: row.title,
			keywords: memory.keywords ?? [],
			summary: row.text
		}, planData.collections.map((spec) => collectionBag(spec, workspaceKey)));
		let targetId;
		let targetTitle = ORGANIZE_FALLBACK.title;
		if (match && match.tier !== "low") {
			const key = planData.collections.find((spec) => spec.title === match.title)?.key;
			targetId = key ? collectionIdFor(key) : void 0;
			if (key && !targetId) targetId = await ensureFallback();
			if (key) targetTitle = match.title;
		}
		if (!targetId) {
			targetId = await ensureFallback();
			targetTitle = ORGANIZE_FALLBACK.title;
		}
		if (memory.collectionId !== targetId) await updateMemoryVersioned(store, workspaceKey, row.memoryId, { collectionId: targetId }, now);
		unknownAssignments.push({
			memoryId: row.memoryId,
			title: row.title,
			collection: targetTitle
		});
	};
	for (const row of planned.unknown) await assignUnknown(row);
	const deletionViews = [];
	for (const item of planned.deletions) {
		const view = { ...item };
		if (view.willDelete && item.mergedInto) {
			const keeper = store.memories.get(item.mergedInto);
			const expectedText = planData.entries.find((row) => row.memoryId === item.mergedInto)?.text;
			if (!(!!keeper && (expectedText === void 0 || keeper.text === expectedText))) {
				view.willDelete = false;
				view.blockedReason = "合并目标未写入合并正文，保留该条避免丢信息";
				planned.conflicts.push({
					memoryId: item.memoryId,
					title: item.title,
					action: "merge",
					reason: `合并目标 ${item.mergedInto} 未写入成功，保留本条避免丢信息`
				});
			}
		}
		if (view.willDelete) await store.memories.delete(item.memoryId);
		deletionViews.push(view);
	}
	for (const [memoryId, memory] of store.memories.entries()) {
		if (memory.workspaceKey !== workspaceKey) continue;
		const current = workspaceCollection(store, workspaceKey, memory.collectionId);
		const retired = current !== void 0 && planData.oldCollectionIds.includes(current[0]) && isRetiredCollection(planData, current[0], current[1].title);
		if (current && !retired) continue;
		await assignUnknown({
			memoryId,
			title: memory.title ?? "",
			text: memory.text,
			...memory.collectionId ? { collectionId: memory.collectionId } : {}
		});
	}
	for (const [id, row] of planned.oldCollections) {
		if ([...store.memories.entries()].some(([, memory]) => memory.workspaceKey === workspaceKey && memory.collectionId === id)) {
			planned.conflicts.push({
				memoryId: "",
				title: row.title,
				action: "delete",
				reason: `旧集合仍被条目引用，保留未删除（id ${id}）`
			});
			continue;
		}
		await store.memoryCollections.delete(id);
	}
	const after = organizeState(store, workspaceKey);
	if (!options.dryRun) await store.meta.put(markerKey, {
		organizeVersion: planData.version,
		organizeAppliedAt: now,
		organizeWorkspace: workspaceKey,
		organizeBackup: backupPath,
		organizeSummary: `${after.counts.collections} 个集合 / ${after.counts.entries} 条条目`
	});
	if (!options.dryRun) logger?.info(`supermemory: memory organize applied — ${mappings.length} entries mapped, ${deletionViews.filter((row) => row.willDelete).length} removed, ${after.counts.collections} collections; backup ${backupPath}`);
	return {
		status: options.dryRun ? "preview" : "applied",
		before: planned.before,
		after: after.counts,
		collections: after.collections,
		mappings,
		deletions: deletionViews,
		conflicts: planned.conflicts,
		unknownAssignments,
		...backupPath ? { backupPath } : {},
		marker: options.dryRun ? false : true
	};
}
/** Human-readable report for /memory-organize and the startup log. */
function renderMemoryOrganizeReport(result) {
	const lines = [`记忆整理（${result.status === "applied" ? "已执行并写库" : result.status === "already-done" ? "整理标记已存在，未重复执行" : result.status === "preview" ? "预演，未写库" : "无需整理"}）：`];
	if (result.reason) lines.push("- 说明：" + result.reason);
	const before = result.before;
	lines.push(`- 整理前：${before.collections} 个集合 / ${before.entries} 条条目 / 未归集 ${before.uncollected} / 空集合 ${before.emptyCollections} / 已停用 ${before.inactive}`);
	if (result.after) {
		const after = result.after;
		lines.push(`- 整理后：${after.collections} 个集合 / ${after.entries} 条条目 / 未归集 ${after.uncollected} / 空集合 ${after.emptyCollections}`);
	}
	if (result.collections.length > 0) {
		lines.push("- 集合与条目数：");
		for (const row of result.collections) lines.push(`  · ${row.title}（${row.entryCount} 条）`);
	}
	if (result.mappings.length > 0) {
		lines.push("- 归属调整：" + result.mappings.length + " 条");
		for (const row of result.mappings) {
			const changes = [];
			if (row.fromCollection !== row.toCollection) changes.push(`集合「${row.fromCollection || "未归集"}」→「${row.toCollection}」`);
			if (row.titleChanged) changes.push("标题已修正");
			if (row.tagsChanged) changes.push("标签已规范");
			if (row.textChanged) changes.push("正文已合并/补注");
			lines.push(`  · ${row.title}（${changes.join("；") || "已符合"}）${row.note ? " — " + row.note : ""}`);
		}
	}
	if (result.deletions.length > 0) {
		lines.push("- 删除/吸收清单：");
		for (const row of result.deletions) {
			const state = row.willDelete ? result.status === "preview" ? "将删除" : "已删除" : "保留：" + (row.blockedReason ?? "正文已变");
			lines.push(`  · 「${row.title}」— ${state}；${row.reason}${row.mergedInto ? "；并入 " + row.mergedInto : ""}`);
		}
	}
	if (result.unknownAssignments.length > 0) {
		lines.push("- 计划外条目（整理后新写入的）：");
		for (const row of result.unknownAssignments) lines.push(`  · ${row.title} → 「${row.collection}」`);
	}
	if (result.conflicts.length > 0) {
		lines.push("- 冲突（保持现状）：");
		for (const row of result.conflicts) lines.push(`  · ${row.title || row.memoryId}：${row.reason}`);
	}
	if (result.backupPath) lines.push("- 原始数据备份：" + result.backupPath);
	if (result.marker && result.status === "applied") lines.push("- 整理标记已写入 store.meta（重启不会重复执行）。");
	return lines.join("\n");
}
// src/commands.ts
/** Subcommand -> picker description (doubles as the `/memory-<name>` description). */
const SUBCOMMANDS = [
	["ui", "打开 SuperMemory 可视化管理台（返回带令牌链接，侧边栏 browser tab 可直接打开）"],
	["status", "SuperMemory 状态总览（工作区、活跃话题集、各类计数、维护游标）"],
	["topicsets", "列出当前工作区的话题集（标题/梗概/分支/默认模型）"],
	["switch", "显式激活/恢复话题集：/memory-switch <话题集名>；取消激活：/memory-switch off"],
	["new", "新建话题集：/memory-new <标题>"],
	["model", "话题集/分支模型管理：/memory-model <provider> <model> [effort]"],
	["tools", "固化能力管理：/memory-tools 列表；edit <id> <JSON> 修改；desc <id> <文本> 改简介；retire <id> 停用"],
	["reqs", "列出未完成需求"],
	["resume", "继续被中断的任务：/memory-resume 查看清单；/memory-resume <dispatchId...> 续跑（可多个）"],
	["wrap", "更新当前话题集梗概"],
	["scan", "扫描工作区，刷新项目文件地图"],
	["export", "导出 .supermemory-export.md 到工作区根目录"],
	["titles", "补正刷新被旧截断逻辑损坏的话题集/分支标题（dry-run 只预览不写库）"],
	["merge", "话题集合并治理：/memory-merge [dry-run|apply] [--rename <标题>]（默认 dry-run 不写库；--rename 只改「已有主集」簇的目标标题）"],
	["organize", "整理记忆集合：/memory-organize [preview|apply]（默认查看整理后状态；preview 只预演不写库）"],
	["doctor", "只读话题集体检：/memory-doctor（不写库、不合并、不改名、不归档；输出 findings/限制/建议人工动作）"],
	["help", "查看 /memory 命令族全部用法"]
];
/** Attach the /memory command family; returns the effect disposer. */
function attachCommands(ctx, deps) {
	const disposers = [];
	disposers.push(ctx.commands.register({
		name: "memory",
		description: "SuperMemory 命令族：ui 可视化管理台 · status 状态 · topicsets 话题集 · switch 显式激活/恢复（off 取消） · new 新建 · doctor 只读体检 · model 模型 · tools 固化能力 · reqs 需求 · resume 续跑中断任务 · wrap 梗概 · scan 扫描 · export 导出（每个子命令也可直接输 /memory-<名> 快速选择）",
		handler: async (invocation) => {
			const [sub, ...rest] = (invocation.rawInput ?? "").trim().split(/\s+/);
			return runMemory(deps, sub ?? "", rest.join(" ").trim(), invocation);
		}
	}));
	for (const [name, description] of SUBCOMMANDS) disposers.push(ctx.commands.register({
		name: `memory-${name}`,
		description,
		handler: async (invocation) => runMemory(deps, name, (invocation.rawInput ?? "").trim(), invocation)
	}));
	return () => {
		for (const dispose of disposers) dispose();
	};
}
/** The /memory command body, shared by the family command and every sibling. */
async function runMemory(deps, sub, arg, invocation) {
	const store = deps.store;
	if (!store) return {
		kind: "error",
		text: "SuperMemory 存储域未打开，记忆功能不可用。"
	};
	const agent = invocation.agent;
	const sessionId = String(agent?.id ?? "");
	const workspaceKey = deps.workspaceKeyOfCwd(agent?.session?.header?.cwd);
	switch (sub) {
		case "":
		case "status": return statusText(deps, sessionId, workspaceKey);
		case "titles": {
			const dryRun = /dry[-_ ]?run|预览|预演/i.test(arg);
			if (arg && !dryRun) return {
				kind: "error",
				text: "用法：/memory titles [dry-run]（dry-run 只预览不写库）"
			};
			return {
				kind: "success",
				text: renderTitlesMigrationReport(await migrateTruncatedTitles({
					ctx: deps.ctx,
					store,
					logger: deps.logger
				}, {
					dryRun,
					ignoreMarker: true
				}))
			};
		}
		case "merge": {
			const raw = arg.trim();
			let rename;
			let rest = raw;
			const flag = rest.match(/--rename(?:=|\s+)([\s\S]+)$/);
			if (flag) {
				rename = flag[1].trim();
				rest = rest.slice(0, flag.index).trim();
			}
			const apply = /^(apply|执行|应用)$/i.test(rest);
			const dryRun = !rest || /^(dry[-_ ]?run|预览|预演)$/i.test(rest);
			if (!apply && !dryRun) return {
				kind: "error",
				text: "用法：/memory merge [dry-run|apply] [--rename <标题>]（默认 dry-run 只预览不写库；apply 才写库；--rename 仅改「已有主集」簇的目标标题，存在多个已有主集簇时请分批或用管理台逐个改名）"
			};
			let result;
			try {
				result = await mergeTopicSets({
					ctx: deps.ctx,
					store,
					logger: deps.logger
				}, {
					dryRun,
					...rename === void 0 ? {} : { rename }
				});
			} catch (error) {
				return {
					kind: "error",
					text: String(error?.message ?? error).slice(0, 300)
				};
			}
			return {
				kind: "success",
				text: renderMergeReport(result)
			};
		}
		case "organize": {
			const mode = arg.trim().toLowerCase();
			if (mode === "preview" || mode === "dry-run" || mode === "预演") return {
				kind: "success",
				text: renderMemoryOrganizeReport(await previewMemoryOrganize(store, workspaceKey))
			};
			if (mode === "apply" || mode === "执行" || mode === "应用") return {
				kind: "success",
				text: renderMemoryOrganizeReport(await applyMemoryOrganize(store, workspaceKey, {
					ignoreMarker: true,
					logger: deps.logger
				}))
			};
			if (mode) return {
				kind: "error",
				text: "用法：/memory-organize [preview|apply]（默认查看当前集合状态；preview 只预演；apply 手动重跑并写库）"
			};
			return {
				kind: "success",
				text: renderMemoryOrganizeReport(await applyMemoryOrganize(store, workspaceKey, { logger: deps.logger }))
			};
		}
		case "help": return {
			kind: "success",
			text: HELP
		};
		case "topicsets": return topicsetsText(store, workspaceKey);
		case "switch": {
			if (!arg) return {
				kind: "error",
				text: "用法：/memory switch <话题集名>（规范化精确匹配；重名时只列候选不切换）或 /memory switch off（取消激活）。 未给出名称时不会改变当前激活集。"
			};
			const switched = await switchTopicSet(store, {
				sessionId,
				workspaceKey,
				name: arg
			}, {
				ctx: deps.ctx,
				logger: deps.logger
			});
			if (!switched.ok) return {
				kind: "error",
				text: switched.message
			};
			if (!switched.topicSetId) return {
				kind: "success",
				text: switched.message
			};
			const topicSet = getTopicSet(store, switched.topicSetId);
			return {
				kind: "success",
				text: switched.message + (topicSet ? "\n" + renderCard(topicSet) : "")
			};
		}
		case "doctor":
			if (arg) return {
				kind: "error",
				text: "用法：/memory doctor（只读；不接受 apply，存量治理请人工确认后使用 /memory merge 或面板）"
			};
			try {
				const { text } = topicSetDoctorForWorkspace(store, workspaceKey);
				return {
					kind: "success",
					text
				};
			} catch (error) {
				return {
					kind: "error",
					text: "话题集体检失败：" + String(error?.message ?? error).slice(0, 240)
				};
			}
		case "new": {
			if (!arg) return {
				kind: "error",
				text: "用法：/memory new <标题>"
			};
			const model = await askDefaultModel(deps.model, agent);
			const title = clipEllipsis(firstLine(arg), 60);
			const id = await createTopicSet(store, {
				workspaceKey,
				title,
				...model ? { defaultModel: model } : {}
			});
			try {
				await fillTopicShapeOnCreate({
					ctx: deps.ctx,
					store,
					logger: deps.logger
				}, id, "", {
					tags: true,
					summary: true
				});
			} catch (error) {
				deps.logger.warn("supermemory: topic-set shape generation skipped: " + String(error).slice(0, 160));
			}
			await setRouting(store, sessionId, {
				activeTopicSetId: id,
				driftCount: 0
			});
			noteTopicSetActivated({
				ctx: deps.ctx,
				store,
				logger: deps.logger
			}, id);
			const stored = getTopicSet(store, id);
			return {
				kind: "success",
				text: `已创建并激活话题集『${stored?.title ?? title}』${stored && stored.keywords.length ? `（标签：${stored.keywords.join("、")}）` : ""}${model ? `（默认模型 ${model.provider}/${model.model}）` : ""}`
			};
		}
		case "model": {
			if (!arg) {
				const active = getRouting(store, sessionId)?.activeTopicSetId;
				const topicSet = active ? getTopicSet(store, active) : void 0;
				const lines = topicSet?.defaultModel ? [`当前话题集默认模型：${topicSet.defaultModel.provider}/${topicSet.defaultModel.model}`] : ["当前话题集未设置默认模型（跟随分支创建时的选择）。"];
				for (const m of topicSet?.members ?? []) lines.push(`- ${m.title || m.sessionId}：${m.model ?? "默认"}${m.modelOverridden ? "（覆盖）" : ""}`);
				lines.push("用法：/memory model <provider> <model> [effort]（按话题集）或 /memory model branch <sessionId> <provider> <model>");
				return {
					kind: "success",
					text: lines.join("\n")
				};
			}
			const parts = arg.split(/\s+/);
			if (parts[0] === "branch" && parts.length >= 4) {
				const result = await applyModelSelection(deps.model, { branchSessionId: parts[1] }, {
					provider: parts[2],
					model: parts[3],
					...parts[4] ? { reasoningEffort: parts[4] } : {}
				});
				if (result.error) return {
					kind: "error",
					text: result.error
				};
				return result.applied ? {
					kind: "success",
					text: `已覆盖分支 ${parts[1]} 的模型为 ${parts[2]}/${parts[3]}${parts[4] ? "（思考强度 " + parts[4] + "）" : ""}${result.live ? "" : "（分支不在线，已记录，恢复后生效）"}`
				} : {
					kind: "error",
					text: "未找到该分支。"
				};
			}
			if (parts.length >= 2) {
				const active = getRouting(store, sessionId)?.activeTopicSetId;
				if (!active) return {
					kind: "error",
					text: "当前没有激活的话题集。"
				};
				const result = await applyModelSelection(deps.model, { topicSetId: active }, {
					provider: parts[0],
					model: parts[1],
					...parts[2] ? { reasoningEffort: parts[2] } : {}
				});
				if (result.error) return {
					kind: "error",
					text: result.error
				};
				return {
					kind: "success",
					text: `已设置默认模型 ${parts[0]}/${parts[1]}${parts[2] ? "（思考强度 " + parts[2] + "）" : ""}${result.live ? "（已应用到在线分支）" : ""}`
				};
			}
			return {
				kind: "error",
				text: "用法：/memory model <provider> <model> [effort]"
			};
		}
		case "tools": return toolsCommand(deps, arg);
		case "reqs": {
			const open = [];
			for (const [, record] of store.requirements.entries()) if (record.workspaceKey === workspaceKey && record.status === "open") open.push(`- ${record.text}`);
			return {
				kind: "success",
				text: open.length ? `未完成需求：\n${open.join("\n")}` : "（暂无未完成需求）"
			};
		}
		case "scan": {
			const { scanWorkspace, filemapEntries } = await import("./filemap-21agYmwN.js").then((n) => n.n);
			const cwd = agent?.session?.header?.cwd;
			if (!cwd) return {
				kind: "error",
				text: "无法确定当前工作区。"
			};
			const result = await scanWorkspace(store, cwd);
			const total = filemapEntries(store, workspaceKey).length;
			return {
				kind: "success",
				text: `项目地图扫描完成：扫描 ${result.scanned} 个文件，新增 ${result.added}，失效/更新 ${result.stale}，当前共 ${total} 条。`
			};
		}
		case "export": {
			const { writeFileSync } = await import("node:fs");
			const { buildExport } = await import("./export-DGZrbPry.js").then((n) => n.n);
			const active = getRouting(store, sessionId)?.activeTopicSetId;
			const result = buildExport(store, workspaceKey, active);
			const target = `${cwdFor(agent)}/.supermemory-export.md`;
			writeFileSync(target, result.text, "utf8");
			return {
				kind: "success",
				text: `已导出到 ${target}（${result.memories} 条记忆、${result.requirements} 条需求、${result.files} 个文件条目）。`
			};
		}
		case "ui": {
			const { getWebui } = await import("./webui-QTkJJfPk.js").then((n) => n.n);
			const webui = getWebui();
			if (!webui?.enabled) return {
				kind: "error",
				text: "Web 管理台未启用（ui.enabled=false）。"
			};
			return {
				kind: "success",
				text: `记忆管理台：\n${webui.url(sessionId, workspaceKey)}\n\n直接点击链接，或粘贴进侧边栏 browser tab（管理台与 GUI 不同源，侧边栏可正常嵌入；系统浏览器也可）。令牌仅本次运行有效；宿主重启后请重新执行 /memory ui。`
			};
		}
		case "resume": {
			const ids = arg ? arg.split(/\s+/).map((row) => row.trim()).filter(Boolean) : [];
			if (ids.length === 0) return {
				kind: "success",
				text: renderInterruptedList(listInterruptedDispatches(store, { workspaceKey }))
			};
			const lines = [];
			for (const id of ids) {
				const row = await resumeDispatch({
					ctx: deps.ctx,
					store,
					logger: deps.logger
				}, id, { exec: { agent } });
				lines.push((row.status === "resumed" ? "✅ " : "❌ ") + row.dispatchId + "：" + row.message);
			}
			return {
				kind: "success",
				text: lines.join("\n")
			};
		}
		case "wrap": {
			const active = getRouting(store, sessionId)?.activeTopicSetId;
			if (!active) return {
				kind: "error",
				text: "当前没有激活的话题集。"
			};
			const topicSet = getTopicSet(store, active);
			if (!topicSet) return {
				kind: "error",
				text: "话题集不存在。"
			};
			const bits = [];
			if (topicSet.summary) bits.push(topicSet.summary);
			for (const [, episode] of store.episodes.entries()) if (episode.topicSetId === active && episode.summary) bits.push(clipMarked(episode.summary, 120));
			const summary = clipMarked(bits.slice(-6).join(" / "), 500);
			await updateTopicSetSummary(store, active, summary || topicSet.summary);
			return {
				kind: "success",
				text: `已更新话题集梗概：\n${summary || "（暂无素材）"}`
			};
		}
		default: return {
			kind: "error",
			text: `未知子命令 /memory ${sub}；可用：${HELP}`
		};
	}
}
const HELP = "status 状态总览 · topicsets 话题集列表 · switch <名> 显式激活（off 取消激活） · new <标题> 新建 · doctor 只读体检 · model 模型管理 · tools 能力（知识面 + 执行面） · reqs 需求 · resume 续跑中断任务 · wrap 更新梗概 · scan/export（P2） · ui 可视化管理台（Plan A）\nmerge：存量话题集合并治理（相似簇→主集，源集 archived 不删）。/memory-merge 预览清单（dry-run 不写库）；/memory-merge apply 执行；\n  --rename <标题>：同时把「已有主集」簇的目标集改名（dry-run 预览即最终形态；存在多个已有主集簇时请分批或用管理台）。\norganize：记忆集合整理（集合重排 / 合并近重复 / 清理占位）。/memory-organize 查看整理后状态；/memory-organize preview 预演不写库；apply 手动重跑；启动时已标记守卫自动执行一次。\nresume：被中断的任务（插件重载/关闭或 DSH 退出导致，分支会话已保留）。/memory-resume 查看清单；/memory-resume <dispatchId...> 续跑指定任务（优先续接原分支会话）。\n快捷方式：每个子命令都是独立命令，输入 /memory 后可在列表里直接选择（如 /memory-ui、/memory-status、/memory-topicsets）；也可用 /memory <子命令> <参数>。";
/** R6/R50: /memory tools — list / edit / describe / enable / retire capabilities. */
async function toolsCommand(deps, arg) {
	const store = deps.store;
	if (!store) return {
		kind: "error",
		text: "SuperMemory 存储域未打开，记忆功能不可用。"
	};
	const { SupermemoryPanelService } = await import("./panel-B3CdEnwO.js").then((n) => n.n);
	const service = new SupermemoryPanelService(store, deps.ctx);
	const [verb, ...rest] = arg.split(/\s+/);
	const target = rest.join(" ").trim();
	if (!verb) {
		const rows = service.listTools();
		if (rows.length === 0) return {
			kind: "success",
			text: "（暂无能力；R50 起自动路径只生成待接受的知识提案。用 memory_toolize register 登记能力，或 accept 接受提案）"
		};
		return {
			kind: "success",
			text: [
				"能力（知识面 + 执行面，可编辑）：",
				...rows.map((row) => [
					`- ${row.name}（${row.status}${row.live ? "" : "，未注册"}，执行 ${row.useCount} 次 / 加载 ${row.loadCount ?? 0} 次，转化率 ${row.loadsToRuns ?? 0}）`,
					`  简介：${row.description || "（无）"}`,
					row.entry ? `  入口：${row.entry}${row.dryRunArg ? `（默认预演 ${row.dryRunArg}）` : ""}` : "  入口：（仅知识）",
					row.entryDraft ? `  入口草稿（未验证）：${row.entryDraft}` : "",
					`  知识面：${row.skillPath || "（无）"}`,
					`  id=${row.id}`
				].filter(Boolean).join("\n")),
				"",
				"编辑：/memory tools edit <id> {\"description\":\"…\",\"body\":\"…\"}",
				"改简介：/memory tools desc <id> <文本> · 停用：/memory tools retire <id>"
			].join("\n")
		};
	}
	if (verb === "desc") {
		const [id, ...textParts] = target.split(/\s+/);
		const text = textParts.join(" ").trim();
		if (!id || !text) return {
			kind: "error",
			text: "用法：/memory tools desc <id> <简介文本>"
		};
		const result = await service.editTool(id, { description: text });
		return result.status === "ok" ? {
			kind: "success",
			text: result.message
		} : {
			kind: "error",
			text: result.message
		};
	}
	if (verb === "retire") {
		if (!target) return {
			kind: "error",
			text: "用法：/memory tools retire <id>"
		};
		const result = await service.editTool(target.trim(), { status: "retired" });
		return result.status === "ok" ? {
			kind: "success",
			text: result.message
		} : {
			kind: "error",
			text: result.message
		};
	}
	if (verb === "edit") {
		const space = target.indexOf(" ");
		if (space <= 0) return {
			kind: "error",
			text: "用法：/memory tools edit <id> <JSON 补丁>"
		};
		const id = target.slice(0, space);
		const raw = target.slice(space + 1).trim();
		let patch;
		try {
			patch = JSON.parse(raw);
		} catch {
			return {
				kind: "error",
				text: "JSON 补丁解析失败。"
			};
		}
		const result = await service.editTool(id, patch);
		return result.status === "ok" ? {
			kind: "success",
			text: result.message
		} : {
			kind: "error",
			text: result.message
		};
	}
	return {
		kind: "error",
		text: `未知操作 /memory tools ${verb}；可用：（无参）列表 · edit <id> <JSON> · desc <id> <文本> · retire <id>`
	};
}
function statusText(deps, sessionId, workspaceKey) {
	const store = deps.store;
	let memories = 0;
	let ownMemories = 0;
	let episodes = 0;
	let requirements = 0;
	let signals = 0;
	for (const [, record] of store.memories.entries()) {
		memories++;
		if (record.workspaceKey === workspaceKey && record.status === "active") ownMemories++;
	}
	episodes = store.episodes.size;
	for (const [, record] of store.requirements.entries()) if (record.workspaceKey === workspaceKey && record.status === "open") requirements++;
	for (const [, record] of store.signals.entries()) if (record.workspaceKey === workspaceKey) signals++;
	const hot = store.hotcache.get(sessionId);
	const cursor = hot?.lastMaintainedSeq !== void 0 ? String(hot.lastMaintainedSeq) : "无";
	const active = getRouting(store, sessionId)?.activeTopicSetId;
	const topicSet = active ? getTopicSet(store, active) : void 0;
	const suspension = stickySuspension(store, sessionId);
	const activeLine = topicSet ? topicSet.title + (suspension.suspended ? `（连续低相关 ${suspension.driftCount} 轮已挂起：暂停注入与派发继承；/memory switch ${topicSet.title} 可恢复）` : "") : "（未激活）";
	return {
		kind: "success",
		text: [
			"SuperMemory 状态",
			`- 工作区：${workspaceKey}`,
			`- 活跃话题集：${activeLine}`,
			`- 事实记忆：${ownMemories} 条（全库 ${memories} 条）`,
			`- 归档梗概：${episodes} 条`,
			`- 未完成需求：${requirements} 条`,
			`- 重复模式信号：${signals} 个`,
			`- 本会话维护游标：${cursor}`
		].join("\n")
	};
}
/** The session cwd of a command invocation, for file-targeting commands. */
function cwdFor(agent) {
	return agent?.session?.header?.cwd ?? process.cwd();
}
function topicsetsText(store, workspaceKey) {
	const list = listTopicSets(store, workspaceKey);
	if (list.length === 0) return {
		kind: "success",
		text: "（当前工作区暂无话题集；发送消息时将按需询问新建）"
	};
	return {
		kind: "success",
		text: list.map(([id, t]) => {
			const branches = t.members.map((m) => `${m.title || m.sessionId.slice(0, 8)}(${m.status})`).join("、") || "无分支";
			return `- ${t.title}${t.defaultModel ? ` [${t.defaultModel.provider}/${t.defaultModel.model}]` : ""}\n  ${t.summary || "（暂无梗概）"}\n  分支：${branches}\n  id=${id}`;
		}).join("\n")
	};
}
// src/maintenance.ts
const BUFFER_CAP = 50;
/** In-memory debounce counter for the rolling topic-set summary. */
const summaryTurns = /* @__PURE__ */ new Map();
/** Attach the maintenance loop; returns the effect disposer. */
function attachMaintenance(ctx, store, config, logger) {
	if (!store || !config.enabled) return () => {};
	const activeStore = store;
	const collectionPolicy = collectionWritePolicy(config.collectionProfile);
	const buffers = /* @__PURE__ */ new Map();
	const cursors = /* @__PURE__ */ new Map();
	const queue = [];
	let pumping = false;
	let disposed = false;
	for (const [sessionId, entry] of activeStore.hotcache.entries()) if (entry.lastMaintainedSeq !== void 0) cursors.set(sessionId, entry.lastMaintainedSeq);
	const bufferFor = (sessionId) => {
		let buffer = buffers.get(sessionId);
		if (!buffer) {
			buffer = [];
			buffers.set(sessionId, buffer);
		}
		return buffer;
	};
	const off = ctx.on("session/event", (session, event) => {
		if (disposed) return;
		const sessionId = String(session.id);
		if (event.type !== "user/message" && event.type !== "turn/end") return;
		if (event.type === "user/message") {
			const message = event.data;
			if (message.source?.kind !== "user") return;
			const text = textOfMessage(message);
			if (!text) return;
			const buffer = bufferFor(sessionId);
			buffer.push({
				seq: event.seq,
				text
			});
			if (buffer.length > BUFFER_CAP) buffer.splice(0, buffer.length - BUFFER_CAP);
			return;
		}
		if (event.type === "turn/end") {
			queue.push({
				sessionId,
				seq: event.seq
			});
			pump();
		}
	});
	async function pump() {
		if (pumping) return;
		pumping = true;
		try {
			while (!disposed && queue.length > 0) {
				const task = queue.shift();
				try {
					await process(task);
				} catch (error) {
					logger.warn(`supermemory: maintenance task failed (${task.sessionId}@${task.seq}): ${String(error)}`);
				}
			}
		} finally {
			pumping = false;
		}
	}
	async function process(task) {
		const cursor = cursors.get(task.sessionId) ?? -1;
		let users = (buffers.get(task.sessionId) ?? []).filter((u) => u.seq > cursor);
		let workspaceKey;
		const liveCwd = ctx.sessions.get(task.sessionId)?.header?.cwd;
		if (liveCwd) workspaceKey = workspaceKeyOf(liveCwd);
		if (users.length === 0 || workspaceKey === void 0) {
			const cold = await coldRead(task.sessionId, cursor, task.seq);
			if (cold) {
				if (users.length === 0) users = cold.users;
				workspaceKey ??= cold.workspaceKey;
			} else if (users.length === 0 || workspaceKey === void 0) {
				logger.warn(`supermemory: cold read failed for ${task.sessionId}@${task.seq}; cursor kept at ${cursor}`);
				return;
			}
		}
		if (workspaceKey === void 0 || users.length === 0) {
			cursors.set(task.sessionId, task.seq);
			await persistCursor(task.sessionId, task.seq);
			return;
		}
		const now = Date.now();
		const createdIds = [];
		const reqIds = [];
		for (const user of users) {
			for (const fact of extractFacts(user.text)) {
				const memoryId = await rememberFact(activeStore, workspaceKey, fact.text, fact.keywords, task.sessionId, user.seq, now, {
					ctx,
					logger
				}, collectionPolicy);
				if (memoryId) {
					createdIds.push(memoryId);
					countSignal(activeStore, workspaceKey, fact.keywords[0] ?? fact.text.slice(0, 12), fact.text, now);
				}
			}
			const reqTexts = extractRequirements(user.text);
			if (reqTexts.length > 0) {
				const created = await rememberRequirements(activeStore, workspaceKey, reqTexts, task.sessionId, user.seq, now);
				reqIds.push(...created);
			}
		}
		buffers.set(task.sessionId, []);
		cursors.set(task.sessionId, task.seq);
		await persistCursor(task.sessionId, task.seq, createdIds);
		rollSummary(activeStore, task.sessionId, config.summaryEveryTurns, logger);
		if (createdIds.length > 0 || reqIds.length > 0) logger.info(`supermemory: +${createdIds.length} memories, +${reqIds.length} requirements from ${task.sessionId}@${task.seq}`);
		const taskText = users.map((user) => user.text).filter(Boolean).join("\n").slice(0, 2e3);
		await countSequenceSignal(activeStore, ctx, task.sessionId, workspaceKey, cursor, task.seq, config, logger, taskText, now);
	}
	async function persistCursor(sessionId, seq, createdIds = []) {
		const recentRelevant = activeStore.hotcache.get(sessionId)?.recentRelevant ?? {
			episodes: [],
			reqIds: [],
			memoryIds: [],
			toolNames: []
		};
		const memoryIds = [...createdIds, ...recentRelevant.memoryIds].slice(0, 10);
		await activeStore.hotcache.put(sessionId, {
			recentRelevant: {
				...recentRelevant,
				memoryIds
			},
			lastMaintainedSeq: seq,
			updatedAt: Date.now()
		});
	}
	/** Cold-read one session's durable log through the persistence seam. */
	async function coldRead(sessionId, afterSeq, untilSeq) {
		let handle;
		try {
			handle = await ctx.sessionPersistence.open(sessionId, "read");
			const { events } = await handle.read(afterSeq + 1);
			const users = [];
			const turnEndSeqs = [];
			for (const event of events) {
				if (event.seq > untilSeq) break;
				if (event.type === "user/message") {
					const message = event.data;
					if (message.source?.kind !== "user") continue;
					const text = textOfMessage(message);
					if (text) users.push({
						seq: event.seq,
						text
					});
				} else if (event.type === "turn/end") turnEndSeqs.push(event.seq);
			}
			return {
				users,
				turnEndSeqs,
				workspaceKey: handle.header?.cwd ? workspaceKeyOf(handle.header.cwd) : void 0
			};
		} catch {
			return;
		} finally {
			handle?.close?.();
		}
	}
	(async () => {
		for (const [sessionId, cursor] of [...cursors]) try {
			const cold = await coldRead(sessionId, cursor, Number.MAX_SAFE_INTEGER);
			if (!cold || cold.users.length === 0) continue;
			const missed = cold.turnEndSeqs.filter((seq) => seq > cursor);
			if (missed.length === 0) continue;
			logger.info(`supermemory: reconciling ${missed.length} missed turn(s) for ${sessionId}`);
			for (const seq of missed) queue.push({
				sessionId,
				seq
			});
			pump();
		} catch (error) {
			logger.warn(`supermemory: reconciliation failed for ${sessionId}: ${String(error)}`);
		}
	})();
	return () => {
		disposed = true;
		off();
	};
}
/** Plain text of one message's content blocks. */
function textOfMessage(message) {
	return (message.content ?? []).map((block) => block.type === "text" ? String(block.text ?? "") : "").filter(Boolean).join("\n");
}
/**
* Decide what the rolling summary would do, WITHOUT writing anything.
*
* D3/D7: the roll is skipped when the activation is suspended by drift, when
* the target set is archived/missing, and — in every other case — because
* appending user utterances to the shared summary is disabled. A dead set or a
* drifted activation must never be written to, and a healthy one keeps its
* existing summary. Existing summaries are NOT rewritten in bulk (no silent
* migration): cleaning historical pollution is the opt-in doctor's job.
*/
function planTopicSetSummaryRoll(input) {
	const topicSetId = input.activeTopicSetId;
	if (!topicSetId) return {
		write: false,
		reason: "no-active-topic-set"
	};
	const topicSet = input.topicSet;
	if (!topicSet) return {
		write: false,
		reason: "topic-set-missing",
		topicSetId
	};
	const keepSummary = String(topicSet.summary ?? "");
	if (topicSet.status !== "active") return {
		write: false,
		reason: "topic-set-archived",
		topicSetId,
		keepSummary
	};
	const driftTurns = Math.max(1, Math.trunc(Number(input.driftTurns) || 3));
	if (Math.max(0, Math.trunc(Number(input.driftCount) || 0)) >= driftTurns) return {
		write: false,
		reason: "sticky-suspended",
		topicSetId,
		keepSummary
	};
	return {
		write: false,
		reason: "user-text-append-disabled",
		topicSetId,
		keepSummary
	};
}
/**
* §2.1 (4): rolling topic-set summary, debounced by an in-memory turn counter
* (a remount restarts the count — acceptable for a debounce; the durable state
* is the summary itself).
*
* The legacy rule appended 60 characters of the user's own utterance to the old
* summary and clipped the result to 300: those words leaked into the retrieval
* index, the write happened even mid-drift, and once the cap was reached it
* changed nothing while logging success. None of that happens now: the plan is
* write-free, the old summary is kept, and the skip is reported with its reason.
*/
function rollSummary(store, sessionId, everyNTurns, logger) {
	const count = (summaryTurns.get(sessionId) ?? 0) + 1;
	summaryTurns.set(sessionId, count);
	if (count % Math.max(1, everyNTurns) !== 0) return;
	const routing = store.routing.get(sessionId);
	const activeId = routing?.activeTopicSetId;
	const topicSet = activeId ? store.topicsets.get(activeId) : void 0;
	const plan = planTopicSetSummaryRoll({
		...activeId ? { activeTopicSetId: activeId } : {},
		topicSet,
		driftCount: routing?.driftCount
	});
	logger.info("supermemory: topic-set summary kept as-is (" + plan.reason + ")" + (plan.topicSetId ? " for " + plan.topicSetId : "") + " — 用户原话不再拼进共享摘要，旧摘要保留");
}
/**
* One turn's tool sequence feeds the tool-ization pipeline: R48's task signature
* (a repeated TASK becomes a skill) plus, only when the legacy autoComposite
* switch is on, a PENDING proposal for a sequence that names a business object.
* R49: nothing here registers a composite — memory_toolize accept is the only
* sequence entrance.
*/
/** Parse one recorded arguments value (events may carry a JSON string). */
function parseArgs(value) {
	if (typeof value === "string") try {
		const parsed = JSON.parse(value);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
	return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
async function countSequenceSignal(store, ctx, sessionId, workspaceKey, afterSeq, untilSeq, config, logger, taskText, now = Date.now()) {
	const tools = [];
	const args = [];
	const successes = [];
	const callIndex = /* @__PURE__ */ new Map();
	try {
		const handle = await ctx.sessionPersistence.open(sessionId, "read");
		try {
			const { events } = await handle.read(afterSeq + 1);
			for (const event of events) {
				if (event.seq > untilSeq) break;
				if (event.type === "tool/call") {
					const data = event.data;
					if (!data.name) continue;
					const index = tools.length;
					tools.push(data.name);
					args.push(parseArgs(data.arguments));
					successes.push(false);
					if (typeof data.callId === "string") callIndex.set(data.callId, index);
					continue;
				}
				if (event.type === "tool/result") {
					const data = event.data;
					const callId = data.message?.callId;
					if (typeof callId !== "string") continue;
					const index = callIndex.get(callId);
					if (index === void 0) continue;
					successes[index] = data.message?.isError !== true;
				}
			}
		} finally {
			await handle.close();
		}
	} catch {
		return;
	}
	if (tools.length < 2) return;
	const { recordTurnSequences, recycleIdleCapabilities } = await import("./toolize-B-rQJE_2.js");
	const toolize = {
		enabled: config.autoToolize,
		autoSkill: config.autoSkill,
		threshold: config.signalsThreshold,
		cooldownMs: config.toolizeCooldownMs,
		maxActive: config.toolizeMax,
		minSteps: config.toolizeMinSteps,
		minDistinctTools: config.toolizeMinDistinctTools,
		nearMissHint: config.nearMissHint,
		recycleIdleDays: config.recycleIdleToolDays,
		skillMinSessions: config.skillMinSessions,
		skillRecencyDays: config.skillRecencyDays
	};
	await recordTurnSequences(ctx, store, workspaceKey, tools, args, toolize, logger, void 0, {
		sessionId,
		...taskText ? { task: taskText } : {},
		successes: successes.slice(0, tools.length),
		now
	});
	await recycleIdleCapabilities(ctx, store, toolize, logger);
}
/** Write one fact, skipping exact duplicates within the workspace. */ async function rememberFact(store, workspaceKey, text, keywords, sourceSessionId, sourceSeq, now, deps, write = collectionWritePolicy(void 0)) {
	const normalized = text.trim().toLowerCase();
	for (const [, record] of store.memories.entries()) if (record.workspaceKey === workspaceKey && record.status === "active" && record.text.trim().toLowerCase() === normalized) return;
	const title = deriveTitle(text);
	const tags = mergeTags([], keywords);
	const assignment = await resolveCollectionForEntry(store, workspaceKey, {
		title,
		keywords: tags,
		text
	}, {
		now,
		deps,
		...write
	});
	if ("error" in assignment) return void 0;
	const memoryId = await createMemoryVersioned(store, workspaceKey, {
		title,
		text,
		tags,
		...assignment.collectionId ? { collectionId: assignment.collectionId } : {},
		sourceSessionId,
		sourceSeq
	}, now);
	if (assignment.collectionId) await touchCollection(store, assignment.collectionId, now);
	return memoryId;
}
/** Increment the repeated-pattern counter (P3 tool-ization input). */
function countSignal(store, workspaceKey, pattern, example, now) {
	if (!pattern) return;
	const signalKey = `ws/${workspaceKey}/${pattern}`;
	const existing = store.signals.get(signalKey);
	const signal = existing ? {
		...existing,
		count: existing.count + 1,
		lastSeen: now,
		examples: [...existing.examples, example].slice(-5)
	} : {
		workspaceKey,
		pattern,
		count: 1,
		lastSeen: now,
		examples: [example],
		sequence: [],
		samples: []
	};
	store.signals.put(signalKey, signal).catch(() => {});
}
// src/activity.ts
/** Text content of one tool result (success and failure both carry content). */
function contentText$1(result) {
	const blocks = result.content ?? [];
	const parts = [];
	for (const block of blocks) if (block.type === "text" && block.text) parts.push(String(block.text));
	return parts.join("\n").slice(0, 2e3);
}
/** Parsed arguments of one execution (host may already have parsed them). */
function argsOf(value) {
	if (typeof value === "string") try {
		const parsed = JSON.parse(value);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
	return value && typeof value === "object" ? value : {};
}
/** Attach the tool-activity listener; returns the effect disposer. */
function attachToolActivity(ctx, store, tracker, config, logger) {
	if (!store) return () => {};
	const activeStore = store;
	const memoryCap = 400;
	return ctx.on("tools/post-execute", async (exec, result, next) => {
		let decision;
		try {
			decision = await next();
		} catch (error) {
			logger.warn("supermemory: tool post-execute next() failed: " + String(error));
			throw error;
		}
		try {
			const execution = exec;
			const name = String(execution.name ?? "");
			if (!name) return decision;
			if (execution.parent !== void 0) return decision;
			const sessionId = String(execution.agent?.id ?? "");
			if (!sessionId) return decision;
			const workspaceKey = workspaceKeyOf(execution.agent?.session?.header?.cwd);
			const observation = {
				name,
				args: argsOf(execution.arguments),
				text: contentText$1(result),
				isError: Boolean(result.isError)
			};
			tracker.observe(sessionId, observation, config.repeat, activeStore.memories.entries(), memoryCap);
			if (name === "skill") {
				const loaded = typeof observation.args.name === "string" ? observation.args.name : "";
				if (loaded.startsWith("sm-")) try {
					const { bumpCapabilityLoad } = await import("./capability-aPnHSeq2.js").then((n) => n.t);
					await bumpCapabilityLoad(activeStore, workspaceKey, loaded);
				} catch {}
			}
			return decision;
		} catch (error) {
			logger.warn("supermemory: tool activity skipped: " + String(error).slice(0, 200));
			return decision;
		}
	});
}
// src/inrequest.ts
/**
* In-request recall (requirement A): repeat recall while ONE user request runs.
*
* Host event surface (verified against @deepseek-ai/dsh-agent and
* @deepseek-ai/dsh-tools 0.2.2-rc.3 sources under _dsh_src):
*
* - agent/pre-step is a per-STEP waterfall: dsh-agent-loop agent.ts#preStep runs
*   for every model step of a turn and receives the claimed inbox messages. An
*   enter decision carries messages, the ONLY place where a plugin may append
*   model-visible, durably logged content. A tool-continuation step claims no
*   user message, which is why the old guard (inject only when a user-source
*   message exists) produced exactly one card per request.
* - agent/request is deprecated and documented as unable to mutate messages.
* - systemPrompt sections are assembled BEFORE the pre-step waterfall and must be
*   pure/synchronous (no recall I/O); runtimeContext is a read-only projection.
* - tools/pre-execute only allows/denies/cancels/asks: PreToolDecision has no
*   context field, so it cannot carry a card (the old composite hint wrote
*   additionalContexts there and was silently dropped). tools/post-execute DOES
*   accept additionalContexts for the next request; tools/result is an isolated
*   observer whose failures are contained.
* => the per-step pre-step waterfall is the single safe injection point.
*
* This module is host-free (pure functions plus an in-memory tracker) so the
* smoke scripts can exercise it under Node type stripping.
* @module supermemory/inrequest
*/
const MAX_SESSIONS = 128;
const MAX_RECENT = 8;
const TOOL_TEXT_CAP = 1200;
const PATH_PATTERN = /[A-Za-z]:[\\/][^\s;)\]]{2,}|(?:\.{0,2}\/)[\w.\-]+(?:\/[\w.\-]+)+/g;
const ERROR_PATTERN = /(^|[^A-Za-z])(error|exception|failed|failure|fatal|ENOENT|EACCES|EPERM|TypeError|ReferenceError|SyntaxError)([^A-Za-z]|)|错误|失败|异常|报错/i;
/** Clamp one string to a character budget (never throws). */
function clampText(text, cap) {
	if (typeof text !== "string") return "";
	if (text.length <= cap) return text;
	return text.slice(0, cap);
}
/** Start a fresh request state (history may be carried over from a prior turn). */
function newState(turn, step, query, history) {
	return {
		turn,
		step,
		lastRecallStep: step,
		toolCalls: 0,
		cards: 0,
		chars: 0,
		injectedIds: /* @__PURE__ */ new Set(),
		baseQuery: clampText(query, 2e3),
		toolText: "",
		recent: [],
		seenPaths: /* @__PURE__ */ new Set(),
		bestOverlap: 0,
		hot: false,
		hinted: /* @__PURE__ */ new Set(),
		injectedHistory: new Map(history ?? [])
	};
}
/** File-path-looking tokens in one tool output (Windows and POSIX forms). */
function extractPaths(text) {
	if (!text) return [];
	const found = text.match(PATH_PATTERN);
	if (!found) return [];
	return [...new Set(found)].slice(0, 12);
}
/** Cheap error heuristic over a tool output. */
function looksLikeError(text) {
	if (!text) return false;
	return ERROR_PATTERN.test(text);
}
/**
* Best keyword overlap between one observation and the workspace memories.
* Counts DISTINCT query tokens hitting one memory and caps the scan, so a huge
* store can never turn one tool result into a hot spot for the hub.
*/
function memoryOverlap(text, memories, cap) {
	const tokens = new Set(tokenize(clampText(text, 800)));
	if (tokens.size === 0) return 0;
	const wanted = /* @__PURE__ */ new Set();
	for (const token of tokens) {
		if (token.length < 2) continue;
		wanted.add(token);
		if (wanted.size >= 60) break;
	}
	let best = 0;
	let checked = 0;
	for (const entry of memories) {
		const memory = entry[1];
		if (memory.status !== "active") continue;
		checked += 1;
		if (checked > cap) break;
		const hay = new Set(tokenize(memory.text + " " + memory.keywords.join(" ")));
		let hits = 0;
		for (const token of wanted) if (hay.has(token)) hits += 1;
		if (hits > best) best = hits;
	}
	return best;
}
/**
* Record one tool result in the request state and decide whether it carried a
* high-signal change. Conservative by design: a bare new path is routine (an
* agent touches many files); it becomes hot only together with a real keyword
* overlap, and an overlap only counts when it clearly rises.
*/
function observe(state, observation, config, memories, memoryCap) {
	state.toolCalls += 1;
	state.recent.push({
		name: observation.name,
		args: observation.args,
		text: clampText(observation.text, 600),
		isError: observation.isError
	});
	if (state.recent.length > MAX_RECENT) state.recent.splice(0, state.recent.length - MAX_RECENT);
	state.toolText = clampText((state.toolText + "\n" + observation.text).trim(), TOOL_TEXT_CAP);
	if (!config.hotSignal) return;
	if (observation.isError || looksLikeError(observation.text)) {
		state.hot = true;
		return;
	}
	const newPaths = extractPaths(observation.text).filter((path) => !state.seenPaths.has(path));
	for (const path of newPaths) state.seenPaths.add(path);
	const overlap = memoryOverlap(observation.text, memories, memoryCap);
	if (newPaths.length > 0 && overlap >= 3) state.hot = true;
	if (overlap >= state.bestOverlap + 2 && overlap >= 4) state.hot = true;
	if (overlap > state.bestOverlap) state.bestOverlap = overlap;
}
/** Why (if at all) this step should inject another card. */
function triggerOf(state, step, config) {
	state.step = step;
	if (!config.enabled) return void 0;
	const every = Math.max(1, Math.floor(config.everySteps || 3));
	if (state.toolCalls >= every) return "tools";
	if (config.hotSignal && state.hot) return "hot";
}
/** Whether the per-request card budget still allows one more card. */
function canInjectCard(state, config) {
	if (!config.enabled) return false;
	if (state.cards >= Math.max(1, Math.floor(config.maxCardsPerRequest || 1))) return false;
	if (state.chars >= Math.max(200, Math.floor(config.maxCharsPerRequest || 6e3))) return false;
	return true;
}
/** Remaining per-request character budget for one more card. */
function remainingChars(state, config) {
	return Math.max(0, Math.floor(config.maxCharsPerRequest || 6e3) - state.chars);
}
/**
* Structured query for the layered planner: intent and tool evidence are kept
* separate so a long stdout cannot become the user's intent (Q10).
*/
function buildRetrievalQuery(state) {
	return {
		intent: clampText(state.baseQuery, 2e3).trim(),
		evidence: extractToolEvidence(state.toolText, 600)
	};
}
/**
* Drop memories already injected in this request (dedupe) and cross-turn
* duplicates with the SAME content fingerprint. A changed body is allowed
* again (the conclusion moved on); the same old text is not.
*/
function freshItems(items, state, config) {
	if (!config.dedupe) return items;
	return items.filter((item) => {
		if (state.injectedIds.has(item.memoryId)) return false;
		const previous = state.injectedHistory.get(item.memoryId);
		if (!previous) return true;
		return previous.fingerprint !== hashText(String(item.text ?? "").toLowerCase(), 8);
	});
}
/** Record an injected card: budgets + same-request and cross-turn history. */
function commitCard(state, step, items, chars) {
	state.lastRecallStep = step;
	state.toolCalls = 0;
	state.hot = false;
	state.cards += 1;
	state.chars += chars;
	for (const item of items) {
		state.injectedIds.add(item.memoryId);
		const fingerprint = hashText(String(item.text ?? "").toLowerCase(), 8);
		const previous = state.injectedHistory.get(item.memoryId);
		state.injectedHistory.set(item.memoryId, {
			fingerprint,
			count: (previous?.count ?? 0) + 1,
			lastTurn: state.turn,
			lastAt: Date.now()
		});
	}
}
/** Record a scan that produced no card, so the next trigger needs fresh calls. */
function commitScan(state, step) {
	state.lastRecallStep = step;
	state.toolCalls = 0;
	state.hot = false;
}
/** Rank this workspace's active memories against one query (same rules as P0). */
function recallScoped(store, workspaceKey, query, options) {
	const own = [];
	for (const entry of store.memories.entries()) {
		const record = entry[1];
		if (record.workspaceKey === workspaceKey && record.status === "active") own.push(entry);
	}
	return recallMemories(own, query, options);
}
/**
* The later-in-request card: a clearly distinct header plus the composite catalog.
*
* R47 需求②: like the opening card, this one is budget-aware and degrades by
* PRIORITY — header first, then memory records whole (title/tags whole), then
* the catalog block, then clipped bodies, and only then dropped records with a
* counted note. A catalog that would force a body clip is dropped whole
* instead (mixing a capability hint into a card whose memory text had to be
* cut is the wrong trade). `options.budget` omitted = legacy unbounded
* rendering, so existing callers keep their contract.
*/
function renderRepeatCard(items, style, catalog, options = {}) {
	const head = style === "plain" ? [injectionTitle("memoryRepeat")] : [injectionTitle("memoryRepeat"), "执行过程中出现了此前未注入的相关记忆，仅供参考；与当前指令冲突时以当前指令为准。"];
	const budget = options.budget && options.budget > 0 ? Math.floor(options.budget) : 0;
	if (!budget) {
		if (items.length === 0 && !catalog) return "";
		const lines = items.map((item, index) => index + 1 + ". " + renderRecordLine({
			title: item.title,
			text: item.text,
			tags: item.keywords
		}));
		return [
			...head,
			...lines,
			...catalog ? [catalog] : []
		].join("\n");
	}
	if (items.length === 0 && !catalog) return "";
	const minimal = [injectionTitle("memoryRepeat")];
	if (budget - (charCount(minimal[0]) + 1) < 116) {
		head.length = 0;
		head.push(...minimal);
	}
	const headCost = head.reduce((sum, line) => sum + charCount(line) + 1, 0);
	if (items.length === 0) {
		const room = budget - headCost - 1;
		if (charCount(catalog) <= room) return [...head, catalog].join("\n");
		return [...head, clipWithNote(catalog, Math.max(32, room), "")].join("\n");
	}
	const catalogCost = catalog ? charCount(catalog) + 1 : 0;
	const build = (reserve, withCatalog, withHint = true) => {
		let remaining = budget - headCost - reserve - (withCatalog ? catalogCost : 0);
		const lines = [];
		let dropped = 0;
		let cut = false;
		for (const [index, item] of items.entries()) {
			const prefix = `${index + 1}. `;
			const tail = item.keywords.length > 0 ? ` ｜标签: ${item.keywords.join("、")}` : "";
			const title = item.title && item.title !== item.text.trim() ? `【${item.title}】` : "";
			const overhead = charCount(prefix) + charCount(title) + charCount(tail) + 1;
			const whole = `${prefix}${title}${item.text}${tail}`;
			const wholeCost = charCount(whole) + 1;
			if (wholeCost <= remaining) {
				lines.push(whole);
				remaining -= wholeCost;
				continue;
			}
			const bodyShare = remaining - overhead;
			if (bodyShare >= 64) {
				cut = true;
				const line = `${prefix}${title}${clipWithNote(item.text, bodyShare, item.title ? `复取：memory_recall 「${item.title}」` : void 0)}${tail}`;
				lines.push(line);
				remaining -= charCount(line) + 1;
				if (remaining <= 0) {
					dropped += items.length - index - 1;
					break;
				}
				continue;
			}
			cut = true;
			dropped += 1;
		}
		const note = dropNote(dropped, withHint ? options.hint : void 0);
		return {
			text: [
				...head,
				...lines,
				...withCatalog && catalog ? [catalog] : [],
				...note ? [note] : []
			].join("\n"),
			note,
			cut,
			count: dropped
		};
	};
	let useCatalog = Boolean(catalog);
	let pass = build(0, useCatalog);
	if (useCatalog && pass.cut) {
		useCatalog = false;
		pass = build(0, false);
	}
	for (let attempt = 0; attempt < 3 && pass.note; attempt += 1) {
		if (charCount(pass.text) <= budget) break;
		pass = build(charCount(pass.note) + 1, useCatalog);
	}
	if (charCount(pass.text) > budget && pass.count > 0) {
		pass = build(charCount(dropNote(pass.count)) + 1, useCatalog, false);
		if (charCount(pass.text) > budget) return "";
	}
	return pass.text;
}
/** Create a tracker bounded to MAX_SESSIONS live requests (LRU on touch). */
function createTracker() {
	const states = /* @__PURE__ */ new Map();
	const touch = (sessionId, state) => {
		states.delete(sessionId);
		states.set(sessionId, state);
		while (states.size > MAX_SESSIONS) {
			const oldest = states.keys().next();
			if (oldest.done) break;
			states.delete(oldest.value);
		}
	};
	return {
		begin(sessionId, turn, step, query) {
			const state = newState(turn, step, query, states.get(sessionId)?.injectedHistory);
			touch(sessionId, state);
			return state;
		},
		ensure(sessionId, turn, step) {
			const existing = states.get(sessionId);
			if (existing && existing.turn === turn) return existing;
			const state = newState(turn, step, "", existing?.injectedHistory);
			touch(sessionId, state);
			return state;
		},
		get(sessionId) {
			return states.get(sessionId);
		},
		recentInjected(sessionId) {
			return new Map(states.get(sessionId)?.injectedHistory ?? []);
		},
		observe(sessionId, observation, config, memories, memoryCap) {
			const state = states.get(sessionId);
			if (!state) return;
			observe(state, observation, config, memories, memoryCap);
		},
		hasHinted(sessionId, name) {
			return states.get(sessionId)?.hinted.has(name) ?? false;
		},
		markHinted(sessionId, name) {
			const state = states.get(sessionId);
			if (state) state.hinted.add(name);
		}
	};
}
// src/rerank-model.ts
/** One rerank answer, validated by retrieval-plan.parseRerankAnswer. */
const RERANK_SYSTEM_PROMPT = [
	"你是记忆检索的相关性评审。只输出一个 JSON 对象，不要代码围栏、不要解释。",
	"格式：{\"scores\":[{\"id\":\"候选 id\",\"relevance\":0,\"reason\":\"一句理由（≤40字）\"}]}",
	"规则：",
	"- id 必须来自给定候选，不能编造；",
	"- relevance 是 0–3 的整数：0=与查询无关，1=弱相关，2=相关，3=直接命中；",
	"- 只评估给定候选，不要新增候选、不要输出候选之外的内容。"
].join("\n");
/**
* The user half of the prompt: ONLY the whitelisted fields of the request.
* Exported for the smoke tests (privacy guard: no body unless sendBody).
*/
function buildRerankUserPrompt(request) {
	const lines = ["查询：" + String(request.query ?? "").slice(0, 200), "候选："];
	for (const item of request.items.slice(0, 16)) {
		const parts = ["id=" + item.id, "标题=" + String(item.title ?? "")];
		if (item.tags.length > 0) parts.push("标签=" + item.tags.join("、"));
		if (item.collection) parts.push("集合=" + item.collection);
		if (item.body) parts.push("正文摘要=" + String(item.body).slice(0, 200));
		lines.push("- " + parts.join(" ｜"));
	}
	return lines.join("\n");
}
/**
* Build the model-backed runner for conditional rerank.
*
* Returns undefined when no context is available: the planner then records
* 'unavailable' and keeps the L1 rule order — it never fabricates verdicts and
* never falls back to injecting weak candidates. This factory does NOT enable
* rerank; the policy (default enabled=false, shadow=true) stays authoritative.
*/
function createModelRerankRunner(deps = {}) {
	if (!deps.ctx) return void 0;
	const ctx = deps.ctx;
	return async (request) => {
		if (!request || !Array.isArray(request.items) || request.items.length === 0) return void 0;
		return await askLlmJson({
			ctx,
			...deps.logger ? { logger: deps.logger } : {},
			...deps.sessionId ? { sessionId: deps.sessionId } : {}
		}, {
			system: RERANK_SYSTEM_PROMPT,
			user: buildRerankUserPrompt(request),
			maxTokens: Math.max(120, Math.min(1200, Number(deps.maxTokens) || 500)),
			...deps.timeoutMs && deps.timeoutMs > 0 ? { timeoutMs: deps.timeoutMs } : {}
		});
	};
}
// src/prestep.ts
/** Plain text of one message's content blocks. */
function textOf(message) {
	return (message.content ?? []).map((block) => block.type === "text" ? String(block.text ?? "") : "").filter(Boolean).join("\n");
}
/** Options shared by the opening recall and every repeat recall (legacy path). */
function recallOptions(config) {
	return {
		limit: config.maxItems,
		minScore: config.minScore,
		halfLifeDays: config.halfLifeDays,
		now: Date.now()
	};
}
/**
* R47: the re-fetch clue carried by every omission note. The user's own words
* are the best memory_recall query, so the note quotes a short, cleaned slice.
*/
function clipQueryHint(userText) {
	const clean = String(userText ?? "").replace(/\s+/g, " ").trim();
	return "「" + (clipAtBoundary(clean, 24) || clean.slice(0, 24)) + "」";
}
function relevance01(value) {
	if (!(value > 0)) return 0;
	return value / (value + 10);
}
/** Budget-aware card assembly for the balanced/strict path (shared budget). */
function pickBudgets(input) {
	const allocations = allocateSharedBudget(input.totalTokens, [
		{
			key: "memory",
			demand: input.memoryDemand,
			relevance: input.memoryRelevance
		},
		{
			key: "branch",
			demand: input.branchDemand,
			relevance: .25
		},
		{
			key: "capability",
			demand: input.capabilityDemand,
			relevance: input.capabilityRelevance
		},
		{
			key: "topic",
			demand: input.topicDemand,
			relevance: input.topicRelevance
		}
	]);
	return {
		memory: allocations.get("memory") ?? 0,
		branch: allocations.get("branch") ?? 0,
		capability: allocations.get("capability") ?? 0,
		topic: allocations.get("topic") ?? 0
	};
}
/** Attach the recall-injecting pre-step listener. Returns the effect disposer. */
function attachPreStep(ctx, store, config, logger) {
	if (!store || !config.enabled) return () => {};
	const activeStore = store;
	const rerankCache = config.rerankPolicy.enabled ? createRerankCache() : void 0;
	let createMessage;
	const ensureFactory = async () => {
		if (!createMessage) createMessage = (await loadHostModule("@deepseek-ai/dsh-llm")).createUserMessage;
		return createMessage;
	};
	const build = async (text, kind) => {
		return (await ensureFactory())({
			content: [{
				type: "text",
				text
			}],
			source: injectionSource(kind, { form: "recall" })
		});
	};
	const buildNotice = async (text, kind) => {
		return (await ensureFactory())({
			content: [{
				type: "text",
				text
			}],
			source: injectionSource(kind)
		});
	};
	/**
	* R63: the rerank runner for THIS session. undefined when rerank is disabled
	* (default) or the host exposes no model — in both cases planRecall records
	* 'unavailable' and keeps the L1 order instead of inventing scores.
	*/
	const rerankRunnerFor = (sessionId) => config.rerankPolicy.enabled ? createModelRerankRunner({
		ctx,
		logger,
		...sessionId ? { sessionId } : {},
		timeoutMs: config.rerankPolicy.timeoutMs
	}) : void 0;
	return ctx.on("agent/pre-step", async (payload, next) => {
		let decision;
		try {
			decision = await next();
		} catch (error) {
			logger.warn("supermemory: pre-step next() failed: " + String(error));
			throw error;
		}
		if (decision.kind !== "enter") return decision;
		const agent = payload.agent;
		const sessionId = String(agent?.id ?? "");
		const workspaceKey = workspaceKeyOf(agent?.session?.header?.cwd);
		const turn = Number(payload.turn) || 0;
		const step = Number(payload.step) || 0;
		try {
			const messages = decision.messages ?? [];
			const userText = messages.filter((message) => message.source?.kind === "user").map(textOf).filter(Boolean).join("\n").slice(0, 2e3);
			if (userText) {
				const state = config.tracker.begin(sessionId, turn, step, userText);
				const rerankRunner = rerankRunnerFor(sessionId);
				const isHub = isHubSession(activeStore, agent);
				let topicPlan;
				if (config.topic.enabled && isHub) {
					const request = {
						sessionId,
						turn,
						step,
						entry: "prestep",
						query: userText,
						pool: listTopicSets(activeStore, workspaceKey).map(([id, topicSet]) => ({
							id,
							title: topicSet.title,
							summary: topicSet.summary,
							keywords: topicSet.keywords,
							status: topicSet.status,
							workspaceKey: topicSet.workspaceKey,
							lastActiveAt: topicSet.lastActiveAt,
							...topicSet.defaultModel ? { defaultModel: topicSet.defaultModel } : {},
							members: topicSet.members
						})),
						workspaceKey,
						mode: config.topic.mode,
						driftTurns: config.topic.driftTurns,
						...config.topic.maxTokens !== void 0 ? { maxCardTokens: config.topic.maxTokens } : {}
					};
					try {
						topicPlan = config.topicTurn ? (await config.topicTurn.resolve(request)).plan : (await resolveTopicTurnOnce({
							store: activeStore,
							ctx,
							logger: {
								warn: (msg) => logger.warn(msg),
								info: (msg) => logger.info?.(msg)
							},
							mode: config.topic.mode,
							driftTurns: config.topic.driftTurns,
							shadow: config.topic.shadow,
							...config.topic.maxTokens !== void 0 ? { maxCardTokens: config.topic.maxTokens } : {}
						}, request)).plan;
					} catch (error) {
						logger.warn("supermemory: topic plan skipped: " + String(error).slice(0, 160));
					}
				}
				const topicSets = (topicPlan ? autoTopicCandidateItems(topicPlan) : []).map((item) => ({
					id: item.topicSetId,
					title: item.title,
					tags: [],
					score: item.normalized
				}));
				const recallHint = "复取：memory_recall " + clipQueryHint(userText);
				const recentIds = [...state.injectedHistory.keys()];
				if (config.profile === "legacy" && config.shadow) try {
					const comparison = await shadowCompare(activeStore, workspaceKey, userText, {
						scenario: "prestep",
						limit: config.maxItems,
						halfLifeDays: config.halfLifeDays,
						now: Date.now(),
						recentIds,
						rerankPolicy: config.rerankPolicy
					});
					logger.info?.("supermemory: recall shadow " + renderDiagnosticLine(comparison.balanced.diagnostics));
				} catch (error) {
					logger.warn("supermemory: recall shadow skipped: " + String(error).slice(0, 160));
				}
				let branchesCard = "";
				let branchRows = [];
				let branchSections = [];
				if (isHub) try {
					branchSections = topicSets.slice(0, 2).map((set) => ({
						title: set.title,
						rows: listTopicSetBranches(activeStore, set.id, 4)
					})).filter((section) => section.rows.length > 0);
					branchRows = listHubBranches(activeStore, sessionId);
					branchesCard = renderHubBranchesCard(branchRows, {
						now: Date.now(),
						...branchSections.length > 0 ? { topicSets: branchSections } : {}
					});
				} catch (error) {
					logger.warn("supermemory: hub branch card skipped: " + String(error).slice(0, 160));
				}
				let capabilityCard = "";
				let capabilityRowsForCard = [];
				let capabilityRelevance = 0;
				if (config.capabilityIndex.enabled) try {
					const role = resolveRole(activeStore, agent);
					if (role.role === "hub" || role.role === "branch") {
						capabilityRowsForCard = (workspaceKey ? capabilityRows(activeStore, workspaceKey) : []).map((entry) => ({
							name: entry.record.name,
							title: entry.record.title,
							description: entry.record.description,
							...entry.record.scope ? { scope: entry.record.scope } : {},
							...entry.record.scope ? { whenToUse: "在 " + entry.record.scope + " 内遇到「" + entry.record.title + "」类任务时加载。" } : {},
							entry: entry.record.entry,
							runnable: entry.record.runnable,
							entryDraft: entry.record.entryDraft,
							entryVerified: entry.record.entryVerified,
							enabled: entry.record.enabled,
							kind: entry.record.kind,
							status: entry.row.status,
							loadCount: entry.record.loadCount,
							runCount: entry.record.runCount,
							...entry.record.lastUsedAt !== void 0 ? { lastUsedAt: entry.record.lastUsedAt } : {}
						}));
						capabilityRowsForCard = sortCapabilityIndexRows(capabilityRowsForCard, userText);
						capabilityRelevance = Math.min(1, (capabilityRowsForCard[0] ? capabilityIndexRelevance(capabilityRowsForCard[0], userText) : 0) / 12);
					}
				} catch (error) {
					logger.warn("supermemory: capability index card skipped: " + String(error).slice(0, 160));
				}
				const renderCapability = (budget) => capabilityRowsForCard.length === 0 ? "" : renderCapabilityIndex(capabilityRowsForCard, {
					maxItems: config.capabilityIndex.maxItems,
					budget,
					query: userText
				}).text;
				const capabilityFull = renderCapability(Math.max(config.capabilityIndex.maxChars, config.maxChars));
				const topicCard = topicPlan;
				const topicCardAllowed = topicCard !== void 0 && topicCard.card.injected && topicCard.decision.kind !== "none" && topicCard.decision.kind !== "reuse" && topicCard.decision.kind !== "create-new" && (topicCard.decision.kind === "inject-active" || topicCard.decision.kind === "activate-explicit" || config.topic.hint);
				const topicProbe = topicCardAllowed && topicCard ? topicCard.card.text : "";
				const topicDemand = estimateTokens(topicProbe);
				const topicRelevance = topicPlan ? topicPlan.decision.kind === "inject-active" || topicPlan.decision.kind === "activate-explicit" ? .6 : topicPlan.items[0]?.normalized ?? 0 : 0;
				const rebuildTopicCard = (granted) => {
					if (!topicPlan || !topicCardAllowed) return "";
					const card = rerenderTopicCard(topicPlan, granted, config.maxChars, config.topic.maxTokens);
					if (!card.injected) return "";
					return card.kind === "active" ? card.text + "\n" + TOPIC_ACTIVE_CARD_NOTE : card.text;
				};
				let card = "";
				let topicCardText = "";
				let injectedItems = [];
				if (config.profile === "legacy") {
					const items = recallScoped(activeStore, workspaceKey, userText, recallOptions(config));
					injectedItems = items;
					card = renderRecallCard(items, config.injectStyle, topicSets, {
						budget: config.maxChars,
						hint: recallHint
					});
				} else {
					const plan = await planRecall(activeStore, workspaceKey, userText, {
						profile: config.profile,
						scenario: "prestep",
						limit: config.maxItems,
						halfLifeDays: config.halfLifeDays,
						now: Date.now(),
						recentIds,
						rerankPolicy: config.rerankPolicy,
						...rerankRunner ? { rerankRunner } : {},
						...rerankRunner && rerankCache ? { rerankCache } : {}
					});
					logger.info?.("supermemory: recall diag " + renderDiagnosticLine(plan.diagnostics));
					injectedItems = plan.items;
					const memoryFull = plan.items.length > 0 ? renderRecallCard(plan.items, config.injectStyle, topicSets) : "";
					const budgets = pickBudgets({
						totalTokens: config.maxChars,
						memoryDemand: estimateTokens(memoryFull),
						branchDemand: estimateTokens(branchesCard),
						capabilityDemand: estimateTokens(capabilityFull),
						topicDemand,
						memoryRelevance: plan.items[0] ? relevance01(plan.items[0].score) : 0,
						capabilityRelevance,
						topicRelevance
					});
					topicCardText = rebuildTopicCard(budgets.topic);
					if (memoryFull && budgets.memory >= 160) card = renderRecallCard(plan.items, config.injectStyle, topicSets, {
						budget: budgets.memory,
						hint: recallHint
					});
					if (!card && plan.items.length > 0) logger.info?.("supermemory: recall card skipped (budget) " + renderDiagnosticLine(plan.diagnostics));
					if (branchesCard) {
						if (budgets.branch < 120) branchesCard = "";
						else if (charCount(branchesCard) > budgets.branch) {
							const maxItems = Math.max(1, Math.min(8, Math.floor(budgets.branch / 110)));
							branchesCard = renderHubBranchesCard(branchRows, {
								now: Date.now(),
								maxItems,
								...branchSections.length > 0 ? { topicSets: branchSections } : {}
							});
							if (charCount(branchesCard) > budgets.branch) branchesCard = "";
						}
					}
					let capabilityBudget = budgets.capability;
					if (!card) capabilityBudget += budgets.memory;
					capabilityCard = capabilityBudget >= 160 ? renderCapability(capabilityBudget) : "";
					if (plan.decision.abstained && plan.decision.reason.startsWith("query-")) {
						branchesCard = "";
						capabilityCard = "";
					}
				}
				if (config.profile === "legacy") {
					capabilityCard = capabilityRowsForCard.length > 0 ? renderCapabilityIndex(capabilityRowsForCard, {
						maxItems: config.capabilityIndex.maxItems,
						budget: Math.min(config.capabilityIndex.maxChars, config.maxChars),
						query: userText
					}).text : "";
					if (config.topic.mode === "legacy") topicCardText = topicProbe;
					else if (topicProbe) {
						const used = estimateTokens(card) + estimateTokens(branchesCard) + estimateTokens(capabilityCard);
						topicCardText = rebuildTopicCard(Math.max(0, config.maxChars - used));
					}
				}
				if (!card && !branchesCard && !capabilityCard && !topicCardText) return decision;
				const appended = [];
				const topicKind = topicPlan?.decision.kind === "inject-active" || topicPlan?.decision.kind === "activate-explicit" ? "topic" : "topicCandidate";
				if (topicCardText && topicKind === "topic") appended.push(await buildNotice(topicCardText, "topic"));
				if (card) {
					const message = await build(card, "memory");
					commitCard(state, step, injectedItems, charCount(card));
					appended.push(message);
				}
				if (branchesCard) appended.push(await buildNotice(branchesCard, "branch"));
				if (capabilityCard) appended.push(await buildNotice(capabilityCard, "capability"));
				if (topicCardText && topicKind === "topicCandidate") appended.push(await buildNotice(topicCardText, "topicCandidate"));
				const totalChars = charCount(card) + charCount(branchesCard) + charCount(capabilityCard) + charCount(topicCardText);
				logger.info?.("supermemory: prestep cards chars=" + totalChars + " tokens≈" + estimateTokens(card + branchesCard + capabilityCard + topicCardText));
				return {
					...decision,
					messages: [...messages, ...appended]
				};
			}
			if (!config.repeat.enabled) return decision;
			const state = config.tracker.ensure(sessionId, turn, step);
			if (!canInjectCard(state, config.repeat)) return decision;
			if (!triggerOf(state, step, config.repeat)) return decision;
			if (config.profile === "legacy") {
				const query = buildRetrievalQuery(state).intent;
				if (!query) {
					commitScan(state, step);
					return decision;
				}
				const items = freshItems(recallScoped(activeStore, workspaceKey, query, recallOptions(config)), state, config.repeat);
				const text = renderRepeatCard(items, config.injectStyle, "", {
					budget: Math.min(config.maxChars, remainingChars(state, config.repeat)),
					hint: "复取：memory_recall " + clipQueryHint(query)
				});
				if (!text || items.length === 0) {
					commitScan(state, step);
					return decision;
				}
				const message = await build(text, "memoryRepeat");
				commitCard(state, step, items, charCount(text));
				return {
					...decision,
					messages: [...messages, message]
				};
			}
			const retrievalQuery = buildRetrievalQuery(state);
			if (!retrievalQuery.intent && !retrievalQuery.evidence) {
				commitScan(state, step);
				return decision;
			}
			const repeatRerankRunner = rerankRunnerFor(sessionId);
			const budget = Math.min(config.maxChars, remainingChars(state, config.repeat));
			const plan = await planRecall(activeStore, workspaceKey, retrievalQuery.intent, {
				profile: config.profile,
				scenario: "prestep",
				limit: config.maxItems,
				halfLifeDays: config.halfLifeDays,
				now: Date.now(),
				budgetTokens: budget,
				excludeIds: state.injectedIds,
				recentIds: [...state.injectedHistory.keys()],
				evidence: retrievalQuery.evidence,
				evidenceWeight: .35,
				rerankPolicy: config.rerankPolicy,
				...repeatRerankRunner ? { rerankRunner: repeatRerankRunner } : {},
				...repeatRerankRunner && rerankCache ? { rerankCache } : {}
			});
			logger.info?.("supermemory: recall repeat diag " + renderDiagnosticLine(plan.diagnostics));
			const items = plan.items;
			const repeatBudget = Math.min(config.maxChars, remainingChars(state, config.repeat));
			if (repeatBudget <= 0) {
				commitScan(state, step);
				return decision;
			}
			const text = renderRepeatCard(items, config.injectStyle, "", {
				budget: repeatBudget,
				hint: "复取：memory_recall " + clipQueryHint(retrievalQuery.intent || retrievalQuery.evidence)
			});
			if (!text || items.length === 0) {
				commitScan(state, step);
				return decision;
			}
			const message = await build(text, "memoryRepeat");
			commitCard(state, step, items, charCount(text));
			return {
				...decision,
				messages: [...messages, message]
			};
		} catch (error) {
			logger.warn("supermemory: recall injection skipped: " + String(error).slice(0, 200));
			return decision;
		}
	});
}
// src/reconcile.ts
async function coldRead(ctx, sessionId, afterSeq) {
	const handle = await ctx.sessionPersistence.open(sessionId, "read");
	try {
		const { events } = await handle.read(afterSeq + 1);
		return events;
	} finally {
		await handle.close();
	}
}
/**
* Record one failure delivery (explicit failure, never disguised).
*
* The row is persisted FIRST and actually sent by the flush pass: the old code
* returned early when the hub was not live, and since the dispatch was already
* terminal nothing ever retried it — a restart-time failure was lost forever.
*
* R42 (relay 重复投递修复): the key is the CANONICAL `dlv-<dispatchId>` — the
* same key the interrupt sweep's guard (observe.ts settleInterruptedDispatches)
* and deliver()'s persistent guard check. It used to be `dlv-fail-<branchSessionId>`,
* which (a) did not satisfy either guard, so a branch-died dispatch was relayed
* TWICE (once here, once by the sweep), and (b) collided across the dispatches
* of one branch, so a second dispatch's failure relay was silently swallowed
* (observed in the real ledger: a dispatch with no relay row at all).
*/
async function failureDelivery(deps, dispatchId, record, reason) {
	const { ctx, store, logger } = deps;
	const deliveryId = "dlv-" + dispatchId;
	if (store.outbox.get(deliveryId)) return;
	const questionBlock = renderQuestionsBlock(openQuestionsOfDispatch(store, dispatchId));
	const payload = "[supermemory-relay " + record.branchSessionId + "]\n任务：" + record.task + "\n结果：" + reason + (questionBlock ? "\n\n" + questionBlock : "");
	const dispatch = store.dispatches.get(dispatchId);
	const topicSetTitle = record.topicSetId ? String(store.topicsets?.get?.(record.topicSetId)?.title ?? "") : "";
	const card = relayCardFields(ctx, store, {
		dispatchId,
		fromSessionId: record.branchSessionId,
		fromKind: "branch",
		task: record.task,
		...topicSetTitle ? { topicSetTitle } : {},
		...dispatch?.capability ? { capability: dispatch.capability } : {}
	});
	await store.outbox.put(deliveryId, {
		dispatchId,
		kind: "single",
		payload,
		status: "pending",
		enqueuedAt: Date.now(),
		fromSessionId: record.branchSessionId,
		...card.fromTitle ? { fromTitle: card.fromTitle } : {},
		fromKind: "branch",
		task: card.task,
		topicSetTitle: card.topicSetTitle,
		capability: card.capability
	});
	logger.info("supermemory: failure delivery " + deliveryId + " queued for the hub");
}
/** Run all three reconciliation paths once, detached from apply(). */
function runReconciliation(deps) {
	(async () => {
		const { ctx, store, logger } = deps;
		let factory;
		const ensureFactory = async () => {
			if (!factory) factory = (await loadHostModule("@deepseek-ai/dsh-llm")).createUserMessage;
			return factory;
		};
		for (const [dispatchId, record] of [...store.dispatches.entries()]) {
			if (record.status !== "dispatched" && record.status !== "queued") continue;
			if (!record.branchSessionId) continue;
			if (!deps.observe.enabled) continue;
			try {
				await settleOpenDispatches({
					ctx,
					store,
					logger,
					config: deps.observe
				}, record.branchSessionId);
				const after = store.dispatches.get(dispatchId);
				if (after && after.status !== record.status) logger.info(`supermemory: reconcile ${dispatchId}: settled from ${record.status} → ${after.status}`);
			} catch (error) {
				logger.warn(`supermemory: reconcile path1 ${dispatchId} failed: ${String(error).slice(0, 160)}`);
			}
		}
		for (const [dispatchId, record] of [...store.dispatches.entries()]) {
			if (record.status !== "queued" && record.status !== "dispatched") continue;
			if (!record.branchSessionId) continue;
			try {
				const events = (await coldRead(ctx, record.branchSessionId, -1)).filter((e) => e.seq > record.startSeq);
				const spliced = (e) => e.type === "agent/inbox/spliced" && (e.data?.inserted?.some((m) => m.source?.kind === "supermemory" || m.source?.kind === "user") ?? false);
				const claimedAt = events.findIndex((e) => e.type === "user/message" && isDispatchInput(e.data));
				const traced = claimedAt >= 0 || events.some(spliced);
				const branch = ctx.agents.get(record.branchSessionId) ?? branchHandles.get(record.branchSessionId)?.agent;
				if (!traced) {
					let target = branch;
					if (!target) try {
						const handle = await ctx.agents.resume({ resumeSessionId: record.branchSessionId });
						target = handle.agent;
						branchHandles.set(record.branchSessionId, {
							agent: handle.agent,
							dispose: () => handle.dispose()
						});
						logger.info(`supermemory: reconcile ${dispatchId}: resumed dead branch`);
						if (record.topicSetId) try {
							const topicTitle = store.topicsets.get(record.topicSetId)?.title ?? "";
							const named = await ensureMemberTitle(store, record.topicSetId, {
								sessionId: record.branchSessionId,
								kind: "root"
							}, topicTitle, record.task, { taskOnly: true });
							await applySessionTitle({
								ctx,
								store,
								logger
							}, {
								sessionId: record.branchSessionId,
								kind: "branch",
								explicitTitle: named,
								source: "reconcile",
								defer: true
							});
						} catch {}
					} catch (error) {
						logger.warn(`supermemory: reconcile ${dispatchId}: resume failed: ${String(error).slice(0, 160)}`);
					}
					if (!target) {
						await store.dispatches.update(dispatchId, (r) => ({
							...r,
							status: "failed",
							turnEndReason: "branch-died",
							updatedAt: Date.now()
						}));
						await failureDelivery(deps, dispatchId, record, "分支在执行前已不存在（重启/重载导致），未伪装成答案。");
						continue;
					}
					const ownerSet = record.topicSetId ? store.topicsets.get(record.topicSetId) : void 0;
					const memberRow = ownerSet?.members.find((row) => row.sessionId === record.branchSessionId);
					const memberModel = memberRow?.model ? parseMemberModel(memberRow.model, memberRow.reasoningEffort) : void 0;
					const guarded = ensureAgentModel({
						ctx,
						store
					}, {
						agent: target,
						kind: "branch",
						...agentCwdOf(target) ? { cwd: agentCwdOf(target) } : {},
						...ownerSet?.defaultModel ? { topicSetDefault: ownerSet.defaultModel } : {},
						...memberModel ? { memberOverride: memberModel } : {}
					});
					if (!guarded.ok) {
						const reason = guarded.message ?? noModelMessage("branch", "恢复该分支");
						await store.dispatches.update(dispatchId, (r) => ({
							...r,
							status: "failed",
							turnEndReason: "model-unavailable",
							errorStage: "branch-wake",
							errorCategory: "model-route",
							errorMessage: reason,
							errorRetryable: false,
							errorAt: Date.now(),
							updatedAt: Date.now()
						}));
						const info = {
							stage: "branch-wake",
							category: "model-route",
							code: "MODEL_UNAVAILABLE",
							message: reason,
							retryable: false,
							deterministic: true,
							action: "ask-user"
						};
						const failedRow = store.dispatches.get(dispatchId);
						if (failedRow) await reportBranchFailure({
							ctx,
							store,
							logger,
							config: {
								enabled: true,
								maxTokensPolicy: deps.observe.maxTokensPolicy
							}
						}, dispatchId, failedRow, info, { deliver: false });
						await failureDelivery(deps, dispatchId, record, "该分支没有可用模型，未重新派发：" + reason);
						continue;
					}
					const make = await ensureFactory();
					const hubTitle = sessionTitleOf(ctx, store, record.hubSessionId);
					const topicSetTitle = record.topicSetId ? store.topicsets.get(record.topicSetId)?.title ?? "" : "";
					target.followup(make({
						content: [{
							type: "text",
							text: `[supermemory-dispatch ${dispatchId}]\n任务：${record.task}\n\n（重启恢复：重新派发）\n遇到分歧按最合理解释执行；需要用户裁决时用 memory_raise_question 上交中枢，不要直接向用户提问。`
						}],
						source: dispatchSource({
							fromSessionId: record.hubSessionId,
							...hubTitle ? { fromTitle: hubTitle } : {},
							task: record.task,
							...topicSetTitle ? { topicSetTitle } : {},
							dispatchId,
							status: "dispatched"
						})
					}));
					logger.info(`supermemory: reconcile ${dispatchId}: re-followed branch`);
					continue;
				}
				if (claimedAt >= 0 && events.some((e, index) => index > claimedAt && e.type === "turn/end") || branch) continue;
				logger.info(`supermemory: reconcile ${dispatchId}: branch dead with input on disk; failing dispatch`);
				await store.dispatches.update(dispatchId, (r) => ({
					...r,
					status: "failed",
					turnEndReason: "branch-died",
					updatedAt: Date.now()
				}));
				await failureDelivery(deps, dispatchId, record, "分支在执行中消失（重启/重载导致），未伪装成答案。");
			} catch (error) {
				logger.warn(`supermemory: reconcile path3 ${dispatchId} failed: ${String(error).slice(0, 160)}`);
			}
		}
		for (const [deliveryId, item] of [...store.outbox.entries()]) {
			if (item.status !== "pending" && item.status !== "relayed") continue;
			let hubSessionId = item.dispatchId ? store.dispatches.get(item.dispatchId)?.hubSessionId : void 0;
			if (!hubSessionId && item.groupId) {
				const { groupMembers } = await import("./group-B__lsKOZ.js").then((n) => n.o);
				hubSessionId = groupMembers(store, item.groupId)[0]?.[1].hubSessionId;
			}
			if (!hubSessionId) continue;
			try {
				if ((await coldRead(ctx, hubSessionId, -1)).some((e) => e.type === "user/message" && e.data?.source?.deliveryId === deliveryId)) {
					await store.outbox.update(deliveryId, (r) => ({
						...r,
						status: "confirmed",
						relayedAt: Date.now()
					}));
					logger.info(`supermemory: reconcile ${deliveryId}: confirmed from hub log`);
					continue;
				}
				const hubAgent = ctx.agents.get(hubSessionId);
				if ([...hubAgent?.inbox?.nextTurn ?? [], ...hubAgent?.inbox?.nextStep ?? []].some((m) => m.source?.deliveryId === deliveryId)) {
					logger.info(`supermemory: reconcile ${deliveryId}: already queued in hub inbox; no re-send`);
					continue;
				}
				const hub = ctx.agents.get(hubSessionId);
				if (!hub) {
					logger.info(`supermemory: reconcile ${deliveryId}: hub not live; stays pending`);
					continue;
				}
				const hubModel = ensureAgentModel({
					ctx,
					store
				}, {
					agent: hub,
					kind: "hub",
					...agentCwdOf(hub) ? { cwd: agentCwdOf(hub) } : {}
				});
				if (!hubModel.ok) {
					logger.warn("supermemory: reconcile " + deliveryId + ": deferred — " + String(hubModel.message));
					continue;
				}
				const make = await ensureFactory();
				const card = relayCardFields(ctx, store, {
					...item.dispatchId === void 0 ? {} : { dispatchId: item.dispatchId },
					...item.groupId === void 0 ? {} : { groupId: item.groupId },
					...item.fromSessionId ? { fromSessionId: item.fromSessionId } : {},
					...item.fromTitle ? { fromTitle: item.fromTitle } : {},
					...item.fromKind ? { fromKind: item.fromKind } : {},
					...item.task ? { task: item.task } : {},
					...item.topicSetTitle ? { topicSetTitle: item.topicSetTitle } : {},
					...item.capability ? { capability: item.capability } : {}
				});
				hub.followup(make({
					content: [{
						type: "text",
						text: item.payload
					}],
					source: relaySource({
						deliveryId,
						...card.fromSessionId ? { fromSessionId: card.fromSessionId } : {},
						...card.fromTitle ? { fromTitle: card.fromTitle } : {},
						fromKind: card.fromKind,
						...item.groupId ? { groupId: item.groupId } : { dispatchId: item.dispatchId ?? "" },
						...card.task ? { task: card.task } : {},
						...card.topicSetTitle ? { topicSetTitle: card.topicSetTitle } : {},
						...card.capability ? { capability: card.capability } : {},
						status: "returned"
					})
				}));
				await store.outbox.update(deliveryId, (r) => ({
					...r,
					...card.fromSessionId ? { fromSessionId: card.fromSessionId } : {},
					...card.fromTitle ? { fromTitle: card.fromTitle } : {},
					fromKind: card.fromKind,
					task: card.task,
					topicSetTitle: card.topicSetTitle,
					capability: card.capability,
					status: "relayed",
					relayedAt: Date.now()
				}));
				logger.info(`supermemory: reconcile ${deliveryId}: re-relayed to hub`);
			} catch (error) {
				logger.warn(`supermemory: reconcile path2 ${deliveryId} failed: ${String(error).slice(0, 160)}`);
			}
		}
		await flushObserve({
			ctx,
			store,
			logger,
			config: deps.observe
		});
		logger.info("supermemory: reconciliation pass complete");
	})().catch((error) => {
		deps.logger.warn(`supermemory: reconciliation pass failed: ${String(error).slice(0, 200)}`);
	});
}
function agentsOf(ctx) {
	try {
		return ctx.get?.("agents");
	} catch {
		return;
	}
}
/** A member row is a WORK BRANCH when it is a fork or a plugin-minted branch id. */
function isBranchMember(sessionId, kind) {
	return kind === "fork" || isPluginBranchId(sessionId);
}
/**
* Every branch session the durable ledger knows about, newest activity first.
*
* Sources (deduplicated by session id, member facts preferred):
*   - topic-set members that are work branches (kind 'fork' or a plugin-minted
*     branch-/fork- prefixed id);
*   - dispatch rows whose branchSessionId is a plugin-minted branch id (covers a
*     member write that failed after the dispatch was recorded).
* A topic-set ROOT member (session-* hub conversation) is deliberately NOT a
* target: it is an ordinary session the user opens from the GUI, not a branch.
*/
function collectBranchRestoreTargets(store, options = {}) {
	const out = /* @__PURE__ */ new Map();
	if (!store) return [];
	const upsert = (target) => {
		const existing = out.get(target.sessionId);
		if (!existing) {
			out.set(target.sessionId, target);
			return;
		}
		if (target.memberTitle) {
			existing.memberTitle = target.memberTitle;
			if (target.topicSetId) {
				existing.topicSetId = target.topicSetId;
				existing.topicTitle = target.topicTitle;
			}
		} else if (target.topicSetId && !existing.topicSetId) {
			existing.topicSetId = target.topicSetId;
			existing.topicTitle = target.topicTitle;
		}
		if (target.task && target.lastActiveAt >= existing.lastActiveAt) existing.task = target.task;
		if (target.lastActiveAt > existing.lastActiveAt) existing.lastActiveAt = target.lastActiveAt;
	};
	for (const [, row] of store.dispatches.entries()) {
		const sessionId = String(row.branchSessionId ?? "");
		if (!sessionId || !isPluginBranchId(sessionId)) continue;
		const topicSet = row.topicSetId ? store.topicsets.get(row.topicSetId) : void 0;
		upsert({
			sessionId,
			...row.topicSetId ? { topicSetId: row.topicSetId } : {},
			topicTitle: topicSet?.title ?? "",
			memberTitle: "",
			task: String(row.task ?? ""),
			lastActiveAt: Math.max(Number(row.updatedAt) || 0, Number(row.lastActivityAt) || 0, Number(row.createdAt) || 0)
		});
	}
	for (const [topicSetId, topicSet] of store.topicsets.entries()) for (const member of topicSet.members) {
		if (!isBranchMember(member.sessionId, member.kind)) continue;
		upsert({
			sessionId: member.sessionId,
			topicSetId,
			topicTitle: topicSet.title,
			memberTitle: member.title ?? "",
			task: "",
			lastActiveAt: Number(member.lastActiveAt) || 0
		});
	}
	const limit = Math.max(1, Math.floor(options.limit ?? 200));
	return [...out.values()].sort((a, b) => b.lastActiveAt - a.lastActiveAt || a.sessionId.localeCompare(b.sessionId)).slice(0, limit);
}
/** Mark the member row live/idle so the panel's live count stays truthful. */
async function markMemberStatus(store, target, status) {
	if (!target.topicSetId) return;
	try {
		const current = store.topicsets.get(target.topicSetId)?.members.find((m) => m.sessionId === target.sessionId);
		if (current && current.status === status) return;
		await updateMember(store, target.topicSetId, target.sessionId, { status });
	} catch {}
}
/** Re-attach one branch session; every step after the resume is bookkeeping. */
async function restoreOne(deps, agents, target, result) {
	const { ctx, store, logger } = deps;
	const id = target.sessionId;
	if (branchHandles.has(id)) {
		result.live.push(id);
		await markMemberStatus(store, target, "live");
		return;
	}
	let agent;
	try {
		agent = agents.get?.(id);
	} catch {
		agent = void 0;
	}
	if (agent) {
		result.live.push(id);
		await markMemberStatus(store, target, "live");
		return;
	}
	const ownerSet = target.topicSetId ? store.topicsets.get(target.topicSetId) : void 0;
	const memberRow = ownerSet?.members.find((m) => m.sessionId === id);
	const memberModel = parseMemberModel(memberRow?.model, memberRow?.reasoningEffort);
	const route = resolveModelForSession({
		ctx,
		store
	}, {
		memberOverride: memberModel,
		...ownerSet?.defaultModel ? { topicSetDefault: ownerSet.defaultModel } : {},
		kind: "branch",
		...ownerSet?.workspaceKey ? { workspaceKey: ownerSet.workspaceKey } : {}
	});
	const resumeRoute = memberModel ?? route.selection;
	const handle = await agents.resume({
		resumeSessionId: id,
		...resumeRoute ? { agentOptions: { ...resumeRoute } } : {},
		setup: compositionSetup(ctx, hubComposition(ctx, void 0), logger)
	});
	const guarded = ensureAgentModel({
		ctx,
		store
	}, {
		agent: handle.agent,
		kind: "branch",
		...agentCwdOf(handle.agent) ? { cwd: agentCwdOf(handle.agent) } : {},
		...ownerSet?.defaultModel ? { topicSetDefault: ownerSet.defaultModel } : {},
		...memberModel ? { memberOverride: memberModel } : {}
	});
	if (!guarded.ok) {
		result.failed.push({
			sessionId: id,
			reason: guarded.message ?? noModelMessage("branch", "恢复该分支")
		});
		logger.warn("supermemory: branch restore " + id.slice(0, 13) + " skipped: " + String(guarded.message));
		await handle.dispose().catch(() => {});
		return;
	}
	branchHandles.set(id, {
		agent: handle.agent,
		dispose: () => handle.dispose()
	});
	result.resumed.push(id);
	logger.info("supermemory: restored branch " + id.slice(0, 13) + "（重启后重新 attach，会话保留）");
	await markMemberStatus(store, target, "live");
	try {
		const named = await ensureMemberTitle(store, target.topicSetId ?? "", {
			sessionId: id,
			kind: "fork"
		}, target.topicTitle, target.task, { taskOnly: true });
		await applySessionTitle({
			ctx,
			store,
			logger
		}, {
			sessionId: id,
			kind: "branch",
			explicitTitle: named || target.memberTitle,
			source: "restore",
			defer: true
		});
	} catch (error) {
		logger.warn("supermemory: branch restore naming skipped for " + id.slice(0, 13) + ": " + String(error).slice(0, 140));
	}
	if (target.topicSetId) {
		const workspaceKey = store.topicsets.get(target.topicSetId)?.workspaceKey;
		if (workspaceKey) try {
			await attachBranchToWorkspace(ctx, id, workspaceKey, logger);
		} catch {}
	}
}
/**
* Re-attach every preserved branch session of the ledger (startup pass).
*
* Idempotent: a live session is adopted as-is, so re-running the pass only
* retries what failed before. Never throws — the caller treats restoration as
* best-effort visibility work, and a failed resume leaves the session
* persisted (memory_resume / the panel can still continue it later).
*/
async function restoreBranchSessions(deps, options = {}) {
	const { store, logger } = deps;
	const result = {
		live: [],
		resumed: [],
		failed: [],
		skipped: []
	};
	const targets = collectBranchRestoreTargets(store, { limit: options.limit });
	if (targets.length === 0) return result;
	const agents = agentsOf(deps.ctx);
	if (!agents || typeof agents.resume !== "function") {
		result.skipped.push(...targets.map((target) => target.sessionId));
		return result;
	}
	const concurrency = Math.max(1, Math.min(options.concurrency ?? 3, targets.length));
	let cursor = 0;
	const worker = async () => {
		for (;;) {
			const index = cursor++;
			if (index >= targets.length) return;
			const target = targets[index];
			try {
				await restoreOne(deps, agents, target, result);
			} catch (error) {
				result.failed.push({
					sessionId: target.sessionId,
					reason: String(error).slice(0, 160)
				});
				let live = false;
				try {
					live = !!agents.get?.(target.sessionId);
				} catch {}
				if (!live) await markMemberStatus(store, target, "idle");
				logger.warn("supermemory: branch restore failed for " + target.sessionId.slice(0, 13) + ": " + String(error).slice(0, 140));
			}
		}
	};
	await Promise.all(Array.from({ length: concurrency }, () => worker()));
	return result;
}
/** One-line summary for the startup log (kept terse; details live per-session). */
function renderBranchRestoreSummary(result) {
	const parts = [
		"resumed " + result.resumed.length,
		"live " + result.live.length,
		"failed " + result.failed.length
	];
	if (result.skipped.length > 0) parts.push("skipped " + result.skipped.length);
	return "supermemory: branch restore — " + parts.join(" / ");
}
/** The meta-table row key of the migration marker. */
const MARKER_KEY$1 = "hub-titles";
/** Historical hub titles this pass owns: the brand prefix or「新会话 · <id>」. */
const BRANDED_HUB_TITLE = new RegExp("^" + HUB_TITLE_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?:\\s*·.*)?$");
const LEGACY_HUB_TITLE = new RegExp("^" + LEGACY_HUB_TITLE_PREFIX + "\\s*·\\s*.+$");
const zeros$1 = {
	scanned: 0,
	renamed: 0,
	skipped: 0,
	pending: 0,
	cleaned: 0
};
function serviceOf$1(ctx, name) {
	try {
		return ctx.get?.(name);
	} catch {
		return;
	}
}
/** The session corpus: sessionQuery first, live sessions as a fallback. */
async function listSessionRecords$1(ctx) {
	const query = serviceOf$1(ctx, "sessionQuery");
	if (query && typeof query.listSessions === "function") try {
		const rows = await query.listSessions();
		if (Array.isArray(rows)) return rows;
	} catch {}
	try {
		const live = serviceOf$1(ctx, "sessions");
		return (typeof live?.list === "function" ? live.list() : []).map((session) => ({ header: session.header ?? { id: session.id } }));
	} catch {
		return;
	}
}
/**
* Live titles for a batch of ids: one `readTitleSnapshots` read when the host
* offers it, otherwise the per-session `sessionTitle` read.
*/
async function readTitles$1(ctx, sessionIds) {
	const titles = /* @__PURE__ */ new Map();
	const query = serviceOf$1(ctx, "sessionQuery");
	if (query && typeof query.readTitleSnapshots === "function") try {
		const observations = await query.readTitleSnapshots(sessionIds);
		for (const observation of observations) {
			if (!observation || observation.status !== "fulfilled") continue;
			const sessionId = String(observation.sessionId ?? "");
			const title = observation.value?.title?.title;
			if (!sessionId || typeof title !== "string" || !title.trim()) continue;
			titles.set(sessionId, title.trim());
		}
		return titles;
	} catch {}
	for (const sessionId of sessionIds) {
		const current = currentSessionTitle(ctx, sessionId);
		if (current && current.trim()) titles.set(sessionId, current.trim());
	}
	return titles;
}
/** Join one message's text blocks (the readSurface event shape). */
function contentText(content) {
	if (!Array.isArray(content)) return "";
	const parts = [];
	for (const block of content) {
		if (!block || typeof block !== "object") continue;
		const row = block;
		if (row.type === "text" && typeof row.text === "string" && row.text.trim()) parts.push(row.text);
	}
	return parts.join(String.fromCharCode(10)).trim();
}
/** The first user message of one session, or '' when unreadable. */
async function firstUserMessageText(ctx, sessionId) {
	const query = serviceOf$1(ctx, "sessionQuery");
	if (!query || typeof query.readSurface !== "function") return "";
	try {
		const surface = await query.readSurface(sessionId);
		for (const event of surface?.events ?? []) {
			if (event?.type !== "user/message") continue;
			const text = contentText(event.data?.message?.content);
			if (text) return text;
		}
	} catch {}
	return "";
}
/** Strip a KNOWN topic-set prefix (`<set> · `) from a branch title. */
function stripTopicPrefix(title, topicTitles) {
	const value = String(title ?? "").trim();
	for (const topic of topicTitles) {
		const prefix = String(topic ?? "").trim() + " · ";
		if (prefix.length > 3 && value.startsWith(prefix)) return value.slice(prefix.length).trim();
	}
	return value;
}
/** All topic-set titles in the store (any workspace; prefixes are discriminative). */
function topicTitlesOf(store) {
	const titles = [];
	if (!store) return titles;
	try {
		for (const [, record] of store.topicsets.entries()) {
			const title = String(record?.title ?? "").trim();
			if (title) titles.push(title);
		}
	} catch {}
	return titles;
}
/**
* Rewrite durable titles (dispatch rows + branch member rows) to direct
* descriptions. Content-idempotent; returns how many rows changed.
*/
async function cleanDurableTitles(store, topicTitles) {
	if (!store) return 0;
	let cleaned = 0;
	const cleanOnce = (title) => {
		const raw = String(title ?? "").trim();
		if (!raw) return void 0;
		const next = describeSessionTitle(stripTopicPrefix(raw, topicTitles));
		return next && next !== raw ? next : void 0;
	};
	try {
		for (const [id, row] of store.dispatches.entries()) {
			const next = cleanOnce(row.title);
			if (!next) continue;
			await store.dispatches.update(id, (record) => ({
				...record,
				title: next
			}));
			cleaned += 1;
		}
	} catch {}
	try {
		for (const [id, record] of store.topicsets.entries()) {
			let changed = false;
			const members = record.members.map((member) => {
				if (member.kind !== "fork" && !isPluginBranchId(member.sessionId)) return member;
				const next = cleanOnce(member.title);
				if (!next) return member;
				changed = true;
				return {
					...member,
					title: next
				};
			});
			if (!changed) continue;
			await store.topicsets.update(id, (row) => ({
				...row,
				members
			}));
			cleaned += 1;
		}
	} catch {}
	try {
		for (const [id, row] of store.hubs.entries()) {
			const next = cleanOnce(row.title);
			if (!next) continue;
			await store.hubs.update(id, (record) => ({
				...record,
				title: next
			}));
			cleaned += 1;
		}
	} catch {}
	return cleaned;
}
/** The persisted migration marker (undefined when never run). */
async function hubTitlesMigrationMarker(store) {
	return store?.meta?.get(MARKER_KEY$1);
}
/**
* Record a converged pass. R42: the id sets are MERGED with the persisted ones
* (a later pass never forgets an earlier settle), bounded by MARKER_ID_CAP, and
* an empty pending set is stored as absent so the row stays small.
*/
async function writeHubTitlesMigrationMarker(store, ids = {}) {
	if (!store?.meta) return;
	const marker = await hubTitlesMigrationMarker(store);
	const processed = [.../* @__PURE__ */ new Set([...marker?.hubTitlesProcessedIds ?? [], ...ids.settled ?? []])];
	const pending = [.../* @__PURE__ */ new Set([...marker?.hubTitlesPendingIds ?? [], ...ids.pending ?? []])].filter((id) => !processed.includes(id));
	await store.meta.put(MARKER_KEY$1, {
		hubTitlesMigratedAt: Date.now(),
		hubTitlesMigrationVersion: 3,
		...processed.length ? { hubTitlesProcessedIds: processed.slice(-500) } : {},
		...pending.length ? { hubTitlesPendingIds: pending.slice(-500) } : {}
	});
}
/**
* The direct title for one legacy hub row: its first user message, or the
* neutral fallback when there is no readable content.
*/
/**
* The R41/R43 target title of one hub: the first user message as a direct
* description, qualified by the workspace name; 「<工作区名> · 新会话」 when
* the session carries no message yet.
*
* @param ctx - host context (used to read the first user message).
* @param sessionId - hub session id.
* @param workspaceKey - canonical workspace path of that hub (the label).
*/
async function hubTitleFor(ctx, sessionId, workspaceKey = "") {
	const content = await firstUserMessageText(ctx, sessionId);
	return hubSessionTitle(sessionId, content ?? "", workspaceKey);
}
/**
* Run (or preview) the rename. Startup calls it with no options (marker-
* guarded and best-effort); tests call it with `ignoreMarker` to force a pass.
*/
async function migrateHubSessionTitles(deps, options = {}) {
	const { ctx, store, logger } = deps;
	if (!options.ignoreMarker) {
		const marker = await hubTitlesMigrationMarker(store);
		if (marker && (marker.hubTitlesMigrationVersion ?? 0) >= 3) return {
			status: "already-done",
			...zeros$1,
			plan: []
		};
	}
	const topicTitles = topicTitlesOf(store);
	const cleaned = options.dryRun ? 0 : await cleanDurableTitles(store, topicTitles);
	if (!ctx) return {
		status: "no-host",
		...zeros$1,
		cleaned: 0,
		plan: []
	};
	const records = await listSessionRecords$1(ctx);
	if (!records) return {
		status: "no-host",
		...zeros$1,
		cleaned,
		plan: []
	};
	const hubCandidates = [];
	const branchCandidates = [];
	for (const record of records) {
		const header = record?.header ?? {};
		const sessionId = String(header.id ?? "");
		if (!sessionId) continue;
		if (header.origin === "subagent") continue;
		if (isPluginBranchId(sessionId)) {
			branchCandidates.push(sessionId);
			continue;
		}
		if (header.origin === "side") continue;
		if (header.parentSession) continue;
		hubCandidates.push({
			sessionId,
			workspaceKey: workspaceKeyOf(header.cwd)
		});
	}
	const scanned = hubCandidates.length + branchCandidates.length;
	if (scanned === 0) {
		if (!options.dryRun) await writeHubTitlesMigrationMarker(store);
		return {
			status: "applied",
			scanned: 0,
			renamed: 0,
			skipped: 0,
			pending: 0,
			cleaned,
			plan: []
		};
	}
	const titles = await readTitles$1(ctx, [...hubCandidates.map((row) => row.sessionId), ...branchCandidates]);
	const plan = [];
	const hubTargets = [];
	for (const candidate of hubCandidates) {
		const title = titles.get(candidate.sessionId);
		if (!title) continue;
		if (!(BRANDED_HUB_TITLE.test(title) || LEGACY_HUB_TITLE.test(title) || isNeutralHubTitle(title, candidate.workspaceKey))) continue;
		const to = await hubTitleFor(ctx, candidate.sessionId, candidate.workspaceKey);
		if (!to || to === title) continue;
		plan.push({
			sessionId: candidate.sessionId,
			from: title,
			to
		});
		hubTargets.push({
			...candidate,
			from: title,
			to
		});
	}
	for (const sessionId of branchCandidates) {
		const title = titles.get(sessionId);
		if (!title) continue;
		const to = describeSessionTitle(stripTopicPrefix(title, topicTitles));
		if (!to || to === title) continue;
		plan.push({
			sessionId,
			from: title,
			to
		});
	}
	if (options.dryRun) return {
		status: "planned",
		scanned,
		renamed: 0,
		skipped: 0,
		pending: 0,
		cleaned: 0,
		plan
	};
	for (const target of hubTargets) await recordHubSession(store, {
		sessionId: target.sessionId,
		workspaceKey: target.workspaceKey,
		title: target.to,
		source: "title-migration"
	});
	let renamed = 0;
	let skipped = 0;
	let pending = 0;
	const settled = /* @__PURE__ */ new Set();
	const unfinished = /* @__PURE__ */ new Set();
	const hubIds = new Set(hubTargets.map((target) => target.sessionId));
	for (const item of plan) try {
		const current = currentSessionTitle(ctx, item.sessionId);
		if (current && current !== item.from) {
			skipped += 1;
			settled.add(item.sessionId);
			logger.info(`supermemory: title migration skipped ${item.sessionId} — the host title was renamed by somebody else`);
			continue;
		}
		const outcome = (await applySessionTitle({
			ctx,
			store,
			logger
		}, {
			sessionId: item.sessionId,
			kind: hubIds.has(item.sessionId) ? "hub" : "branch",
			workspaceKey: store?.hubs?.get?.(item.sessionId)?.workspaceKey ?? "",
			explicitTitle: item.to,
			source: "migration",
			force: true
		})).outcome;
		if (outcome === "host" || outcome === "fallback") {
			renamed += 1;
			settled.add(item.sessionId);
		} else {
			pending += 1;
			unfinished.add(item.sessionId);
		}
	} catch (error) {
		pending += 1;
		unfinished.add(item.sessionId);
		logger.warn("supermemory: title migration failed for " + item.sessionId + ": " + String(error).slice(0, 160));
	}
	await writeHubTitlesMigrationMarker(store, {
		settled: [...settled],
		pending: [...unfinished]
	});
	logger.info(`supermemory: title migration applied — scanned ${scanned}, renamed ${renamed}, skipped ${skipped}, pending ${pending}, durable cleaned ${cleaned}`);
	return {
		status: "applied",
		scanned,
		renamed,
		skipped,
		pending,
		cleaned,
		plan
	};
}
// src/session-title/index.ts
/**
* R59: the session-naming service — public surface.
*
* One authority (the host title), one durable intent (`session_titles`), one
* write entry ({@link applySessionTitle}), and one automatic observer. Callers
* must never import `host.ts` directly; everything goes through the gate.
* @module supermemory/session-title
*/
/**
* Startup (and plugin reload) entry: migrate the corpus, then reconcile every
* row. Both halves are best-effort — a naming failure must never keep the
* plugin from loading.
*
* Phase 1b: the plugin startup calls this DETACHED (see src/index.ts) — the
* migrate pass runs once behind the new marker, then named/deferred rows are
* reconciled. Every host write inside goes through the gate's deferred path;
* cold sessions are stored as deferred, never resumed.
*/
async function startupSessionTitles(deps) {
	const result = {};
	try {
		result.migration = await migrateSessionTitles(deps);
	} catch (error) {
		deps.logger.warn("supermemory: session-title migration failed: " + String(error).slice(0, 200));
	}
	try {
		result.reconcile = await reconcileTitles(deps, { reason: "startup" });
	} catch (error) {
		deps.logger.warn("supermemory: session-title reconcile failed: " + String(error).slice(0, 200));
	}
	return result;
}
/** Attach the automatic observer (once per plugin load). */
function attachSessionTitles(deps) {
	return attachSessionTitleObserver(deps);
}
/** The meta-table row key of the migration marker (never the 'hub-titles' row). */
const MARKER_KEY = "hub-records";
const zeros = {
	scanned: 0,
	considered: 0,
	skippedNonHub: 0,
	marked: 0,
	pending: 0
};
function serviceOf(ctx, name) {
	try {
		return ctx.get?.(name);
	} catch {
		return;
	}
}
/** The session corpus: sessionQuery first, live sessions as a fallback. */
async function listSessionRecords(ctx) {
	const query = serviceOf(ctx, "sessionQuery");
	if (query && typeof query.listSessions === "function") try {
		const rows = await query.listSessions();
		if (Array.isArray(rows)) return rows;
	} catch {}
	try {
		const live = serviceOf(ctx, "sessions");
		return (typeof live?.list === "function" ? live.list() : []).map((session) => ({ header: session.header ?? { id: session.id } }));
	} catch {
		return;
	}
}
/** Live/persisted titles for a batch of ids (batch seam first, per-session fallback). */
async function readTitles(ctx, sessionIds) {
	const titles = /* @__PURE__ */ new Map();
	const query = serviceOf(ctx, "sessionQuery");
	if (query && typeof query.readTitleSnapshots === "function") try {
		const observations = await query.readTitleSnapshots(sessionIds);
		for (const observation of observations) {
			if (!observation || observation.status !== "fulfilled") continue;
			const sessionId = String(observation.sessionId ?? "");
			const title = observation.value?.title?.title;
			if (!sessionId || typeof title !== "string") continue;
			titles.set(sessionId, title.trim());
		}
	} catch {}
	for (const sessionId of sessionIds) {
		if (titles.has(sessionId)) continue;
		const current = currentSessionTitle(ctx, sessionId);
		if (typeof current === "string") titles.set(sessionId, current.trim());
	}
	return titles;
}
/**
* Workspaces this plugin has data for: every table carrying a `workspaceKey`
* contributes (topic sets, memories, collections, filemap, requirements, hub
* records). `unknown` and empty keys are never treated as a workspace.
*/
function knownWorkspaceKeys(store) {
	const keys = /* @__PURE__ */ new Set();
	if (!store) return [];
	const tables = [
		store.topicsets,
		store.memories,
		store.memoryCollections,
		store.filemap,
		store.requirements,
		store.hubs
	];
	for (const table of tables) {
		if (!table) continue;
		try {
			for (const [, row] of table.entries()) {
				const key = String(row?.workspaceKey ?? "");
				if (key && key !== "unknown") keys.add(key);
			}
		} catch {}
	}
	return [...keys];
}
/** The persisted migration marker (undefined when never run). */
async function hubRecordsMigrationMarker(store) {
	try {
		return await store?.meta?.get(MARKER_KEY);
	} catch {
		return;
	}
}
async function writeMarker(store) {
	if (!store?.meta) return;
	await store.meta.put(MARKER_KEY, {
		hubRecordsMigratedAt: Date.now(),
		hubRecordsMigrationVersion: 1
	});
}
/** Whether this session already has a positive hub record (guarded read). */
function hubRecordOf(store, sessionId) {
	try {
		return store?.hubs?.get?.(sessionId);
	} catch {
		return;
	}
}
/**
* Run (or preview) the one-time pass. Startup calls it with no options; tests
* force a pass with `ignoreMarker`.
*/
async function migrateHubSessionRecords(deps, options = {}) {
	const { ctx, store, logger } = deps;
	if (!options.ignoreMarker) {
		const marker = await hubRecordsMigrationMarker(store);
		if (marker && (marker.hubRecordsMigrationVersion ?? 0) >= 1) return {
			status: "already-done",
			...zeros,
			plan: [],
			skipped: []
		};
	}
	if (!ctx) return {
		status: "no-host",
		...zeros,
		plan: [],
		skipped: []
	};
	const records = await listSessionRecords(ctx);
	if (!records) return {
		status: "no-host",
		...zeros,
		plan: [],
		skipped: []
	};
	const scope = deps.workspaceKeys ? new Set(deps.workspaceKeys) : void 0;
	const scanned = records.length;
	const candidates = [];
	const skipped = [];
	let considered = 0;
	for (const record of records) {
		const header = record?.header ?? {};
		const sessionId = String(header.id ?? "");
		if (!sessionId.startsWith("session-")) continue;
		if (header.parentSession) continue;
		if (header.origin === "subagent" || header.origin === "side") continue;
		if (!header.cwd) continue;
		const workspaceKey = workspaceKeyOf(header.cwd);
		if (scope && !scope.has(workspaceKey)) continue;
		considered += 1;
		candidates.push({
			sessionId,
			workspaceKey
		});
	}
	const titles = await readTitles(ctx, candidates.map((candidate) => candidate.sessionId));
	const plan = [];
	let skippedNonHub = 0;
	let pending = 0;
	for (const candidate of candidates) {
		const title = titles.get(candidate.sessionId);
		if (title === void 0) {
			pending += 1;
			skipped.push({
				sessionId: candidate.sessionId,
				reason: "title-unreadable"
			});
			continue;
		}
		if (!title.startsWith("SuperMemory 中枢")) {
			skippedNonHub += 1;
			continue;
		}
		plan.push({
			sessionId: candidate.sessionId,
			title,
			workspaceKey: candidate.workspaceKey
		});
	}
	const toWrite = [];
	for (const item of plan) {
		if (hubRecordOf(store, item.sessionId)) {
			skipped.push({
				sessionId: item.sessionId,
				title: item.title,
				reason: "already-recorded"
			});
			continue;
		}
		if (resolveRole(store, {
			id: item.sessionId,
			session: { header: { cwd: item.workspaceKey } }
		}).role === "branch") {
			skipped.push({
				sessionId: item.sessionId,
				title: item.title,
				reason: "branch-fact"
			});
			continue;
		}
		toWrite.push(item);
	}
	if (options.dryRun) return {
		status: "planned",
		scanned,
		considered,
		skippedNonHub,
		marked: 0,
		pending,
		skipped,
		plan: toWrite
	};
	let marked = 0;
	for (const item of toWrite) {
		await recordHubSession(store, {
			sessionId: item.sessionId,
			workspaceKey: item.workspaceKey,
			title: item.title,
			source: "title-migration"
		});
		if (hubRecordOf(store, item.sessionId)) marked += 1;
		else pending += 1;
	}
	if (pending === 0) await writeMarker(store);
	logger.info(`supermemory: hub record migration applied — scanned ${scanned}, considered ${considered}, marked ${marked}, skipped ${skipped.length}, pending ${pending}`);
	return {
		status: "applied",
		scanned,
		considered,
		skippedNonHub,
		marked,
		pending,
		skipped,
		plan: toWrite
	};
}
// src/tools/capability-handlers.ts
async function executeScan(deps, exec) {
	const cwd = exec.agent?.session?.header?.cwd;
	if (!cwd) return {
		status: "error",
		message: "无法确定当前工作区。"
	};
	try {
		const { scanWorkspace, filemapEntries } = await import("./filemap-21agYmwN.js").then((n) => n.n);
		const result = await scanWorkspace(deps.store, cwd);
		const total = filemapEntries(deps.store, workspaceKeyOf(cwd)).length;
		return {
			status: "scanned",
			scanned: result.scanned,
			added: result.added,
			stale: result.stale,
			total
		};
	} catch (error) {
		return {
			status: "error",
			message: `扫描失败：${String(error).slice(0, 200)}`
		};
	}
}
async function executeExport(deps, exec) {
	const cwd = exec.agent?.session?.header?.cwd;
	if (!cwd) return {
		status: "error",
		message: "无法确定当前工作区。"
	};
	try {
		const { writeFileSync } = await import("node:fs");
		const { buildExport } = await import("./export-DGZrbPry.js").then((n) => n.n);
		const workspaceKey = workspaceKeyOf(cwd);
		const activeTopicSetId = deps.store.routing.get(String(exec.agent?.id ?? ""))?.activeTopicSetId;
		const result = buildExport(deps.store, workspaceKey, activeTopicSetId);
		const target = `${cwd.replace(/[\\/]+$/, "")}/.supermemory-export.md`;
		writeFileSync(target, result.text, "utf8");
		return {
			status: "exported",
			path: target,
			memories: result.memories,
			requirements: result.requirements,
			files: result.files
		};
	} catch (error) {
		return {
			status: "error",
			message: `导出失败：${String(error).slice(0, 200)}`
		};
	}
}
async function executeUi(exec) {
	const { getWebui } = await import("./webui-QTkJJfPk.js").then((n) => n.n);
	const webui = getWebui();
	if (!webui?.enabled) return {
		status: "unavailable",
		message: "管理台未启用（ui.enabled=false）。可用 /memory 命令族替代。"
	};
	const cwd = exec.agent?.session?.header?.cwd;
	const sessionId = String(exec.agent?.id ?? "") || void 0;
	return {
		status: "ready",
		url: webui.url(sessionId, cwd ? workspaceKeyOf(cwd) : void 0),
		port: webui.port
	};
}
function renderToolizeOutput(_args, value) {
	const v = value;
	if (v.status === "refreshed") {
		const b = v.builtin;
		const parts = [v.message ?? "已刷新内置能力。"];
		if (b) {
			if (b.seeded.length) parts.push("播种：" + b.seeded.join("、"));
			if (b.upgraded.length) parts.push("升级：" + b.upgraded.join("、"));
			if (b.current.length) parts.push("已最新：" + b.current.join("、"));
			if (b.localNewer.length) parts.push("现场更新（保留）：" + b.localNewer.join("、"));
			for (const h of b.health) {
				const head = "- " + h.name + (h.builtin ? "（内置）" : "") + " v" + (h.version ?? 0) + "：执行 " + (h.runCount ?? h.useCount ?? 0) + " / 加载 " + (h.loadCount ?? 0) + "（转化率 " + (h.loadsToRuns ?? 0) + "，成功率 " + (h.successRate ?? 0) + "，连续失败 " + (h.consecutiveFailures ?? 0) + "）";
				parts.push(head + (h.notes && h.notes.length ? "\n  " + h.notes.join("\n  ") : ""));
			}
		}
		return [{
			type: "text",
			text: parts.join("\n")
		}];
	}
	if (v.status === "cleaned") {
		const archived = v.archived ?? [];
		const counts = [];
		const skillCount = v.archivedSkills ?? v.archivedCount ?? archived.length;
		if (skillCount > 0) counts.push("归档壳子 skill " + skillCount + " 个");
		if ((v.retiredUnits ?? 0) > 0) counts.push("退役已收编壳子单元 " + (v.retiredUnits ?? 0) + " 个" + (v.retiredUnitNames?.length ? "（" + v.retiredUnitNames.join("、") + "）" : ""));
		if ((v.retiredComposites ?? 0) > 0) counts.push("退役历史工具序列行 " + (v.retiredComposites ?? 0) + " 个" + (v.retired?.length ? "（" + v.retired.join("、") + "）" : ""));
		if ((v.clearedProposals ?? 0) > 0) counts.push("清空待处理提案 " + (v.clearedProposals ?? 0) + " 条");
		if ((v.expiredProposals ?? 0) > 0) counts.push("过期提案 " + (v.expiredProposals ?? 0) + " 条");
		if ((v.prunedSignals ?? 0) > 0) counts.push("清理宽泛序列信号 " + (v.prunedSignals ?? 0) + " 条");
		const head = counts.length > 0 ? "已清理：" + counts.join("；") + "。" : "没有需要清理的自动生成物（人工/manual 能力与知识面未改动）。";
		const tail = "pending " + (v.pendingBefore ?? 0) + " → " + (v.pendingAfter ?? 0);
		const lines = archived.map((entry) => "- " + entry.name + " → " + entry.archivePath + "（原根：" + entry.root + "）");
		return [{
			type: "text",
			text: [head + " " + tail, ...lines.length > 0 ? ["归档明细（未删除，可在 <skills 根>-archive 回滚；manifest 已记录原名/时间/原因）：", ...lines] : []].join("\n")
		}];
	}
	if (v.status === "listed") {
		const proposals = (v.proposals ?? []).map((p) => "- " + p.name + "：" + p.description + (p.entryDraft ? "（入口草稿 " + p.entryDraft + "，未验证）" : "（仅知识）"));
		const units = (v.units ?? []).map((u) => "- " + u.name + " [" + (u.kind === "knowledge" ? "仅知识" : u.kind === "capability" ? "可执行" : "提案") + "]" + (u.badges ?? []).map((badge) => " [" + badge + "]").join("") + " v" + (u.version ?? 1) + "：执行 " + (u.runCount ?? 0) + " / 加载 " + (u.loadCount ?? 0) + "（转化率 " + (u.loadsToRuns ?? 0) + "，成功率 " + (u.successRate ?? 0) + "）" + (u.lastStatus ? "，最后 " + u.lastStatus : "") + (u.entry ? "，入口 " + u.entry : "") + (u.entryDraft ? "，入口草稿 " + u.entryDraft + "（未验证）" : ""));
		const parts = [];
		if (proposals.length > 0) parts.push("待接受提案：\n" + proposals.join("\n"));
		if (units.length > 0) parts.push("能力（知识面 + 执行面）：\n" + units.join("\n"));
		return [{
			type: "text",
			text: parts.length > 0 ? parts.join("\n\n") : "（没有待接受提案，也没有已注册的能力或知识草稿）"
		}];
	}
	if (v.status === "accepted") return [{
		type: "text",
		text: "已接受提案：" + (v.tool ?? "") + "。" + (v.entryDraft ? "入口草稿未验证：请在面板点「启用执行」后才会 runnable=true。" : "已创建仅知识能力。")
	}];
	if (v.status === "registered") return [{
		type: "text",
		text: v.message ?? "已注册能力 " + (v.tool ?? "") + "。"
	}];
	if (v.status === "declined") return [{
		type: "text",
		text: "已拒绝该提案。"
	}];
	if (v.status === "none") return [{
		type: "text",
		text: "（没有待接受的提案）"
	}];
	return [{
		type: "text",
		text: v.message ?? "操作失败。"
	}];
}
async function executeToolize(ctx, deps, args, exec) {
	const { store } = deps;
	const cwd = exec.agent?.session?.header?.cwd;
	const workspaceKey = cwd ? workspaceKeyOf(cwd) : void 0;
	const { capabilityRows, capabilityHealthOf, capabilityLogicalName, capabilityToolName, isShellUnit, mergeBuiltinCapabilities, registerCapability, registerCapabilityTool, liveCapabilityNames, setCapabilityEnabled, acceptProposal, declineProposal, pendingProposalsOf } = await import("./capability-aPnHSeq2.js").then((n) => n.t);
	if (args.refreshBuiltin) {
		const report = await mergeBuiltinCapabilities(store, { logger: deps.logger });
		for (const changed of report.changed) {
			const current = capabilityRows(store).find((entry) => entry.record.name === changed.record.name);
			if (current && current.record.kind === "capability" && current.record.entry && current.record.runnable !== false) try {
				await registerCapabilityTool(ctx, store, current, current.row.workspaceKey);
			} catch {}
		}
		const health = capabilityHealthOf(store, workspaceKey);
		const otherWorkspace = Math.max(0, capabilityRows(store).filter((entry) => entry.record.kind !== "proposal").length - health.length);
		deps.logger.info("supermemory: refresh-builtin (seeded " + report.seeded.length + ", upgraded " + report.upgraded.length + ", current " + report.current.length + ")");
		return {
			status: "refreshed",
			message: "内置能力已刷新：播种 " + report.seeded.length + "、升级 " + report.upgraded.length + "、已最新 " + report.current.length + "、现场更新保留 " + report.localNewer.length + "。" + (otherWorkspace > 0 ? "另有 " + otherWorkspace + " 个能力属于其他工作区，本工作区不暴露。" : ""),
			builtin: {
				seeded: report.seeded,
				upgraded: report.upgraded,
				current: report.current,
				localNewer: report.localNewer,
				health: health.map((h) => ({
					name: h.name,
					kind: h.kind,
					builtin: h.builtin,
					...h.builtinVersion !== void 0 ? { builtinVersion: h.builtinVersion } : {},
					version: h.version,
					entry: h.entry,
					...h.entryDraft ? { entryDraft: h.entryDraft } : {},
					entryVerified: h.entryVerified,
					runCount: h.runCount,
					loadCount: h.loadCount,
					loadsToRuns: h.loadsToRuns,
					successRate: h.successRate,
					useCount: h.runCount,
					successCount: h.successCount,
					failCount: h.failCount,
					consecutiveFailures: h.consecutiveFailures,
					...h.lastStatus ? { lastStatus: h.lastStatus } : {},
					docMissing: h.docMissing,
					scopeMissing: h.scopeMissing,
					live: h.live,
					notes: h.notes
				}))
			}
		};
	}
	if (args.cleanup) {
		const { cleanupToolize } = await import("./toolize-B-rQJE_2.js");
		const { discoverSkillRoots } = await import("./skill-forge-8aqVebJf.js").then((n) => n.t);
		const result = await cleanupToolize({
			store,
			roots: discoverSkillRoots({
				store,
				cwd,
				dshHome: process.env.DSH_HOME
			}),
			dropPending: true
		});
		deps.logger.info("supermemory: cleanup retired " + result.retiredCount + " legacy sequence row(s), cleared " + result.clearedProposals + " proposal(s), archived " + result.archivedCount + " shell skill(s)");
		return {
			status: "cleaned",
			message: "已清理：退役历史工具序列行 " + result.retiredCount + "，清空待处理提案 " + result.clearedProposals + "，归档壳子 skill " + result.archivedCount + "（扫描 " + result.scannedSkills + " 个文件）。",
			archived: result.archived.map((entry) => ({
				name: entry.name,
				root: entry.root,
				archivePath: entry.archivePath
			})),
			archivedCount: result.archivedCount,
			archivedSkills: result.archivedCount,
			retiredUnits: result.retiredShellUnits,
			retiredUnitNames: result.retiredShellNames,
			retiredComposites: result.retiredCount,
			clearedProposals: result.clearedProposals,
			prunedSignals: result.prunedSignals,
			pendingBefore: result.pendingBefore,
			pendingAfter: result.pendingAfter,
			expiredProposals: result.expiredProposals,
			retired: result.retired.map((item) => item.name),
			archiveRoots: result.archiveRoots.map((root) => ({
				root: root.root,
				scanned: root.scanned,
				archived: root.archived
			}))
		};
	}
	if (args.enabled !== void 0 && args.name && !args.register && !args.accept && !args.decline && !args.refreshBuiltin && !args.body && !args.description && !args.entry && !args.skill) {
		const logical = capabilityLogicalName(String(args.name));
		const target = capabilityRows(store, workspaceKey).find((entry) => entry.record.name === logical || entry.id === String(args.name));
		if (!target) return {
			status: "error",
			message: "找不到该能力：" + args.name
		};
		const result = await setCapabilityEnabled(ctx, store, target.id, Boolean(args.enabled));
		if (result.status === "error") return {
			status: "error",
			message: result.message
		};
		deps.logger.info("supermemory: capability " + target.record.name + (args.enabled ? " enabled" : " disabled"));
		return {
			status: "registered",
			tool: target.record.name,
			message: result.message
		};
	}
	if (args.register) {
		if (!args.name || !args.description) return {
			status: "error",
			message: "register 需要 name 与 description（description 是模型路由依据，写清「何时用」）。"
		};
		const wantKnowledge = args.skill === true || !args.entry;
		const ws = workspaceKey ?? (args.scope ? workspaceKeyOf(args.scope) : void 0);
		const result = await registerCapability(ctx, store, {
			name: String(args.name),
			...args.title ? { title: args.title } : {},
			description: String(args.description),
			...wantKnowledge ? {} : { entry: String(args.entry) },
			...args.doc ? { doc: args.doc } : {},
			...args.scope ? { scope: args.scope } : {},
			...args.runnable !== void 0 ? { runnable: args.runnable } : {},
			...args.dryRunArg ? { dryRunArg: args.dryRunArg } : {},
			...args.writeConfirm !== void 0 ? { writeConfirm: args.writeConfirm } : {},
			...args.tags ? { tags: args.tags } : {},
			...args.body ? { body: args.body } : {},
			...args.changelog ? { changelog: args.changelog } : {},
			source: "manual"
		}, ws);
		if (result.status === "error") return {
			status: "error",
			message: result.message
		};
		deps.logger.info("supermemory: capability " + result.name + " registered via memory_toolize");
		return {
			status: "registered",
			tool: result.name,
			message: result.message
		};
	}
	const pending = pendingProposalsOf(store, workspaceKey);
	if (!args.accept && !args.decline) {
		const rows = capabilityRows(store, workspaceKey).filter((entry) => entry.record.kind !== "proposal" && !isShellUnit(entry.record));
		const health = new Map(capabilityHealthOf(store, workspaceKey).map((row) => [row.id, row]));
		const units = rows.map((entry) => {
			const record = entry.record;
			const h = health.get(entry.id);
			const name = record.kind === "capability" ? capabilityToolName(record.name) : "sm-" + record.name;
			const badges = [
				record.kind === "capability" ? "可执行" : "仅知识",
				...record.source === "auto" ? ["自动"] : [],
				...entry.record.entryDraft && !entry.record.entryVerified ? ["入口待验证"] : []
			];
			return {
				id: entry.id,
				name,
				logicalName: record.name,
				kind: record.kind,
				title: record.title,
				description: record.description,
				badges,
				entry: record.entry,
				entryDraft: entry.record.entryDraft,
				entryVerified: entry.record.entryVerified,
				doc: record.doc,
				scope: record.scope,
				runnable: record.runnable !== false,
				enabled: record.enabled !== false,
				status: entry.row.status,
				version: record.version,
				loadCount: record.loadCount,
				runCount: record.runCount,
				loadsToRuns: h?.loadsToRuns ?? 0,
				successRate: h?.successRate ?? 0,
				successCount: record.successCount,
				failCount: record.failCount,
				consecutiveFailures: record.consecutiveFailures,
				...record.lastStatus ? { lastStatus: record.lastStatus } : {},
				skillPath: record.skillPath,
				source: record.source,
				...record.taskKey ? { taskKey: record.taskKey } : {},
				builtin: record.builtin,
				notes: h?.notes ?? []
			};
		});
		return {
			status: "listed",
			proposals: pending.map((entry) => ({
				name: entry.record.name,
				title: entry.record.title,
				description: entry.record.description,
				version: entry.record.version,
				...entry.record.taskKey ? { taskKey: entry.record.taskKey } : {},
				source: entry.record.source,
				entryDraft: entry.record.entryDraft,
				entryVerified: entry.record.entryVerified,
				...entry.record.expiresAt !== void 0 ? { expiresAt: entry.record.expiresAt } : {}
			})),
			units,
			capabilities: units.filter((unit) => unit.kind === "capability").map((unit) => ({
				name: unit.name,
				logicalName: unit.logicalName,
				title: unit.title,
				entry: unit.entry,
				doc: unit.doc,
				scope: unit.scope,
				runnable: unit.runnable,
				dryRunArg: rows.find((entry) => entry.id === unit.id)?.record.dryRunArg,
				writeConfirm: Boolean(rows.find((entry) => entry.id === unit.id)?.record.writeConfirm),
				status: unit.status,
				useCount: unit.runCount,
				runCount: unit.runCount,
				loadCount: unit.loadCount,
				loadsToRuns: unit.loadsToRuns,
				version: unit.version,
				...unit.lastStatus ? { lastStatus: unit.lastStatus } : {},
				live: liveCapabilityNames().includes(unit.name),
				entryDraft: unit.entryDraft,
				entryVerified: unit.entryVerified
			})),
			skills: units.map((unit) => ({
				name: "sm-" + unit.logicalName,
				title: unit.title,
				description: unit.description,
				version: unit.version,
				useCount: unit.loadCount,
				loadCount: unit.loadCount,
				enabled: unit.enabled,
				status: unit.status,
				path: unit.skillPath,
				source: unit.source,
				occurrences: 1
			}))
		};
	}
	if (pending.length === 0) return { status: "none" };
	const logical = args.name ? capabilityLogicalName(String(args.name)) : void 0;
	const target = (logical ? pending.find((entry) => entry.record.name === logical) : void 0) ?? pending[0];
	if (args.decline) {
		const result = await declineProposal(store, target.id);
		if (result.status === "error") return {
			status: "error",
			message: result.message
		};
		return { status: "declined" };
	}
	const result = await acceptProposal(ctx, store, target.id);
	if (result.status === "error") return {
		status: "error",
		message: result.message
	};
	deps.logger.info("supermemory: accepted proposal " + (result.name ?? target.record.name));
	return {
		status: "accepted",
		...result.name ? { tool: result.name } : {},
		message: result.message,
		entryDraft: Boolean(result.entryDraft)
	};
}
// src/tools/collab-handlers.ts
/**
* Execution handlers for hub/branch collaboration tools:
* `memory_resume`, `memory_raise_question`, and `memory_questions`.
* @module supermemory/tools/collab-handlers
*/
async function executeResume(deps, resumeNextAction, args, exec) {
	const { store } = deps;
	try {
		const cwd = exec.agent?.session?.header?.cwd;
		if (!cwd) return {
			status: "error",
			items: [],
			results: [],
			total: 0,
			message: "无法确定当前工作区。"
		};
		const ids = (args.dispatchIds ?? []).map((id) => String(id ?? "").trim()).filter(Boolean);
		const resumeDeps = {
			ctx: deps.ctx,
			store,
			logger: deps.logger
		};
		if (ids.length === 0) {
			const views = listInterruptedDispatches(store, { workspaceKey: workspaceKeyOf(cwd) });
			return {
				status: "listed",
				items: views.map((view) => ({
					dispatchId: view.dispatchId,
					...view.topicSetId ? { topicSetId: view.topicSetId } : {},
					...view.topicSetTitle ? { topicSetTitle: view.topicSetTitle } : {},
					task: view.task,
					branchSessionId: view.branchSessionId,
					branchTitle: view.branchTitle,
					hubSessionId: view.hubSessionId,
					status: view.status,
					interruptedAt: view.interruptedAt,
					...view.partial ? { partial: view.partial } : {},
					...view.groupId ? { groupId: view.groupId } : {},
					...view.resumeOf ? { resumeOf: view.resumeOf } : {}
				})),
				results: [],
				total: views.length,
				message: renderInterruptedList(views)
			};
		}
		const results = [];
		const selection = args.provider && args.model ? {
			provider: String(args.provider),
			model: String(args.model),
			...args.reasoningEffort ? { reasoningEffort: String(args.reasoningEffort) } : {}
		} : void 0;
		if (args.provider && !args.model || !args.provider && args.model) return {
			status: "error",
			items: [],
			results: [],
			total: 0,
			message: "provider 与 model 必须成对提供。"
		};
		for (const id of ids) results.push(await resumeDispatch(resumeDeps, id, {
			exec,
			...args.capabilities ? { capabilities: args.capabilities } : {},
			...selection ? { model: selection } : {},
			...args.allowFailed ? { acceptFailure: true } : {},
			...args.retrySameModel ? { retrySameModel: true } : {}
		}));
		const resumed = results.filter((row) => row.status === "resumed").length;
		const status = resumed === results.length ? "resumed" : resumed > 0 ? "partial" : "error";
		const message = results.map((row, index) => index + 1 + ". " + (row.status === "resumed" ? "✅" : "❌") + " " + row.dispatchId + "：" + row.message).join("\n");
		return {
			status,
			items: [],
			results,
			total: results.length,
			message,
			...resumed > 0 ? { nextAction: resumeNextAction } : {}
		};
	} catch (error) {
		deps.logger.warn(`supermemory: memory_resume threw: ${String(error).slice(0, 200)}`);
		return {
			status: "error",
			items: [],
			results: [],
			total: 0,
			message: `续跑异常：${String(error).slice(0, 200)}`
		};
	}
}
async function executeRaiseQuestion(deps, args, exec) {
	const sessionId = String(exec.agent?.id ?? "");
	if (!sessionId) return {
		status: "error",
		message: "无法确定当前会话。"
	};
	try {
		return await raiseQuestion(deps.store, sessionId, args);
	} catch (error) {
		deps.logger.warn(`supermemory: memory_raise_question threw: ${String(error).slice(0, 200)}`);
		return {
			status: "error",
			message: `上交失败：${String(error).slice(0, 200)}`
		};
	}
}
async function executeQuestions(deps, args, exec) {
	const { store } = deps;
	const cwd = exec.agent?.session?.header?.cwd;
	const sessionId = String(exec.agent?.id ?? "");
	if (!cwd) return {
		status: "error",
		items: [],
		total: 0,
		blocking: 0,
		resolved: 0,
		message: "无法确定当前工作区。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	const wanted = args.status === "resolved" || args.status === "all" ? args.status : "open";
	const resolveIds = (args.resolve ?? []).map((id) => String(id ?? "").trim()).filter(Boolean);
	let resolved = 0;
	if (resolveIds.length > 0) {
		const visible = new Set(questionsForHub(store, workspaceKey, sessionId || void 0, "open").map((row) => row.id));
		resolved = await resolveQuestions(store, resolveIds.filter((id) => visible.has(id)), args.answer);
	}
	const rows = questionsForHub(store, workspaceKey, sessionId || void 0, wanted);
	const items = rows.map(({ id, question }) => ({
		id,
		...question.dispatchId ? { dispatchId: question.dispatchId } : {},
		...question.topicSetId ? { topicSetId: question.topicSetId } : {},
		branchSessionId: question.branchSessionId,
		...question.branchTask ? { branchTask: question.branchTask } : {},
		title: question.title,
		question: question.question,
		...question.options.length > 0 ? { options: question.options } : {},
		severity: question.severity,
		blocking: question.blocking,
		...question.progress ? { progress: question.progress } : {},
		...question.defaultPlan ? { defaultPlan: question.defaultPlan } : {},
		status: question.status,
		createdAt: question.createdAt
	}));
	const listText = renderQuestionList(rows);
	const message = resolved > 0 ? `已标记 ${resolved} 个问题为已解决。\n\n${listText}` : listText;
	return {
		status: resolveIds.length > 0 ? "resolved" : "listed",
		items,
		total: rows.length,
		blocking: rows.filter((row) => row.question.blocking).length,
		resolved,
		message
	};
}
// src/tools/memory-handlers.ts
/**
* Execution handlers for `memory_remember`, `memory_recall`, and `memory_history`.
* @module supermemory/tools/memory-handlers
*/
async function executeRemember(deps, collectionPolicy, args, exec) {
	const { store } = deps;
	const cwd = exec.agent?.session?.header?.cwd;
	if (!cwd) return {
		status: "conflict",
		message: "无法确定当前工作区（agent 会话缺少 cwd），已拒绝写入。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	const text = String(args.text ?? "").trim();
	if (!text) return {
		status: "conflict",
		message: "text 不能为空。"
	};
	const verdict = assessConclusion(text);
	if (!verdict.ok) return {
		status: "conflict",
		message: verdict.message
	};
	const key = args.key?.trim() || void 0;
	const title = String(args.title ?? "").trim().slice(0, 48) || deriveTitle(text);
	const tags = mergeTags(normalizeTags(args.tags), tagsOfBody(text));
	if (!title) return {
		status: "conflict",
		message: "标题不能为空：请给出一句可扫读的结论标题。"
	};
	if (tags.length === 0) return {
		status: "conflict",
		message: "至少需要 1 个标签（3–8 个短词）作为检索索引。"
	};
	const now = Date.now();
	await migrateFlatMemories(store, workspaceKey, now);
	await migrateMemoryVersions(store, workspaceKey, now);
	const decisionDeps = {
		ctx: deps.ctx,
		logger: deps.logger,
		...exec.agent?.id ? { sessionId: String(exec.agent.id) } : {}
	};
	const atomic = (await splitMemoryEntries(decisionDeps, text, {
		title,
		tags
	}) ?? [{
		title,
		tags,
		text
	}]).filter((draft) => draft.text && assessConclusion(draft.text).ok);
	const entries = atomic.length > 0 ? atomic : [{
		title,
		tags,
		text
	}];
	const split = entries.length > 1;
	const stored = [];
	const updated = [];
	const duplicates = [];
	for (const entry of entries) {
		const entryTags = mergeTags(entry.tags, tags);
		const sameKey = !split && key ? findMemoryByKey(store, workspaceKey, key) : void 0;
		if (sameKey) {
			const [memoryId, existing] = sameKey;
			if (!args.collectionId && !args.collection && memoryContentUnchanged(existing, {
				title: entry.title,
				text: entry.text,
				tags: entryTags
			})) return {
				status: "duplicate",
				memoryId,
				title: existing.title ?? "",
				tags: [...existing.keywords ?? []],
				version: currentVersionOf(existing),
				...existing.collectionId ? { collectionId: existing.collectionId } : {},
				message: `该 key 已存相同内容，未重复写入（当前 v${currentVersionOf(existing)}）。`
			};
			const assignment = await resolveCollectionForEntry(store, workspaceKey, {
				title: entry.title,
				keywords: entryTags,
				text: entry.text
			}, {
				...args.collectionId ? { collectionId: String(args.collectionId) } : {},
				...args.collection ? { collection: String(args.collection) } : {},
				now,
				deps: decisionDeps,
				...collectionPolicy
			});
			if ("error" in assignment) return {
				status: "conflict",
				message: assignment.error + (assignment.candidates && assignment.candidates.length > 0 ? `候选集合：${assignment.candidates.map((c) => `「${c.title}」(${c.collectionId})`).join("、")}` : "")
			};
			const result = await updateMemoryVersioned(store, workspaceKey, memoryId, {
				title: entry.title,
				text: entry.text,
				tags: entryTags,
				...assignment.collectionId ? { collectionId: assignment.collectionId } : {}
			}, now);
			if (!result) return {
				status: "conflict",
				message: `key「${key}」对应的记忆不存在或不属于当前工作区。`
			};
			if (result.status === "unchanged") return {
				status: "duplicate",
				memoryId,
				title: existing.title ?? "",
				tags: [...existing.keywords ?? []],
				version: result.version,
				...existing.collectionId ? { collectionId: existing.collectionId } : {},
				...existing.collectionId ? { collectionTitle: assignment.title } : {},
				message: `该 key 已存相同内容，未重复写入（当前 v${result.version}）` + (assignment.title ? `（所属集合「${assignment.title}」）` : "")
			};
			if (assignment.collectionId) await touchCollection(store, assignment.collectionId, now);
			updated.push({
				memoryId,
				title: entry.title,
				text: entry.text,
				tags: entryTags,
				version: result.version,
				assignment
			});
			continue;
		}
		const existing = findMemoryConflict(store, workspaceKey, { text: entry.text });
		if (existing) {
			duplicates.push(existing);
			continue;
		}
		const assignment = await resolveCollectionForEntry(store, workspaceKey, {
			title: entry.title,
			keywords: entryTags,
			text: entry.text
		}, {
			...args.collectionId ? { collectionId: String(args.collectionId) } : {},
			...args.collection ? { collection: String(args.collection) } : {},
			now,
			deps: decisionDeps,
			...collectionPolicy
		});
		if ("error" in assignment) return {
			status: "conflict",
			message: assignment.error + (assignment.candidates && assignment.candidates.length > 0 ? `候选集合：${assignment.candidates.map((c) => `「${c.title}」(${c.collectionId})`).join("、")}` : "")
		};
		const memoryId = await createMemoryVersioned(store, workspaceKey, {
			title: entry.title,
			text: entry.text,
			tags: entryTags,
			...!split && key ? { key } : {},
			...assignment.collectionId ? { collectionId: assignment.collectionId } : {},
			sourceSessionId: String(exec.agent?.id ?? "tool"),
			sourceSeq: 0
		}, now);
		if (assignment.collectionId) await touchCollection(store, assignment.collectionId, now);
		stored.push({
			memoryId,
			title: entry.title,
			text: entry.text,
			tags: entryTags,
			assignment
		});
	}
	if (updated.length > 0 && stored.length === 0) {
		const row = updated[0];
		const tierNote = collectionTierNote(row.assignment);
		const line = renderRecordLine({
			title: row.title,
			text: row.text,
			tags: row.tags,
			collection: row.assignment.title
		});
		return {
			status: "updated",
			memoryId: row.memoryId,
			title: row.title,
			tags: row.tags,
			version: row.version,
			...row.assignment.collectionId ? { collectionId: row.assignment.collectionId } : {},
			...row.assignment.title ? { collectionTitle: row.assignment.title } : {},
			collectionTier: row.assignment.tier,
			collectionCreated: row.assignment.created,
			message: `已更新到 v${row.version}（旧版本已归档，可用 memory_history 溯源）：${tierNote === null ? line : `${tierNote} → ${line}`}`
		};
	}
	if (stored.length === 0) {
		const found = duplicates[0];
		return {
			status: "duplicate",
			memoryId: found.memoryId,
			title: found.title,
			tags: found.tags,
			...found.collectionId ? { collectionId: found.collectionId } : {},
			...found.collectionTitle ? { collectionTitle: found.collectionTitle } : {},
			...split ? { split: entries.length } : {},
			message: "相同记忆已存在，未重复写入。" + (found.collectionTitle ? `（所属集合「${found.collectionTitle}」）` : "") + (split ? `（已拆分为 ${entries.length} 条，均已存在）` : "")
		};
	}
	const first = stored[0];
	const tierNote = collectionTierNote(first.assignment);
	const lines = stored.map((row) => renderRecordLine({
		title: row.title,
		text: row.text,
		tags: row.tags,
		collection: row.assignment.title
	}));
	const skipped = duplicates.length > 0 ? `\n其中 ${duplicates.length} 条已存在，未重复写入。` : "";
	const keyNote = key && split ? `\n（拆分写入未沿用 key「${key}」：每条原子记忆是独立事实）` : "";
	return {
		status: "stored",
		memoryId: first.memoryId,
		title: first.title,
		tags: first.tags,
		version: 1,
		...first.assignment.collectionId ? { collectionId: first.assignment.collectionId } : {},
		...first.assignment.title ? { collectionTitle: first.assignment.title } : {},
		collectionTier: first.assignment.tier,
		collectionCreated: first.assignment.created,
		split: entries.length,
		entries: stored.map((row) => ({
			memoryId: row.memoryId,
			title: row.title,
			tags: row.tags,
			...row.assignment.collectionId ? { collectionId: row.assignment.collectionId } : {},
			...row.assignment.title ? { collectionTitle: row.assignment.title } : {},
			collectionTier: row.assignment.tier
		})),
		message: split ? `已拆分为 ${entries.length} 条原子记忆：\n${lines.map((line, index) => `${index + 1}. ${line}`).join("\n")}${skipped}${keyNote}` : `${tierNote === null ? `已记住：${lines[0]}` : `${tierNote}：${lines[0]}`}${keyNote}`
	};
}
async function executeRecall(deps, config, rerankCache, args, exec) {
	const { store } = deps;
	const cwd = exec.agent?.session?.header?.cwd;
	if (!cwd) return {
		items: [],
		total: 0,
		topicSets: [],
		collections: []
	};
	const workspaceKey = workspaceKeyOf(cwd);
	const query = String(args.query ?? "").trim();
	if (!query) return {
		items: [],
		total: 0,
		topicSets: [],
		collections: []
	};
	const options = {
		limit: Math.max(1, Math.min(20, Number(args.limit) || config.recall.maxItems)),
		minScore: config.recall.minScore,
		halfLifeDays: config.recall.halfLifeDays,
		now: Date.now()
	};
	const items = [];
	await migrateFlatMemories(store, workspaceKey, options.now);
	await migrateMemoryVersions(store, workspaceKey, options.now);
	const versions = /* @__PURE__ */ new Map();
	for (const entry of store.memories.entries()) {
		if (entry[1].workspaceKey !== workspaceKey || entry[1].status !== "active") continue;
		versions.set(entry[0], currentVersionOf(entry[1]));
	}
	const rerankRunner = config.recall.rerank.enabled ? createModelRerankRunner({
		ctx: deps.ctx,
		logger: deps.logger,
		...exec.agent?.id ? { sessionId: String(exec.agent.id) } : {},
		timeoutMs: config.recall.rerank.timeoutMs
	}) : void 0;
	const plan = await planRecall(store, workspaceKey, query, {
		profile: config.recall.profile,
		scenario: "tool",
		limit: options.limit,
		halfLifeDays: options.halfLifeDays,
		now: options.now,
		minScore: options.minScore,
		rerankPolicy: config.recall.rerank,
		...rerankRunner ? { rerankRunner } : {},
		...rerankRunner && rerankCache ? { rerankCache } : {}
	});
	for (const item of plan.items) items.push({
		kind: "memory",
		id: item.memoryId,
		title: item.title,
		tags: item.keywords,
		text: item.text,
		score: item.score,
		createdAt: item.createdAt,
		collectionId: item.collectionId,
		collectionTitle: item.collectionTitle,
		collectionTags: item.collectionTags,
		version: versions.get(item.memoryId) ?? 1
	});
	const explain = plan.decision.abstained ? "未检索到足够相关的记忆（" + plan.decision.reason + "）；可换关键词或查看 diagnostics。" : "按「" + plan.decision.profile + "」档位命中 " + plan.items.length + " 条记忆；不同词覆盖 " + plan.diagnostics.intentTokens + "，门控拒绝 " + (plan.diagnostics.gateRejected.distinct + plan.diagnostics.gateRejected.index + plan.diagnostics.gateRejected.score) + "，集合命中 " + plan.diagnostics.collectionsMatched + "，rerank=" + plan.diagnostics.rerank.status + "。";
	const ownTopicSetIds = topicSetIdsOf(store, workspaceKey);
	const episodes = [];
	for (const entry of store.episodes.entries()) {
		const topicSetId = entry[1].topicSetId;
		if (!topicSetId || !ownTopicSetIds.has(topicSetId)) continue;
		if (entry[1].summary) episodes.push([entry[0], entry[1]]);
	}
	for (const item of recallMemories(episodes.map(([id, episode]) => [id, {
		workspaceKey: "",
		title: "",
		text: episode.summary,
		keywords: [],
		sourceSessionId: episode.sourceSessionId,
		sourceSeq: episode.sourceSeqStart,
		status: "active",
		version: 1,
		createdAt: episode.timeStart,
		updatedAt: episode.timeEnd
	}]), query, options)) items.push({
		kind: "episode",
		id: item.memoryId,
		title: item.title,
		tags: item.keywords,
		text: item.text,
		score: item.score,
		createdAt: item.createdAt
	});
	const requirements = [];
	for (const entry of store.requirements.entries()) if (entry[1].workspaceKey === workspaceKey && entry[1].status === "open") requirements.push(entry);
	for (const item of recallMemories(requirements.map(([id, req]) => [id, {
		workspaceKey: req.workspaceKey,
		title: "",
		text: req.text,
		keywords: req.constraints,
		sourceSessionId: req.sourceSessionId,
		sourceSeq: req.sourceSeq,
		status: "active",
		version: 1,
		createdAt: req.createdAt,
		updatedAt: req.createdAt
	}]), query, options)) items.push({
		kind: "requirement",
		id: item.memoryId,
		title: item.title,
		tags: item.keywords,
		text: item.text,
		score: item.score,
		createdAt: item.createdAt
	});
	const filemap = [];
	for (const entry of store.filemap.entries()) if (entry[1].workspaceKey === workspaceKey) filemap.push(entry);
	for (const item of recallMemories(filemap.map(([key, entry]) => [key, {
		workspaceKey: entry.workspaceKey,
		title: entry.path,
		text: `${entry.role ? entry.role + "：" : ""}${entry.summary}`.trim() || entry.path,
		keywords: entry.keywords,
		sourceSessionId: "",
		sourceSeq: 0,
		status: "active",
		version: 1,
		createdAt: entry.annotatedAt,
		updatedAt: entry.annotatedAt
	}]), query, options)) items.push({
		kind: "file",
		id: item.memoryId,
		title: item.title,
		tags: item.keywords,
		text: item.text,
		score: item.score,
		createdAt: item.createdAt
	});
	items.sort((a, b) => b.score - a.score || b.createdAt - a.createdAt);
	const topicRows = listTopicSets(store, workspaceKey);
	const topicRanking = rankTopicSetsForRecall(topicRows.map(([id, topicSet]) => ({
		id,
		title: topicSet.title,
		summary: topicSet.summary,
		keywords: topicSet.keywords,
		status: topicSet.status,
		workspaceKey: topicSet.workspaceKey,
		lastActiveAt: topicSet.lastActiveAt
	})), query, {
		workspaceKey,
		maxCandidates: 5
	});
	const topicTags = new Map(topicRows.map(([id, topicSet]) => [id, [...topicSet.keywords]]));
	const topicSets = topicRanking.items.map((item) => ({
		id: item.topicSetId,
		title: item.title,
		tags: topicTags.get(item.topicSetId) ?? [],
		score: Math.round(item.normalized * 1e3) / 1e3
	}));
	const topicNote = topicSets.length > 0 ? "；topicSets 是显式查询的候选（不代表激活/归属；切换只走显式 @话题集名、/memory switch 或 memory_topicsets 的 activate）" : topicRanking.query.quality !== "ok" ? "；查询为空/过短/过泛，未返回话题候选（显式查询的宽查只放宽分数，不放宽查询质量）" : "";
	return {
		items: items.slice(0, options.limit),
		total: items.length,
		topicSets,
		collections: plan.collections.map((match) => ({
			id: match.collectionId,
			title: match.title,
			tags: match.keywords,
			score: match.score,
			tier: match.tier
		})),
		explain: explain + topicNote,
		diagnostics: plan.diagnostics
	};
}
async function executeHistory(deps, args, exec) {
	const { store } = deps;
	const cwd = exec.agent?.session?.header?.cwd;
	if (!cwd) return {
		memoryId: "",
		currentVersion: 0,
		versions: [],
		total: 0,
		message: "无法确定当前工作区（agent 会话缺少 cwd）。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	const key = args.key?.trim() || void 0;
	const memoryId = args.memoryId?.trim() || void 0;
	if (!key && !memoryId) return {
		memoryId: "",
		currentVersion: 0,
		versions: [],
		total: 0,
		message: "请给出 key 或 memoryId（二选一）。"
	};
	let found;
	if (memoryId) {
		const record = store.memories.get(memoryId);
		if (record && record.workspaceKey === workspaceKey) found = [memoryId, record];
	}
	if (!found && key) found = findMemoryByKey(store, workspaceKey, key);
	if (!found) return {
		memoryId: memoryId ?? "",
		currentVersion: 0,
		versions: [],
		total: 0,
		message: `没有找到记忆${key ? `（key「${key}」）` : `（id ${memoryId}）`}：它可能不属于当前工作区，或已被删除。`
	};
	const [id, memory] = found;
	const cap = Math.max(1, Math.min(50, Number(args.limit) || 20));
	let rows = memoryHistoryOf(store, id);
	if (rows.length === 0) {
		await migrateMemoryVersions(store, workspaceKey);
		rows = memoryHistoryOf(store, id);
	}
	const current = currentVersionOf(memory);
	const versions = rows.slice(-cap).map((row) => ({
		version: row.version,
		updatedAt: row.updatedAt,
		title: row.title ?? "",
		tags: [...row.tags ?? []],
		text: row.text,
		changeType: row.changeType,
		...row.collectionId ? { collectionId: row.collectionId } : {}
	}));
	const title = memory.title ?? "";
	const noHistory = memoryVersionsSupported(store) ? "" : "（当前存储域没有 memory_versions 表，无法提供历史）";
	const lines = versions.map((row) => `v${row.version}（${new Date(row.updatedAt).toLocaleString("zh-CN", { hour12: false })}，${row.changeType}）${row.title ? ` ${row.title}` : ""}：${clipMarked(String(row.text ?? ""), 80)}`);
	return {
		memoryId: id,
		title,
		currentVersion: current,
		versions,
		total: versions.length,
		message: `「${title || id}」共 ${versions.length} 个版本（当前 v${current}）${noHistory}：\n${lines.join("\n") || "（无历史行）"}`
	};
}
// src/tools/topicset-handlers.ts
async function executeTopicsets(ctx, deps, args, exec) {
	const { store } = deps;
	const cwd = exec.agent?.session?.header?.cwd;
	if (!cwd) return {
		items: [],
		total: 0,
		status: "error",
		message: "无法确定当前工作区。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	const sessionId = String(exec.agent?.id ?? "");
	const action = args.action ?? "list";
	if (action !== "list" && !sessionId) return {
		items: [],
		total: 0,
		status: "error",
		message: "无法确定当前会话，显式激活/取消未执行。"
	};
	if (action === "deactivate") return {
		items: [],
		total: 0,
		status: "ok",
		message: (await deactivateTopicSet(store, sessionId)).message
	};
	if (action === "activate") {
		if (!String(args.topicSet ?? "").trim()) return {
			items: [],
			total: 0,
			status: "error",
			message: "action=activate 需要 topicSet=<话题集名称>；未改变激活集。"
		};
		const result = await switchTopicSet(store, {
			sessionId,
			workspaceKey,
			name: String(args.topicSet).trim()
		}, {
			ctx,
			logger: deps.logger
		});
		const active = getRouting(store, sessionId)?.activeTopicSetId;
		return {
			items: [],
			total: 0,
			status: result.ok ? "ok" : "error",
			message: result.message,
			...active ? { activeTopicSetId: active } : {}
		};
	}
	const toItem = (id, topicSet) => ({
		id,
		title: topicSet.title,
		tags: topicSet.keywords,
		summary: topicSet.summary,
		sessions: topicSet.members.length,
		branches: topicSet.members.length,
		...topicSet.defaultModel ? { model: `${topicSet.defaultModel.provider}/${topicSet.defaultModel.model}` } : {}
	});
	if (args.topicSetId) {
		const topicSet = store.topicsets.get(String(args.topicSetId));
		if (!topicSet || topicSet.workspaceKey !== workspaceKey) return {
			items: [],
			total: 0
		};
		return {
			items: [toItem(String(args.topicSetId), topicSet)],
			total: 1
		};
	}
	const items = listTopicSets(store, workspaceKey).map(([id, topicSet]) => toItem(id, topicSet));
	return {
		items,
		total: items.length
	};
}
async function executeNewTopicset(deps, args, exec) {
	const { store } = deps;
	const cwd = exec.agent?.session?.header?.cwd;
	const sessionId = String(exec.agent?.id ?? "");
	if (!cwd || !sessionId) return {
		status: "error",
		message: "无法确定当前会话。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	let model;
	if (args.askModel !== false) model = await askDefaultModel(deps.model, exec.agent);
	const title = clipEllipsis(String(args.title ?? "").trim(), 60);
	if (!title.trim()) return {
		status: "error",
		message: "标题不能为空。"
	};
	const tags = mergeTags(normalizeTags(args.tags), tagsOfBody(`${title} ${args.summary ?? ""}`, { shortFactGuard: false }));
	const topicSetId = await createTopicSet(store, {
		workspaceKey,
		title,
		keywords: tags,
		summary: String(args.summary ?? "").slice(0, 500),
		...model ? { defaultModel: model } : {}
	});
	await setRouting(store, sessionId, {
		activeTopicSetId: topicSetId,
		driftCount: 0
	});
	const explicitTags = normalizeTags(args.tags);
	if (explicitTags.length === 0 || !String(args.summary ?? "").trim()) try {
		await fillTopicShapeOnCreate({
			ctx: deps.ctx,
			store,
			logger: deps.logger
		}, topicSetId, "", {
			tags: explicitTags.length === 0,
			summary: !String(args.summary ?? "").trim()
		});
	} catch (error) {
		deps.logger.warn("supermemory: topic-set shape generation skipped: " + String(error).slice(0, 160));
	}
	noteTopicSetActivated({
		ctx: deps.ctx,
		store,
		logger: deps.logger
	}, topicSetId);
	const stored = store.topicsets.get(topicSetId);
	return {
		status: "created",
		topicSetId,
		title: stored?.title ?? title,
		tags: stored?.keywords ?? tags,
		...model ? { model: `${model.provider}/${model.model}` } : {}
	};
}
async function executeSetModel(deps, args) {
	if (!args.provider || !args.model) {
		const { models } = await enumerateModels(deps.ctx);
		return {
			status: "catalog",
			catalog: models.slice(0, 40)
		};
	}
	if (!args.topicSetId && !args.branchSessionId) return {
		status: "error",
		message: "必须指定 topicSetId 或 branchSessionId。"
	};
	const result = await applyModelSelection(deps.model, {
		topicSetId: args.topicSetId,
		branchSessionId: args.branchSessionId
	}, {
		provider: String(args.provider),
		model: String(args.model),
		...args.reasoningEffort ? { reasoningEffort: String(args.reasoningEffort) } : {}
	});
	if (result.error) return {
		status: "error",
		message: result.error
	};
	if (!result.applied) return {
		status: "error",
		message: "未找到目标。"
	};
	return {
		status: "applied",
		applied: result.applied,
		live: result.live
	};
}
// src/tools.ts
/** Attach all tools; returns the effect disposer. */
async function attachTools(ctx, deps, config) {
	const { store } = deps;
	const tools = await loadHostModule("@deepseek-ai/dsh-tools");
	const disposers = [];
	const rerankCache = config.recall.rerank.enabled ? createRerankCache() : void 0;
	const writePolicy = collectionWritePolicy(config.recall.profile);
	if (config.rememberEnabled) disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_remember",
		description: "将一条【结论性】事实记忆写入 SuperMemory：跨会话持久、按工作区隔离。只记结论——可复用的事实、决策、约定、构建命令、文件用途；禁止记录过程流水账（先做了什么、执行了哪些命令、第几步、工具调用日志、大段输出），这些留在会话里。必须同时给出 title + tags + 正文：标题是一句可扫读的结论（≤48 字），标签是 3–8 个短词（检索索引），正文自包含。过长（>1500 字）或明显是步骤/命令日志的内容会被拒绝，请先改写成结论。记忆按「记忆集合 + 条目」组织：集合归属由大模型在候选集合中判定（加到某个已有集合，还是新建一个；无模型时退化为标题/标签/正文相似度匹配，高/中相似直接复用该集合并追加条目，低相似才新建集合）；可用 collection 指定集合标题、collectionId 指定集合 id。一条写入若含多个事实，会先被整形为多条原子记忆（每条独立标题/标签/正文，最多 5 条，回执的 entries 逐条说明归入哪个集合）。版本控制（R30）：同一 key 且内容不同 → 就地更新该记忆并 version+1（旧版本归档进 memory_versions，可用 memory_history 溯源）；同一 key 且内容相同 → 幂等返回、不升版；无 key → 新建 v1 并写入历史。",
		parameters: {
			text: {
				type: "string",
				required: true,
				description: "结论正文（自包含、可复用的事实/决策；不要过程流水账）"
			},
			key: {
				type: "string",
				description: "可选稳定键；同一事实更新时传相同 key"
			},
			title: {
				type: "string",
				required: true,
				description: "结论标题（≤48 字）：一句可扫读的话，检索时权重最高"
			},
			tags: {
				type: "array",
				required: true,
				description: "标签（3–8 个短词）：检索索引，与正文分离",
				items: { type: "string" }
			},
			collection: {
				type: "string",
				description: "可选：目标记忆集合标题（同名/相似集合会被复用，否则以该标题新建）"
			},
			collectionId: {
				type: "string",
				description: "可选：目标记忆集合 id（必须已存在）"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: [
							"stored",
							"updated",
							"conflict",
							"duplicate"
						],
						required: true
					},
					memoryId: { type: "string" },
					title: { type: "string" },
					tags: {
						type: "array",
						items: { type: "string" }
					},
					version: {
						type: "integer",
						description: "当前记忆的版本号（同 key 更新后为升版后的新版本）"
					},
					collectionId: {
						type: "string",
						description: "所属记忆集合 id"
					},
					collectionTitle: {
						type: "string",
						description: "所属记忆集合标题"
					},
					collectionTier: {
						type: "string",
						enum: [
							"high",
							"medium",
							"low",
							"explicit",
							"llm"
						],
						description: "复用档位：high/medium=命中已有集合，llm=模型判定，low=新建集合，explicit=调用方指定"
					},
					collectionCreated: {
						type: "boolean",
						description: "本次是否新建了集合"
					},
					split: {
						type: "integer",
						description: "本次写入被拆分为几条原子记忆（1=未拆分）"
					},
					entries: {
						type: "array",
						description: "逐条原子记忆的写入结果（各自的内存 id/标题/标签/所属集合）",
						items: {
							type: "object",
							properties: {
								memoryId: { type: "string" },
								title: { type: "string" },
								tags: {
									type: "array",
									items: { type: "string" }
								},
								collectionId: {
									type: "string",
									description: "所属记忆集合 id"
								},
								collectionTitle: {
									type: "string",
									description: "所属记忆集合标题"
								},
								collectionTier: {
									type: "string",
									enum: [
										"high",
										"medium",
										"low",
										"explicit",
										"llm"
									],
									description: "复用档位：high/medium=命中已有集合，llm=模型判定，low=新建集合，explicit=调用方指定"
								}
							},
							additionalProperties: false
						}
					},
					message: {
						type: "string",
						required: true
					},
					conflict: {
						type: "object",
						properties: {
							memoryId: {
								type: "string",
								required: true
							},
							text: {
								type: "string",
								required: true
							}
						},
						additionalProperties: false
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => [{
				type: "text",
				text: String(value.message ?? "")
			}]
		},
		execute: (args, exec) => executeRemember(deps, writePolicy, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_recall",
		description: "检索 SuperMemory：结论性事实记忆（memories）、归档梗概（episodes）、需求（requirements）与项目文件地图（filemap），按当前工作区隔离，关键词 + 时间衰减规则评分。回答\"之前说过什么/做过什么\"类问题前先用本工具检索；记忆只存结论，不是过程日志。记忆采用两级检索：先按查询匹配「记忆集合」，再在集合内精选条目（标题×4/标签×3/正文×1 + 集合级上下文），命中的记忆条目会带上所属集合的 id/标题/标签与 version（当前版本号；历史版本用 memory_history 溯源）；collections 是命中的记忆集合（按分排序）。返回的 topicSets 是**显式查询**得到的相关话题候选（同一候选层与排序；具体查询可宽查，空/短/通用词查询不返回候选；只是候选）。候选不等于激活或归属：不要因为命中就新建/切换话题集；需要归属时用返回的 id 显式派发，要切换当前对话的激活集只能由用户显式 @话题集名、执行 /memory switch，或调用 memory_topicsets 的 activate。",
		parameters: {
			query: {
				type: "string",
				required: true,
				description: "检索问题或关键词"
			},
			limit: {
				type: "integer",
				description: `返回条数上限，默认 ${config.recall.maxItems}`
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					items: {
						type: "array",
						required: true,
						items: {
							type: "object",
							properties: {
								kind: {
									type: "string",
									enum: [
										"memory",
										"episode",
										"requirement",
										"file"
									],
									required: true
								},
								id: {
									type: "string",
									required: true
								},
								title: {
									type: "string",
									description: "标题：检索命中的索引字段，优先阅读"
								},
								tags: {
									type: "array",
									items: { type: "string" },
									description: "标签"
								},
								text: {
									type: "string",
									required: true,
									description: "正文"
								},
								version: {
									type: "integer",
									description: "当前记忆的版本号（仅 memory 类条目）"
								},
								collectionId: {
									type: "string",
									description: "所属记忆集合 id（未归集时为空）"
								},
								collectionTitle: {
									type: "string",
									description: "所属记忆集合标题"
								},
								collectionTags: {
									type: "array",
									items: { type: "string" },
									description: "所属记忆集合标签"
								},
								score: {
									type: "number",
									required: true
								},
								createdAt: { type: "integer" }
							},
							additionalProperties: false
						}
					},
					total: {
						type: "integer",
						required: true
					},
					topicSets: {
						type: "array",
						description: "显式查询返回的相关话题候选（同一候选层/排序；具体查询可宽查，低质量查询为空；只是候选，不代表激活或归属）",
						items: {
							type: "object",
							properties: {
								id: {
									type: "string",
									required: true
								},
								title: {
									type: "string",
									required: true
								},
								tags: {
									type: "array",
									items: { type: "string" }
								},
								score: {
									type: "number",
									required: true
								}
							},
							additionalProperties: false
						}
					},
					collections: {
						type: "array",
						description: "命中的记忆集合（两级检索第一级，按匹配分排序）",
						items: {
							type: "object",
							properties: {
								id: {
									type: "string",
									required: true
								},
								title: {
									type: "string",
									required: true
								},
								tags: {
									type: "array",
									items: { type: "string" }
								},
								score: {
									type: "number",
									required: true
								},
								tier: {
									type: "string",
									enum: [
										"high",
										"medium",
										"low"
									]
								}
							},
							additionalProperties: false
						}
					},
					explain: {
						type: "string",
						description: "一句话说明：命中几条、门控拒绝多少、集合/rerank 状态（不含正文）"
					},
					diagnostics: {
						type: "object",
						description: "结构化诊断：只含 id/hash/计数，不落正文",
						properties: {
							queryHash: { type: "string" },
							queryTokens: { type: "integer" },
							intentTokens: { type: "integer" },
							candidateCount: { type: "integer" },
							collectionsMatched: { type: "integer" },
							abstained: { type: "boolean" },
							reason: { type: "string" },
							budgetUsedTokens: { type: "integer" },
							gateRejected: {
								type: "object",
								properties: {
									distinct: { type: "integer" },
									index: { type: "integer" },
									score: { type: "integer" },
									total: { type: "integer" }
								},
								additionalProperties: false
							},
							rerank: {
								type: "object",
								properties: {
									status: { type: "string" },
									changed: { type: "integer" }
								},
								additionalProperties: false
							},
							injected: {
								type: "array",
								items: {
									type: "object",
									properties: {
										id: {
											type: "string",
											required: true
										},
										score: { type: "number" },
										collectionBoost: { type: "number" },
										reason: { type: "string" }
									},
									additionalProperties: false
								}
							}
						},
						additionalProperties: false
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const items = value.items ?? [];
				const topicSets = value.topicSets ?? [];
				const collections = value.collections ?? [];
				const collectionHint = collections.length > 0 ? `\n相关记忆集合：${collections.map((c) => c.title).join("、")}` : "";
				const hint = (topicSets.length > 0 ? `\n相关话题集（显式查询候选，不代表激活/归属）：${topicSets.map((topicSet) => topicSet.title).join("、")}` : "") + collectionHint;
				const explain = value.explain ? `\n${value.explain}` : "";
				if (items.length === 0) return [{
					type: "text",
					text: `（未检索到相关记忆）${hint}${explain}`
				}];
				return [{
					type: "text",
					text: items.map((item, i) => `${i + 1}. ${renderRecordLine({
						title: item.title,
						text: item.text,
						tags: item.tags,
						collection: item.collectionTitle
					})}`).join("\n") + hint
				}];
			}
		},
		execute: (args, exec) => executeRecall(deps, config, rerankCache, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_history",
		description: "查看一条记忆的全部历史版本（版本号/时间/标题/标签/正文/changeType），用于溯源「这个结论以前是什么」。入参 key 或 memoryId 二选一（都不传时返回空）。memory_recall 只返回当前版本；本工具返回该记忆的完整版本序列。",
		parameters: {
			key: {
				type: "string",
				description: "记忆的稳定键（与 memory_remember 的 key 一致）"
			},
			memoryId: {
				type: "string",
				description: "记忆 id（memory_recall 回执里的 id）"
			},
			limit: {
				type: "integer",
				description: "返回版本数上限，默认 20"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					memoryId: {
						type: "string",
						required: true
					},
					title: {
						type: "string",
						description: "当前标题"
					},
					currentVersion: {
						type: "integer",
						required: true
					},
					versions: {
						type: "array",
						required: true,
						description: "全部历史版本（按版本号升序；最后一条即当前版本）",
						items: {
							type: "object",
							properties: {
								version: {
									type: "integer",
									required: true
								},
								updatedAt: {
									type: "integer",
									required: true
								},
								title: { type: "string" },
								tags: {
									type: "array",
									items: { type: "string" }
								},
								text: {
									type: "string",
									required: true
								},
								changeType: {
									type: "string",
									enum: [
										"create",
										"update",
										"migrate"
									]
								},
								collectionId: { type: "string" }
							},
							additionalProperties: false
						}
					},
					total: {
						type: "integer",
						required: true
					},
					message: {
						type: "string",
						required: true
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => [{
				type: "text",
				text: String(value.message ?? "")
			}]
		},
		execute: (args, exec) => executeHistory(deps, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_topicsets",
		description: "列出当前工作区的话题集（标题/梗概/分支状态/默认模型），或查看单个话题集的详情。显式动作（唯一会改变当前对话激活集的工具入口）：action=activate 且 topicSet=<名称> 做规范化唯一匹配后激活/恢复（重名只列候选、不切换）；action=deactivate 取消激活（保留历史归属）。注意：列表/候选不等于激活；用户没显式要求时不要自行激活或新建重复集。",
		parameters: {
			topicSetId: {
				type: "string",
				description: "可选；提供则返回该话题集详情"
			},
			action: {
				type: "string",
				enum: [
					"list",
					"activate",
					"deactivate"
				],
				description: "默认 list；activate/deactivate 是显式用户动作"
			},
			topicSet: {
				type: "string",
				description: "action=activate 时的名称（规范化精确匹配；也接受标题+空格的唯一前缀）"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					items: {
						type: "array",
						required: true,
						items: {
							type: "object",
							properties: {
								id: {
									type: "string",
									required: true
								},
								title: {
									type: "string",
									required: true
								},
								tags: {
									type: "array",
									items: { type: "string" },
									description: "标签（keywords）"
								},
								summary: {
									type: "string",
									required: true,
									description: "正文/梗概"
								},
								sessions: {
									type: "integer",
									required: true,
									description: "该话题集下的会话数"
								},
								branches: {
									type: "integer",
									required: true,
									description: "同 sessions（兼容字段）"
								},
								model: { type: "string" }
							},
							additionalProperties: false
						}
					},
					total: {
						type: "integer",
						required: true
					},
					status: {
						type: "string",
						enum: ["ok", "error"],
						description: "显式动作结果；list 时为 ok"
					},
					activeTopicSetId: {
						type: "string",
						description: "当前会话的激活话题集 id（未激活时缺省）"
					},
					message: {
						type: "string",
						description: "显式动作的回执（拒绝/歧义/取消都会说明）"
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				if (v.status === "error") return [{
					type: "text",
					text: v.message ?? "操作失败。"
				}];
				const items = value.items ?? [];
				if (v.message && items.length === 0) return [{
					type: "text",
					text: v.message
				}];
				if (items.length === 0) return [{
					type: "text",
					text: "（当前工作区暂无话题集）"
				}];
				return [{
					type: "text",
					text: items.map((i) => {
						const count = i.sessions ?? i.branches ?? 0;
						const tags = i.tags && i.tags.length > 0 ? ` ｜标签: ${i.tags.join("、")}` : "";
						return `- 【${i.title}】${count} 个会话${i.model ? " · " + i.model : ""}${tags}${i.summary ? "：" + clipMarked(i.summary, 80) : ""}`;
					}).join("\n")
				}];
			}
		},
		execute: (args, exec) => executeTopicsets(ctx, deps, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_new_topicset",
		description: "为当前讨论新建一个话题集（可按提示选择默认模型），并立即激活。必须同时给出 title + tags + summary，不要只给标题：标题是一句可扫读的话，标签是 3–8 个检索短词，正文说明这个话题集到底要做什么。显式开新话题时使用；不确定时先 memory_topicsets 查看已有话题集。",
		parameters: {
			title: {
				type: "string",
				required: true,
				description: "话题集标题（简短）"
			},
			tags: {
				type: "array",
				description: "标签（3–8 个短词）：检索索引，必填建议；缺省会用标题/摘要派生",
				items: { type: "string" }
			},
			summary: {
				type: "string",
				description: "正文/梗概（≤500 字）：这个话题集到底要做什么，必填建议"
			},
			askModel: {
				type: "boolean",
				description: "是否询问默认模型；默认询问"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: ["created", "error"],
						required: true
					},
					topicSetId: { type: "string" },
					title: { type: "string" },
					tags: {
						type: "array",
						items: { type: "string" }
					},
					model: { type: "string" },
					message: { type: "string" }
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				if (v.status === "created") return [{
					type: "text",
					text: `已创建并激活话题集『${v.title ?? ""}』${v.tags && v.tags.length > 0 ? "（标签：" + v.tags.join("、") + "）" : ""}${v.model ? "（默认模型 " + v.model + "）" : ""}`
				}];
				return [{
					type: "text",
					text: v.message ?? "创建失败。"
				}];
			}
		},
		execute: (args, exec) => executeNewTopicset(deps, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_dispatch",
		description: "把实质工作异步派发到话题集的分支会话（在全新对话中执行，不在主对话框直接完成操作）：插件先落账，随即唤醒分支并立即返回回执，本会话（中枢）不阻塞。分支完成后结果会以 relay 形式主动送回本会话。中枢只做判断、派发与汇总：不要自己读改文件/跑命令，把操作交给分支。简单问答不要派发——上下文卡/recall 能答的中枢直接答。需求多或复杂时用 tasks[] 拆成多个分支并行协同：每个任务一个独立分支，全部到达终态后只回送一次汇总，失败成员单独标注；并行组里的任务必须自包含、互不依赖，不要把一个可拆分的大任务塞进单个分支串行做。mode 语义：auto（默认）复用空闲的匹配分支、否则新建，绝不在忙碌分支里合并另一个任务；continue 显式续派同一条分支（忙则排队，用于同一任务的后续）；fork 从父分支最近已完成轮次开新分支；new 强制新建。分支归属话题集、可被同一话题集下的多个中枢复用/共享（不按中枢隔离）；不要为同一件工作反复新建分支造成重复或分裂。话题集匹配（未显式给 topicSetId 且本会话没有激活话题集时）：插件按任务与同工作区现有话题集的相似度三档处置——高相似：直接复用该话题集（不新建，回执注明复用了哪个集）；中等相似：不派发也不新建，返回 need-confirm 与候选列表（id/标题/分数），中枢应立即用 ask_user_question 转问用户：复用哪个候选（用户选定后带 topicSetId 重新派发）、强制新建（forceNewTopicSet=true）还是改述任务；低相似/无候选：才自动新建（标题=任务首行）。跨工作区的话题集绝不参与匹配。可选 purpose：用一句话显式声明本任务的「用途」（如「修复构建脚本」「验证 R63 全量冒烟」）。不填时插件从任务文本派生用途指纹；用途判定决定 auto 是否复用：同一用途的直接后续才复用，主题相近但职责不同会新建分支并附前序结论摘要，用途不明确一律新建。一次性验证类任务传 kind:\"verify\"：归入「<工作区目录名> · 验证」话题集（优先复用已有的），不要为每次验证新建话题集。派发前优先考虑复用已有话题集；确认必须开新话题时才用 forceNewTopicSet=true，不要人为制造碎片化。capabilities 在派发前设定分支的能力边界（写进分支首条消息并尽量用 tools.restrict 落实）：full=与中枢一致（可读写文件 + 跑命令，改代码/构建/验证时用）；read-write=可读改文件但不能跑命令（默认，纯代码编辑/审阅改动用）；read=只读审阅（不能写文件、不能跑命令，只做分析/评审）；minimal=最小（只读文件 + memory_* / send_message / wait_agent，做汇总或轻量核对）。派发前先想清楚是否需要改代码/跑命令，不要一律用 full。分支遇到需要用户裁决的问题会用 memory_raise_question 上交中枢（永不直接问用户）；收到 relay 或用户新消息时用 memory_questions 汇总所有分支的问题，再用 ask_user_question 一次提问。R61 错误闸门：分支发生额度/配额/鉴权/模型路由等确定性错误时，插件会回送真实错误并生成阻塞问题；在用户裁决前本工具会拒绝新的派发。先用 memory_questions 汇总询问，用户选定后调用 memory_resume 带 dispatchId 与 provider/model（可选 reasoningEffort）继续原分支。R24 收口：本工具立即返回回执、不阻塞；拿到回执后请直接结束本轮回复——不要调用 wait_agent 等分支、不要轮询分支状态。分支完成后 relay 会作为新消息自动送达本会话并开启新一轮对话，届时再汇总转述。",
		parameters: {
			task: {
				type: "string",
				description: "单个任务描述（自包含）；与 tasks 二选一"
			},
			tasks: {
				type: "array",
				description: "多个任务描述（2 个以上）→ 并行组，全部终态后单次汇总回送",
				items: { type: "string" }
			},
			topicSetId: {
				type: "string",
				description: "目标话题集；省略则用本会话当前激活的话题集"
			},
			forceNewTopicSet: {
				type: "boolean",
				description: "强制新建话题集（绕过相似度匹配复用）；默认 false"
			},
			kind: {
				type: "string",
				enum: ["verify"],
				description: "任务性质：verify=一次性验证，归入「<工作区目录名> · 验证」话题集（优先复用已有的）"
			},
			mode: {
				type: "string",
				enum: [
					"auto",
					"continue",
					"fork",
					"new"
				],
				description: "分支获取方式；默认 auto"
			},
			purpose: {
				type: "string",
				description: "可选：显式声明本任务的用途（如「修复构建脚本」）。不填则由任务文本派生用途指纹；用途是 auto 复用的判定依据（同一用途的直接后续才复用，职责不同会新建并附前序结论摘要）。"
			},
			capabilities: {
				type: "string",
				enum: [
					"read",
					"read-write",
					"full",
					"minimal"
				],
				description: "分支能力边界（默认 read-write）：full=读写+命令（改代码/构建用）；read-write=读写无命令（默认）；read=只读审阅；minimal=只读+记忆/汇总类工具。越界由插件在分支作用域内限制。"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: [
							"dispatched",
							"error",
							"need-confirm"
						],
						required: true
					},
					dispatchId: { type: "string" },
					branchSessionId: { type: "string" },
					groupId: { type: "string" },
					topicSetId: { type: "string" },
					message: { type: "string" },
					candidates: {
						type: "array",
						items: {
							type: "object",
							properties: {
								id: { type: "string" },
								title: { type: "string" },
								score: { type: "number" }
							},
							additionalProperties: false
						}
					},
					reason: { type: "string" },
					action: {
						type: "string",
						enum: [
							"reused",
							"continued",
							"new",
							"forked"
						]
					},
					reused: {
						type: "object",
						description: "复用/续派时：被复用分支、累计复用次数（仅观测，不封存）、用途是否一致",
						properties: {
							branchSessionId: {
								type: "string",
								required: true
							},
							reuseCount: { type: "integer" },
							purposeMatch: { type: "boolean" }
						},
						additionalProperties: false
					},
					dimensions: {
						type: "object",
						description: "两个相关性维度分别报告（主题相似度 / 任务连续性），不合并成单一总分",
						properties: {
							topicSimilarity: {
								type: "string",
								enum: [
									"high",
									"mid",
									"low"
								]
							},
							continuity: {
								type: "string",
								enum: [
									"high",
									"mid",
									"low"
								]
							}
						},
						additionalProperties: false
					},
					candidatesConsidered: {
						type: "integer",
						description: "参与判定的候选分支数"
					},
					rejected: {
						type: "array",
						description: "未通过硬门槛的候选及其原因（busy/last-failed/last-interrupted/sealed/capability-mismatch/branch-purpose-unclear）",
						items: {
							type: "object",
							properties: {
								branchSessionId: {
									type: "string",
									required: true
								},
								why: {
									type: "string",
									required: true
								}
							},
							additionalProperties: false
						}
					},
					nextAction: { type: "string" },
					branches: {
						type: "array",
						items: {
							type: "object",
							properties: {
								branchSessionId: { type: "string" },
								task: {
									type: "string",
									required: true
								},
								status: {
									type: "string",
									required: true
								},
								action: {
									type: "string",
									enum: [
										"reused",
										"continued",
										"new",
										"forked"
									]
								}
							},
							additionalProperties: false
						}
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				if (v.status === "need-confirm") {
					const lines = [v.message ?? "任务与现有话题集中等相似，尚未派发，等待用户裁决。"];
					if (v.candidates && v.candidates.length > 0) {
						lines.push("候选话题集：");
						v.candidates.forEach((row, index) => {
							lines.push(`${index + 1}. 『${row.title ?? ""}』（${row.id ?? ""}${row.score !== void 0 ? `，分数 ${row.score}` : ""}）`);
						});
					}
					if (v.reason) lines.push("判定理由：" + v.reason);
					return [{
						type: "text",
						text: lines.join("\n")
					}];
				}
				if (v.status === "dispatched") {
					const lines = [v.message ?? `已派发到分支 ${v.branchSessionId}；完成后结果会主动送回本会话。`];
					if (v.nextAction) lines.push(v.nextAction);
					if (v.branches && v.branches.length > 0) {
						lines.push("分支清单：");
						v.branches.forEach((row, index) => {
							lines.push(`${index + 1}. ${row.status === "dispatched" ? "✅" : "❌"} ${clipMarked(String(row.task ?? ""), 40)}${row.branchSessionId ? ` → ${row.branchSessionId}` : ""}`);
						});
					}
					return [{
						type: "text",
						text: lines.join("\n")
					}];
				}
				return [{
					type: "text",
					text: v.message ?? "派发失败。"
				}];
			}
		},
		async execute(args, exec) {
			try {
				return await runDispatch(deps.dispatch, args, exec);
			} catch (error) {
				deps.logger.warn(`supermemory: memory_dispatch threw: ${String(error).slice(0, 200)}`);
				return {
					status: "error",
					message: `派发异常：${String(error).slice(0, 200)}`
				};
			}
		}
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_resume",
		description: "继续被中断的任务（插件重载/关闭或 DSH 退出导致；分支会话已保留，未删除）。无参 = 返回被中断任务清单（dispatchId、话题集、任务摘要、分支会话标识、中断时间、已完成部分）；带 dispatchIds（可多个）= 续跑指定任务：优先续接被保留的分支会话（同一会话同一日志续投「原始任务 + 已完成部分」），会话无法恢复时才带同样上下文重派发到新分支，并用 resumeOf/resumedBy 在台账关联原 dispatchId。已交付、仍在进行中的任务不会被续跑。R61：自主失败（例如额度/配额/鉴权/模型路由错误）经用户裁决后可续跑——传 allowFailed=true，并用 provider/model（可选 reasoningEffort）指定修改后的模型；确定性错误不允许 retrySameModel=true（原模型重试），可重试的瞬时错误才允许。续跑会携带原任务、已完成部分和真实错误上下文，避免重复已完成副作用。R24 收口：续跑同样立即返回、不阻塞；返回后请直接结束本轮回复，不要 wait_agent 或轮询等待分支——分支完成后 relay 会自动开启新一轮对话。",
		parameters: {
			dispatchIds: {
				type: "array",
				description: "要续跑的 dispatchId（多个）；省略 = 只返回被中断任务清单",
				items: { type: "string" }
			},
			capabilities: {
				type: "string",
				enum: [
					"read",
					"read-write",
					"full",
					"minimal"
				],
				description: "续跑分支能力边界（默认 read-write，与 memory_dispatch 一致）"
			},
			provider: {
				type: "string",
				description: "R61：用户裁决后的新模型 provider（配合 model 使用）"
			},
			model: {
				type: "string",
				description: "R61：用户裁决后的新模型 id（配合 provider 使用）"
			},
			reasoningEffort: {
				type: "string",
				description: "R61：新模型的思考强度（留空=模型默认；会按模型能力校验）"
			},
			allowFailed: {
				type: "boolean",
				description: "R61：允许续跑自主失败的派发（仅在用户已回答模型错误问题后使用）"
			},
			retrySameModel: {
				type: "boolean",
				description: "R61：原模型重试（仅适合可重试错误；确定性额度/鉴权/路由错误禁止）"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: [
							"listed",
							"resumed",
							"partial",
							"error"
						],
						required: true
					},
					items: {
						type: "array",
						required: true,
						items: {
							type: "object",
							properties: {
								dispatchId: {
									type: "string",
									required: true
								},
								topicSetId: { type: "string" },
								topicSetTitle: { type: "string" },
								task: {
									type: "string",
									required: true
								},
								branchSessionId: {
									type: "string",
									required: true
								},
								branchTitle: {
									type: "string",
									required: true
								},
								hubSessionId: {
									type: "string",
									required: true
								},
								status: {
									type: "string",
									required: true
								},
								interruptedAt: {
									type: "integer",
									required: true
								},
								partial: { type: "string" },
								groupId: { type: "string" },
								resumeOf: { type: "string" }
							},
							additionalProperties: false
						}
					},
					results: {
						type: "array",
						required: true,
						items: {
							type: "object",
							properties: {
								dispatchId: {
									type: "string",
									required: true
								},
								status: {
									type: "string",
									required: true
								},
								mode: { type: "string" },
								newDispatchId: { type: "string" },
								branchSessionId: { type: "string" },
								message: {
									type: "string",
									required: true
								}
							},
							additionalProperties: false
						}
					},
					total: {
						type: "integer",
						required: true
					},
					message: {
						type: "string",
						required: true
					},
					nextAction: { type: "string" }
				},
				additionalProperties: false
			},
			render: (_args, value) => [{
				type: "text",
				text: String(value.message ?? "")
			}]
		},
		execute: (args, exec) => executeResume(deps, RESUME_NEXT_ACTION, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_raise_question",
		description: "【仅分支会话使用】把需要用户裁决的问题结构化上交中枢，由中枢汇总所有分支的问题后统一向用户提问。分支不要直接向用户提问、也不要因为提问而卡住不干活：非阻塞问题（blocking=false，默认）上交后继续按最合理解释推进并完成实质工作，把做出的假设写进最终汇报；只有真正阻断、非用户裁决无法继续时才 blocking=true，并同时给出 progress（已完成进度）与 defaultPlan（默认备选方案）。中枢不要调用本工具——中枢需要用户裁决时直接用 ask_user_question。",
		parameters: {
			title: {
				type: "string",
				required: true,
				description: "问题标题（≤80 字）：一句可扫读的话"
			},
			question: {
				type: "string",
				required: true,
				description: "要用户裁决的具体问题（写清背景与取舍）"
			},
			options: {
				type: "array",
				items: { type: "string" },
				description: "可选：给用户的候选答案（每个一句）"
			},
			severity: {
				type: "string",
				enum: [
					"low",
					"medium",
					"high"
				],
				description: "可选：严重度，默认 medium"
			},
			blocking: {
				type: "boolean",
				description: "是否阻塞：true=非用户裁决无法继续（应同时给 progress 与 defaultPlan）；默认 false"
			},
			progress: {
				type: "string",
				description: "可选：已完成的进度（阻塞时必填，便于中枢向用户说明代价）"
			},
			defaultPlan: {
				type: "string",
				description: "可选：用户不裁决时分支将采用的默认备选方案（阻塞时必填）"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: ["recorded", "error"],
						required: true
					},
					questionId: { type: "string" },
					dispatchId: { type: "string" },
					blocking: { type: "boolean" },
					message: {
						type: "string",
						required: true
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => [{
				type: "text",
				text: String(value.message ?? "")
			}]
		},
		execute: (args, exec) => executeRaiseQuestion(deps, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_questions",
		description: "【中枢汇总用】列出 / 结清分支通过 memory_raise_question 上交的问题：含来源分支、是否阻塞、已完成进度与默认备选方案。收到 relay 或用户新消息时先调用本工具，把各分支的问题去重、按主题合并成一份清单，再用 ask_user_question 一次向用户提问；非阻塞问题且分支已按最合理解释完成时不必提问，在汇报里列出假设即可。用户答复后用 resolve 传入问题 id 结清（可带 answer），再用 memory_dispatch 把裁决派回对应分支。",
		parameters: {
			status: {
				type: "string",
				enum: [
					"open",
					"resolved",
					"all"
				],
				description: "要列出的话题状态；默认 open（待处理）"
			},
			resolve: {
				type: "array",
				items: { type: "string" },
				description: "可选：已向用户提问/已裁决的问题 id，传入即标记 resolved"
			},
			answer: {
				type: "string",
				description: "可选：用户答复原文，随 resolve 一起记录"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: [
							"listed",
							"resolved",
							"error"
						],
						required: true
					},
					items: {
						type: "array",
						required: true,
						items: {
							type: "object",
							properties: {
								id: {
									type: "string",
									required: true
								},
								dispatchId: { type: "string" },
								topicSetId: { type: "string" },
								branchSessionId: {
									type: "string",
									required: true
								},
								branchTask: { type: "string" },
								title: {
									type: "string",
									required: true
								},
								question: {
									type: "string",
									required: true
								},
								options: {
									type: "array",
									items: { type: "string" }
								},
								severity: { type: "string" },
								blocking: {
									type: "boolean",
									required: true
								},
								progress: { type: "string" },
								defaultPlan: { type: "string" },
								status: {
									type: "string",
									required: true
								},
								createdAt: { type: "integer" }
							},
							additionalProperties: false
						}
					},
					total: {
						type: "integer",
						required: true
					},
					blocking: {
						type: "integer",
						required: true
					},
					resolved: { type: "integer" },
					message: {
						type: "string",
						required: true
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => [{
				type: "text",
				text: String(value.message ?? "")
			}]
		},
		execute: (args, exec) => executeQuestions(deps, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_set_model",
		description: "设置话题集默认模型或单个分支的模型覆盖（含思考强度 reasoningEffort）。省略 provider/model 时返回当前可用的providers/models 目录供选择（运行时枚举，可能为空——空目录时可直接自由输入）。思考强度按该精确模型的能力校验：不支持的档位会被拒绝，留空表示使用模型默认。",
		parameters: {
			topicSetId: {
				type: "string",
				description: "按话题集设置（默认模型）"
			},
			branchSessionId: {
				type: "string",
				description: "按分支设置（覆盖）"
			},
			provider: {
				type: "string",
				description: "提供方 id"
			},
			model: {
				type: "string",
				description: "模型 id"
			},
			reasoningEffort: {
				type: "string",
				description: "可选推理强度"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: [
							"applied",
							"catalog",
							"error"
						],
						required: true
					},
					applied: { type: "string" },
					live: { type: "boolean" },
					catalog: {
						type: "array",
						items: {
							type: "object",
							properties: {
								provider: {
									type: "string",
									required: true
								},
								id: {
									type: "string",
									required: true
								},
								name: {
									type: "string",
									required: true
								}
							},
							additionalProperties: false
						}
					},
					message: { type: "string" }
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				if (v.status === "applied") return [{
					type: "text",
					text: `已设置模型：${v.applied}`
				}];
				if (v.status === "catalog") return [{
					type: "text",
					text: `可用模型目录：${(v.catalog ?? []).map((m) => `${m.provider}/${m.id}`).join("、") || "（空——可直接自由输入 provider 与 model）"}`
				}];
				return [{
					type: "text",
					text: v.message ?? "设置失败。"
				}];
			}
		},
		execute: (args) => executeSetModel(deps, args)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_scan",
		description: "扫描当前工作区的文件并刷新项目地图（filemap）：规则化标注角色、按 hash 失效陈旧条目。之后 memory_recall 能回答\"这个文件干什么\"。等价于 /memory scan。",
		parameters: {},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: ["scanned", "error"],
						required: true
					},
					scanned: { type: "integer" },
					added: { type: "integer" },
					stale: { type: "integer" },
					total: { type: "integer" },
					message: { type: "string" }
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				if (v.status === "scanned") return [{
					type: "text",
					text: `扫描 ${v.scanned} 个文件：新增 ${v.added}，失效/更新 ${v.stale}，当前共 ${v.total} 条。`
				}];
				return [{
					type: "text",
					text: v.message ?? "扫描失败。"
				}];
			}
		},
		execute: (_args, exec) => executeScan(deps, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_export",
		description: "把当前工作区的 SuperMemory 内容（激活话题集、事实记忆、未完成需求、归档梗概、项目文件地图）导出为 Markdown 文件（写入工作区根目录的 .supermemory-export.md），供 git 共享。等价于 /memory export。",
		parameters: {},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: ["exported", "error"],
						required: true
					},
					path: { type: "string" },
					memories: { type: "integer" },
					requirements: { type: "integer" },
					files: { type: "integer" },
					message: { type: "string" }
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				return [{
					type: "text",
					text: v.status === "exported" ? `已导出到 ${v.path}` : v.message ?? "导出失败。"
				}];
			}
		},
		execute: (_args, exec) => executeExport(deps, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_ui",
		description: "打开 SuperMemory 可视化管理台（Plan A）：返回当前可用的管理台 URL（含一次性令牌）。用户要求「可视化管理记忆 / 打开记忆面板 / 记忆管理台」时调用本工具，并把返回的 URL 原样作为 Markdown 链接交付；管理台未启用时不要反复重试，退回 /memory 命令族即可。",
		parameters: {},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: ["ready", "unavailable"],
						required: true
					},
					url: { type: "string" },
					port: { type: "integer" },
					message: { type: "string" }
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				return [{
					type: "text",
					text: v.status === "ready" ? `记忆管理台：${v.url}` : v.message ?? "管理台不可用。"
				}];
			}
		},
		execute: (_args, exec) => executeUi(exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "memory_toolize",
		description: "重复工作的固化入口（R50/R52 单一能力：知识面 .dsh/capabilities/<name>.md + 执行面 sm_cap_<name>）：① 列出待接受提案、能力与仅知识草稿；② accept/decline 处理提案（接受后创建能力；高置信入口草稿必须人工「启用执行」才会 runnable）；③ register 注册/更新能力：给 entry 产可执行能力（固定入口，默认预演、写操作 confirm=true），不给 entry 则仅知识（六节知识面文件，事实块自动维护；会话里用 sm_cap_doc 读取）；④ enabled + name 同时启停知识面与执行面；⑤ refresh-builtin 刷新内置能力与健康度；⑥ cleanup 清理历史工具序列行/待处理提案/宽泛序列信号并归档工具序列壳子 skill（幂等、可回滚）。执行面绝不自动执行；能力连续失败时更新事实块/文档而不是绕过闸门。" + CAPABILITY_ROUTING_RULES,
		parameters: {
			accept: {
				type: "boolean",
				description: "接受一个待处理提案（缺省第一个；可用 name 指定）"
			},
			decline: {
				type: "boolean",
				description: "拒绝一个待处理提案（缺省第一个；可用 name 指定）"
			},
			register: {
				type: "boolean",
				description: "注册/更新能力：给 entry 产可执行能力；不给 entry 产仅知识能力"
			},
			skill: {
				type: "boolean",
				description: "register 时强制仅知识（即使给了 entry 也不注册执行面）"
			},
			body: {
				type: "string",
				description: "知识面正文（Markdown 六节）；缺省生成骨架。事实块由插件自动维护，块外散文保留"
			},
			whenToUse: {
				type: "string",
				description: "保留参数（R48 兼容）：知识面何时加载由 description 表达"
			},
			enabled: {
				type: "boolean",
				description: "配合 name：同时启用/停用知识面与执行面"
			},
			name: {
				type: "string",
				description: "逻辑名（字母/数字/-/_，如 git-sync-supermemory）：工具名派生 sm_cap_git_sync_supermemory，知识面文件派生 <名称>.md"
			},
			title: {
				type: "string",
				description: "标题（人类可读）"
			},
			description: {
				type: "string",
				description: "路由描述（知识面/执行面共用）：写清「何时用/何时优先用它」，这是模型路由依据，短而具体"
			},
			entry: {
				type: "string",
				description: "入口命令，如 \"pnpm git:sync\"（固定入口，不接受任意参数透传）"
			},
			doc: {
				type: "string",
				description: "文档路径（相对仓库根），如 \"docs/git-sync.md\""
			},
			scope: {
				type: "string",
				description: "适用范围：入口命令的执行目录，如 \"F:\\10-SuperMemory\"（通常是仓库根）"
			},
			runnable: {
				type: "boolean",
				description: "是否允许执行；缺省 true（有 entry 时）"
			},
			dryRunArg: {
				type: "string",
				description: "预演参数，如 \"--dry-run\"；定义后默认预演执行"
			},
			writeConfirm: {
				type: "boolean",
				description: "true=真实执行可能写远端/改状态，必须显式 confirm=true"
			},
			tags: {
				type: "array",
				description: "标签（3–8 个短词，检索索引）",
				items: { type: "string" }
			},
			refreshBuiltin: {
				type: "boolean",
				description: "刷新内置能力：store 缺失则播种、旧于内置版本则升级（现场更新保留），并返回差异报告与各能力健康度（含执行/加载次数与转化率）"
			},
			cleanup: {
				type: "boolean",
				description: "R50 清理：退役历史工具序列行（不注册）、清空待处理提案、清理宽泛序列信号、归档工具序列壳子 skill（移到 <skills 根>-archive，可回滚）；幂等"
			},
			changelog: {
				type: "string",
				description: "register 同名更新时的一行变更说明（写入 changelog，最新在前；缺省自动生成）"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: [
							"listed",
							"accepted",
							"declined",
							"none",
							"registered",
							"refreshed",
							"cleaned",
							"error"
						],
						required: true
					},
					archived: {
						type: "array",
						items: {
							type: "object",
							properties: {
								name: {
									type: "string",
									required: true
								},
								root: {
									type: "string",
									required: true
								},
								archivePath: {
									type: "string",
									required: true
								}
							},
							additionalProperties: false
						}
					},
					archivedCount: { type: "integer" },
					archivedSkills: { type: "integer" },
					retiredComposites: { type: "integer" },
					clearedProposals: { type: "integer" },
					prunedSignals: { type: "integer" },
					pendingBefore: { type: "integer" },
					pendingAfter: { type: "integer" },
					expiredProposals: { type: "integer" },
					retired: {
						type: "array",
						items: { type: "string" }
					},
					archiveRoots: {
						type: "array",
						items: {
							type: "object",
							properties: {
								root: {
									type: "string",
									required: true
								},
								scanned: { type: "integer" },
								archived: { type: "integer" }
							},
							additionalProperties: false
						}
					},
					pending: {
						type: "array",
						items: {
							type: "object",
							properties: {
								pattern: {
									type: "string",
									required: true
								},
								count: {
									type: "integer",
									required: true
								}
							},
							additionalProperties: false
						}
					},
					proposals: {
						type: "array",
						items: {
							type: "object",
							properties: {
								name: {
									type: "string",
									required: true
								},
								title: { type: "string" },
								description: {
									type: "string",
									required: true
								},
								version: { type: "integer" },
								taskKey: { type: "string" },
								source: { type: "string" },
								entryDraft: { type: "string" },
								entryVerified: { type: "boolean" },
								expiresAt: { type: "integer" }
							},
							additionalProperties: false
						}
					},
					units: {
						type: "array",
						items: {
							type: "object",
							properties: {
								id: {
									type: "string",
									required: true
								},
								name: {
									type: "string",
									required: true
								},
								logicalName: {
									type: "string",
									required: true
								},
								kind: {
									type: "string",
									required: true
								},
								title: { type: "string" },
								description: { type: "string" },
								badges: {
									type: "array",
									items: { type: "string" }
								},
								entry: { type: "string" },
								entryDraft: { type: "string" },
								entryVerified: { type: "boolean" },
								doc: { type: "string" },
								scope: { type: "string" },
								runnable: { type: "boolean" },
								enabled: { type: "boolean" },
								status: { type: "string" },
								version: { type: "integer" },
								loadCount: { type: "integer" },
								runCount: { type: "integer" },
								loadsToRuns: { type: "number" },
								successRate: { type: "number" },
								successCount: { type: "integer" },
								failCount: { type: "integer" },
								consecutiveFailures: { type: "integer" },
								lastStatus: { type: "string" },
								skillPath: { type: "string" },
								source: { type: "string" },
								taskKey: { type: "string" },
								builtin: { type: "boolean" },
								notes: {
									type: "array",
									items: { type: "string" }
								}
							},
							additionalProperties: false
						}
					},
					tool: { type: "string" },
					message: { type: "string" },
					entryDraft: { type: "boolean" },
					capabilities: {
						type: "array",
						items: {
							type: "object",
							properties: {
								name: {
									type: "string",
									required: true
								},
								logicalName: { type: "string" },
								title: { type: "string" },
								entry: { type: "string" },
								doc: { type: "string" },
								scope: { type: "string" },
								runnable: { type: "boolean" },
								dryRunArg: { type: "string" },
								writeConfirm: { type: "boolean" },
								status: { type: "string" },
								useCount: { type: "integer" },
								runCount: { type: "integer" },
								loadCount: { type: "integer" },
								loadsToRuns: { type: "number" },
								version: { type: "integer" },
								lastStatus: { type: "string" },
								live: { type: "boolean" },
								entryDraft: { type: "string" },
								entryVerified: { type: "boolean" }
							},
							additionalProperties: false
						}
					},
					skills: {
						type: "array",
						items: {
							type: "object",
							properties: {
								name: {
									type: "string",
									required: true
								},
								title: { type: "string" },
								description: {
									type: "string",
									required: true
								},
								version: { type: "integer" },
								useCount: { type: "integer" },
								loadCount: { type: "integer" },
								enabled: { type: "boolean" },
								status: { type: "string" },
								path: { type: "string" },
								source: { type: "string" },
								occurrences: { type: "integer" }
							},
							additionalProperties: false
						}
					},
					builtin: {
						type: "object",
						properties: {
							seeded: {
								type: "array",
								items: { type: "string" }
							},
							upgraded: {
								type: "array",
								items: { type: "string" }
							},
							current: {
								type: "array",
								items: { type: "string" }
							},
							localNewer: {
								type: "array",
								items: { type: "string" }
							},
							otherWorkspace: { type: "integer" },
							health: {
								type: "array",
								items: {
									type: "object",
									properties: {
										name: {
											type: "string",
											required: true
										},
										kind: { type: "string" },
										builtin: { type: "boolean" },
										builtinVersion: { type: "integer" },
										version: { type: "integer" },
										entry: { type: "string" },
										entryDraft: { type: "string" },
										entryVerified: { type: "boolean" },
										runCount: { type: "integer" },
										loadCount: { type: "integer" },
										loadsToRuns: { type: "number" },
										successRate: { type: "number" },
										useCount: { type: "integer" },
										successCount: { type: "integer" },
										failCount: { type: "integer" },
										consecutiveFailures: { type: "integer" },
										lastStatus: { type: "string" },
										docMissing: { type: "boolean" },
										scopeMissing: { type: "boolean" },
										live: { type: "boolean" },
										notes: {
											type: "array",
											items: { type: "string" }
										}
									},
									additionalProperties: false
								}
							}
						},
						additionalProperties: false
					}
				},
				additionalProperties: false
			},
			render: renderToolizeOutput
		},
		execute: (args, exec) => executeToolize(ctx, deps, args, exec)
	})));
	disposers.push(ctx.tools.register(tools.defineTool({
		name: "sm_cap_doc",
		description: "按需读取一个固化能力的知识面正文（SuperMemory 单能力：知识面 + 执行面 sm_cap_*）。仅在中枢/分支会话需要具体步骤、判断标准或失败坑时调用；能力索引卡里的 name 直接填进来。可选 section 只返回某个「## 小节」。只返回 enabled 且可读取的能力；停用/不存在会明确报错。R55 职责边界：本工具对中枢只读（判断能力是否适用）；执行面 sm_cap_* 在中枢被 HUB_CAPABILITY_EXEC_DENIED 拒绝，要用 memory_dispatch 派发到分支执行。普通会话（非中枢/非分支）调用会被明确拒绝。不要用宿主 skill 工具加载固化能力——第三方 skill 才走 skill 目录。成功加载会给该能力 loadCount+1。",
		parameters: {
			name: {
				type: "string",
				required: true,
				description: "能力逻辑名（如 git-sync-supermemory），或 sm_cap_* / sm-* 形式"
			},
			section: {
				type: "string",
				description: "可选：只取某个二级小节（如「关键坑」「验证方式」）"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: ["ok", "error"],
						required: true
					},
					message: {
						type: "string",
						required: true
					},
					name: { type: "string" },
					title: { type: "string" },
					body: { type: "string" },
					factsBlock: { type: "string" },
					entry: { type: "string" },
					scope: { type: "string" },
					dryRunArg: { type: "string" },
					writeConfirm: { type: "boolean" },
					whenToUse: { type: "string" },
					loadCount: { type: "integer" },
					headings: {
						type: "array",
						items: { type: "string" }
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				if (v.status === "error") return [{
					type: "text",
					text: "能力加载失败：" + String(v.message ?? "未知错误")
				}];
				const head = "能力：" + (v.name ?? "") + (v.title ? "（" + v.title + "）" : "") + "\n" + (v.whenToUse ? "何时用：" + v.whenToUse + "\n" : "") + (v.entry ? "执行面：" + v.entry + "\n" : "执行面：仅知识\n");
				const facts = v.factsBlock ? "\n\n" + v.factsBlock : "";
				return [{
					type: "text",
					text: head + "\n" + String(v.body ?? "") + facts
				}];
			}
		},
		async execute(args, exec) {
			const { callerCwdOf, loadCapabilityDoc } = await import("./capability-aPnHSeq2.js").then((n) => n.t);
			const cwd = callerCwdOf(exec.agent);
			const workspaceKey = cwd ? workspaceKeyOf(cwd) : exec.agent ? "unknown" : void 0;
			const result = await loadCapabilityDoc(store, workspaceKey, String(args.name ?? ""), typeof args.section === "string" && args.section.trim() ? args.section : void 0);
			if (result.status === "error") return {
				status: "error",
				message: result.message,
				...result.headings ? { headings: result.headings } : {}
			};
			return {
				status: "ok",
				message: result.message,
				name: result.name,
				title: result.title,
				body: result.body,
				factsBlock: result.factsBlock,
				entry: result.entry,
				scope: result.scope,
				dryRunArg: result.dryRunArg,
				writeConfirm: result.writeConfirm,
				whenToUse: result.whenToUse,
				loadCount: result.loadCount,
				...result.headings ? { headings: result.headings } : {}
			};
		}
	})));
	return () => {
		for (const dispose of disposers) dispose();
	};
}
// src/hub-role-text.ts
/**
* R55: the hub session's role prompt, kept in its own module so the wording is
* testable without importing the host runtime (index.ts owns the plugin boot).
*
* Injected ONLY when the initiating agent is a hub of its workspace (a
* top-level session that belongs to no topic set). Branches must never receive
* this text, or they would refuse the very work they were dispatched to do.
*
* Deliberately a SOFT convention: the hub keeps read-only tools; the runtime
* guard (role-guard.ts) is the hard layer. R55 adds the capability-check step:
* read the knowledge face with memory_toolize + sm_cap_doc, then DISPATCH the
* execution — a hub calling sm_cap_* is refused with HUB_CAPABILITY_EXEC_DENIED.
* R63 (Q12-Q17) replaces the old "idle-first / reuse-count" branch guidance:
* auto reuse is a same-duty direct continuation; a related but different duty
* becomes a NEW branch with a bounded handoff summary.
* @module supermemory/hub-role-text
*/
const HUB_ROLE_TEXT = [
	injectionTitle("hubRole"),
	"- 你是中枢会话：只做判断、派发（memory_dispatch）与汇总（收到 relay 结果后转述给用户）。",
	"- 不要直接读改文件、执行命令、跑构建或长篇推理——这些操作交给分支会话完成；你的价值是定义清楚任务与边界，再整合结果。",
	"- 工具白名单（默认拒绝）：你只能调用白名单内的工具；不在名单内的（含未来新增工具）会被运行时直接拒绝，需要某项时可在超级记忆面板「中枢权限」页签勾选启用（保存后下一个工具调用即生效）。",
	"- 派发时先设定能力：要改代码/跑命令用 capabilities=full；只审阅用 read；纯代码编辑用 read-write；汇总/轻量核对用 minimal。",
	"- 需求多或复杂（多个独立子任务、多个方向调研、互相可并行的修复）时，用 memory_dispatch 的 tasks[] 一次拆成多个分支并行协同：",
	"  每个任务一个独立分支，全部到达终态后只回送一次汇总，失败成员会单独标注；不要把一个可拆分的大任务塞进单个分支串行做。",
	"  并行组里的每个任务必须自包含（写清目标、范围、验收），彼此不要依赖同一文件的并发修改。",
	"- 系统上下文会注入「" + injectionTitle("branch") + "」卡：它列出你已拉起的分支（标题/标签/状态/话题集/是否被多个中枢共享），本轮**候选决策**命中的话题集还会带出其分支清单（标题/标签/状态/最后活动）；先看它再决定派发。",
	"- 分支归属话题集，可被同一话题集下的其他中枢复用/共享：同一任务的直接后续用 mode=continue（忙则排队）；mode=auto 只在「同一用途、最近交付健康、能力一致、未封存、且是直接后续」时复用既有分支。",
	"- 新建分支不是失败：主题相近但职责不同、或相关性处于灰色区间时，插件会新建分支并把前序结论摘要交给它；不要为了「少建分支」把不同职责塞进同一分支，也不要重复创建同一任务的分支。",
	"- 复用/新建由插件按「用途指纹 + 主题相似度 + 任务连续性」判定，不按分支空闲时间、也不设复用次数上限；派发回执会写明复用原因或新建理由，按回执继续即可。",
	"- 系统上下文会注入「" + injectionTitle("capability") + "」卡（仅中枢/分支会话）：只列能力名、何时用与徽标；需要具体步骤/坑时调用 sm_cap_doc（name 即卡里的能力名），不要用宿主 skill 工具加载固化能力。第三方 skill（ego-browser/office 等）仍走宿主 skill 目录。",
	"- 每轮对话按这条路由检索再动手：① 先读 recall 卡里的相关记忆（历史结论/约定/构建命令/文件用途）；② 看话题候选/激活卡（候选只是提示，**不等于已激活或归属**）；③ 按候选/激活话题集检索其下分支会话（面板/管理台可看全部）；④ 最后才决定：同一任务直接续派（mode=continue）、交给插件按同一用途判断复用（mode=auto），或显式全新分支（mode=new）。",
	"- 能力检查（R55）：动手前先用 memory_toolize 看 units（名称/徽标/何时用/入口是否待验证），需要细节时用 sm_cap_doc 读取知识面正文判断是否适用；sm_cap_doc 对中枢只读。",
	"- 确认要执行能力时不要自己调用 sm_cap_*（中枢执行会被 HUB_CAPABILITY_EXEC_DENIED 拒绝）：用 memory_dispatch 派发到分支，任务文本里写明能力名 + 是否先预演 + 写操作需 confirm=true；分支回报后你只做汇总。",
	"- 归属话题集由**显式意图**决定：用户显式 @话题集名、/memory switch，或 memory_topicsets 的 activate。派发时显式传 topicSetId 只记录归属、不激活（D2）；sticky 只继承已激活的会话，归档/跨区/连续低相关挂起的激活不会被继承。候选命中不代表归属，不要因为候选就新建同名/重复话题集。",
	"- memory_dispatch / memory_resume 返回回执后，立即结束本轮回复：不要调用 wait_agent 等分支、不要轮询分支状态、也不要边等边做无关工作把本轮挂住。",
	"- 原因：分支不是中枢 subagent 树的成员，wait_agent 等不到它们；在本轮内等待只会让分支 relay 在队列里排队，把中枢回合卡住。",
	"- 分支完成后 relay 会作为新消息自动送回本会话并开启新一轮对话；届时再调用 memory_questions 汇总未决问题、把结果转述给用户。",
	"- 同一轮可以连续派发多个任务（含 tasks[] 并行组），全部派发完成后一次性结束本轮回复。",
	"- 分支不会直接问用户：它们的疑问通过 memory_raise_question 上交到你。收到 relay 或用户新消息时，先调用 memory_questions 查看所有未解决问题（含仍在工作的分支）。",
	"- 汇总问题：去重、按主题合并成一份清单，标注来源分支 / 是否阻塞 / 已完成进度 / 默认备选方案，然后用 ask_user_question **一次**向用户提问；不要逐个转发。",
	"- 用户答复后用 memory_questions 的 resolve 结清（可带 answer），再把裁决用 memory_dispatch 派回对应分支。",
	"- 分支已按最合理解释完成、问题不阻塞时不必提问：在汇报里列出它做的假设即可。",
	"- 纯问答、简单确认、记忆检索类问题不必派发，直接答。",
	"- 写入记忆只记结论：memory_remember 里放可复用的事实/决策/约定（跨会话仍然成立）；不要写过程流水账（先做了什么、执行了哪些命令、第几步、工具日志）。",
	"- memory_recall 的 topicSets 是**显式查询候选**：可据其 id 直接派发（只记归属），但不要据此声称已激活，也不要用「命中即激活」去新建重复集。"
].join("\n");
// src/role-guard.ts
/**
* R32 需求①② / R33 需求②④⑤⑧ / R36 需求①② — harden the hub/branch division
* of labour in RUNTIME CODE.
*
* Three rules used to live only in the hub role prompt / DEV-NOTES SOP:
*   1. only a hub (or the GUI) may reload this plugin; a branch that disables
*     then enables `include:supermemory` kills its own agent in the same
*     millisecond (R31 empirical evidence);
*   2. a hub only judges and dispatches; it must not perform the work itself.
*
* Both are enforced through DSH's monotonic `ctx.tools.guard()` seam: the guard
* runs after every pre-execute policy and before the tool body, so a denial is
* final and cannot be turned back into permission by another listener.
*
* R33 fixes:
*   - role resolution is delegated to {@link resolveRole} (positive hub marks,
*     workspace-scoped, branch wins) instead of "top-level = hub";
*   - the decision is TOTAL: any resolution/store failure still denies
*     `plugin_manager` mutations (fail-closed) and ALLOWS ordinary tools, and
*     reports the failure through the caller's warning sink;
*   - a denial carries a structured `info.code` (ToolGuardDenial), so callers
*     and durable diagnostics can identify the rule without parsing prose.
*
* R36 需求①② — the hub model becomes a WHITELIST (default deny). The R33
* blacklist (20 hands-on tools) allowed every tool nobody had thought of, which
* is exactly how a hub drifts into doing the work itself with a future tool.
* Now a hub may call a tool ONLY when it is on the workspace whitelist
* ({@link isHubAllowedTool}); everything else — including unknown/new tools —
* is denied with `HUB_TOOL_NOT_IN_ALLOWLIST`. The whitelist is read per call
* through {@link readHubPolicy}, which NEVER throws and degrades to the
* built-in default (with a warning) so the dispatch link cannot be broken by a
* missing row, and cannot be widened by an unreadable store.
*
* What is intentionally NOT denied:
*   - `run_code` is the PTC transport a hub uses to call `memory_dispatch`;
*     denying it would also deny the dispatch path. Direct Node APIs inside a
*     program are a host-level capability (documented in DEV-NOTES §42/§43).
*   - read-only / light tools stay available to every role through the default
*     whitelist, so a hub can still judge and summarise.
* @module supermemory/role-guard
*/
/** Exact refusal for a branch that tries to reload this plugin. */
const BRANCH_RELOAD_DENIED = "分支会话不能重载插件，请由中枢会话执行（plugin_manager 的禁用/启用会终止当前分支）。";
/** Exact refusal for a non-branch, non-hub session that tries plugin management. */
const NON_HUB_RELOAD_DENIED = "只有中枢会话可以重载插件，请由中枢会话执行（当前会话不是中枢）。";
/** Exact guidance for a hub whose tool is not on the whitelist (R36). */
function hubToolNotAllowed(toolName) {
	return "该工具「" + toolName + "」不在中枢白名单中：可在超级记忆面板「中枢权限」页签勾选启用（中枢默认拒绝白名单以外的工具，未来新增工具同样默认拒绝）。中枢只做派发与收线，执行请用 memory_dispatch 派发给分支。";
}
/**
* R55: exact refusal for a hub that tries to RUN a capability. Deliberately
* distinct from the generic allowlist wording (which suggests ticking a panel
* checkbox): there is no checkbox that makes a hub run a capability — the tool
* is hidden from the hub's surface and the only correct move is to dispatch.
*/
function hubCapabilityExecDenied(toolName) {
	return "中枢不能执行固化能力；请用 memory_dispatch 派发到分支，任务里写明能力名、是否先预演、写操作需 confirm=true。（被拒绝的工具：" + toolName + "）";
}
/** Refusal when any session attempts to run a capability outside its workspace/scope. */
function capabilityWorkspaceDenied(toolName, targetWorkspace) {
	return "固化能力「" + toolName + "」属于其他工作区" + (targetWorkspace ? "（" + targetWorkspace + "）" : "") + "，当前会话工作区不允许跨工作区调用（工作区隔离）。";
}
/**
* R55: exact refusal for an ordinary (non-hub, non-branch) session reading a
* capability knowledge face. The tool stays registered on purpose so the model
* gets this explanation instead of a bare `UNKNOWN_TOOL`.
*/
const CAPABILITY_DOC_ROLE_DENIED = "固化能力知识面（sm_cap_doc）只允许中枢/分支会话读取：当前会话既不是中枢也不是分支，不能读取能力正文；请在对应话题集的中枢或分支会话中查看（普通会话仍可使用宿主 skill 目录里的第三方 skill）。";
/** Structured identity name recorded on every denial (ToolErrorInfo.name). */
const GUARD_ERROR_NAME = "supermemory:role-guard";
/** Build one denial (one place for the name/code shape). */
function guardDenial(reason, code) {
	return {
		reason,
		info: {
			name: GUARD_ERROR_NAME,
			code
		}
	};
}
/** `plugin_manager` actions that change the profile (all non-list actions). */
const PLUGIN_MANAGEMENT_PURE_ACTIONS = /* @__PURE__ */ new Set([
	"list_plugins",
	"list_bundles",
	"list_version_exemptions"
]);
/**
* R35: the old exported `isBranchSession` projection was removed. Production had
* no caller, but its export invited a SECOND branch authority next to
* {@link resolveRole} — exactly the drift that left route.ts missing
* `dispatches.branchSessionId`. Callers use `resolveRole(store, agent).role`
* directly (route.ts, panel badge, dispatch, guard).
*/
/** Whether a tool call is a profile mutation through the host plugin manager. */
function isPluginManagementMutation(toolName, args) {
	if (toolName !== "plugin_manager") return false;
	const action = typeof args === "object" && args !== null ? String(args.action ?? "") : "";
	return !PLUGIN_MANAGEMENT_PURE_ACTIONS.has(action);
}
/**
* The pure, TOTAL guard decision.
*
* @param store - durable plugin store (undefined until the domain opens).
* @param agent - the Agent on whose behalf the call runs.
* @param toolName - the model-facing tool name.
* @param args - parsed tool arguments.
* @param warn - optional warning sink (a store/role/policy failure is logged,
*   never silent). The decision still returns: plugin_manager stays denied,
*   every other tool stays allowed.
* @returns a structured denial, or undefined to allow the call.
*/
function roleGuardDecision(store, agent, toolName, args, warn) {
	if (!store) return void 0;
	let role = "other";
	try {
		const resolution = resolveRole(store, agent);
		role = resolution.role;
		if (resolution.reason === "resolution-error") warn?.("supermemory: role guard resolution failed (store read); ordinary tools stay allowed, plugin_manager stays denied");
	} catch (error) {
		try {
			warn?.("supermemory: role guard resolution failed; plugin_manager stays denied, other tools allowed: " + String(error).slice(0, 160));
		} catch {}
		return isPluginManagementMutation(toolName, args) ? guardDenial(NON_HUB_RELOAD_DENIED, "NON_HUB_RELOAD_DENIED") : void 0;
	}
	if (toolName === "sm_cap_doc") {
		if (role !== "hub" && role !== "branch") return guardDenial(CAPABILITY_DOC_ROLE_DENIED, "CAPABILITY_DOC_ROLE_DENIED");
		return;
	}
	if (role === "hub" && isCapabilityExecutionTool(toolName)) return guardDenial(hubCapabilityExecDenied(toolName), "HUB_CAPABILITY_EXEC_DENIED");
	if (agent && isCapabilityExecutionTool(toolName) && store.toolMemory) try {
		const matching = capabilityRows(store).filter((entry) => isExecutable(entry.record) && capabilityToolName(entry.record.name) === toolName);
		if (matching.length > 0) {
			const cwd = callerCwdOf(agent);
			const callerWs = cwd ? workspaceKeyOf(cwd) : "unknown";
			if (!matching.some((entry) => {
				if (!capabilityAppliesToWorkspace(entry.record, callerWs, entry.row.workspaceKey)) return false;
				if (entry.record.scope && (!cwd || !scopeContains(entry.record.scope, cwd))) return false;
				return true;
			})) return guardDenial(capabilityWorkspaceDenied(toolName, matching[0]?.row.workspaceKey || matching[0]?.record.scope), "CAPABILITY_WORKSPACE_DENIED");
		}
	} catch {}
	if (toolName === "plugin_manager" && isPluginManagementMutation(toolName, args)) {
		if (role === "branch") return guardDenial(BRANCH_RELOAD_DENIED, "BRANCH_RELOAD_DENIED");
		if (role !== "hub") return guardDenial(NON_HUB_RELOAD_DENIED, "NON_HUB_RELOAD_DENIED");
	}
	if (role === "hub") {
		const policy = readHubPolicy(store, agentWorkspaceKey(agent), warn);
		if (!isHubAllowedTool(toolName, policy)) return guardDenial(hubToolNotAllowed(toolName), "HUB_TOOL_NOT_IN_ALLOWLIST");
	}
}
/**
* Repair the live, plugin-owned hubs that have no model (idempotent).
*
* Returns the audit outcome; never throws. Callers log `details`/"failed".
*/
function repairPluginHubModels(deps, options = {}) {
	const { ctx, store, logger } = deps;
	const outcome = {
		scanned: 0,
		live: 0,
		repaired: 0,
		skipped: 0,
		failed: [],
		details: []
	};
	const limit = Math.max(1, Math.min(500, Math.floor(Number(options.limit) || 64)));
	let agents;
	try {
		agents = ctx.get?.("agents");
	} catch {
		agents = void 0;
	}
	if (!agents || typeof agents.get !== "function") return outcome;
	let rows = [];
	try {
		rows = [...store.hubs?.entries?.() ?? []];
	} catch {
		outcome.failed.push({
			sessionId: "(table)",
			reason: "hub table unreadable"
		});
		return outcome;
	}
	for (const [sessionId, record] of rows) {
		if (outcome.scanned >= limit) break;
		outcome.scanned += 1;
		let agent;
		try {
			agent = agents.get(sessionId);
		} catch {
			agent = void 0;
		}
		if (!agent) {
			outcome.skipped += 1;
			continue;
		}
		outcome.live += 1;
		if (readAgentSelection(agent)) {
			outcome.skipped += 1;
			continue;
		}
		try {
			const ensured = ensureAgentModel({
				ctx,
				store
			}, {
				agent,
				kind: "hub",
				...record?.workspaceKey ? { workspaceKey: record.workspaceKey } : {},
				...agentCwdOf(agent) ? { cwd: agentCwdOf(agent) } : {}
			});
			if (!ensured.ok || ensured.action !== "applied") {
				outcome.skipped += 1;
				continue;
			}
			outcome.repaired += 1;
			const line = sessionId + " ← " + describeSelection(ensured.selection) + "（来源：" + sourceLabel(ensured.source ?? "none") + "）";
			outcome.details.push(line);
			logger.info("supermemory: model repair " + line);
		} catch (error) {
			outcome.failed.push({
				sessionId,
				reason: String(error).slice(0, 160)
			});
			logger.warn("supermemory: model repair failed for " + sessionId + ": " + String(error).slice(0, 160));
		}
	}
	return outcome;
}
// src/index.ts
const name = "supermemory";
/** Services this plugin consumes; the fiber stays PENDING until all exist. */
const inject = [
	"sessions",
	"tools",
	"storageDomain",
	"sessionPersistence",
	"commands",
	"systemPrompt",
	"userQuestions",
	"agents",
	"workspaceRegistry"
];
/**
* Project the plugin Config onto the tool-ization knobs (one place, so the
* maintenance loop and the boot cleanup never disagree).
*
* R49: the pair below governs PENDING PROPOSALS ONLY. No configuration value
* can make the automatic entrances register a composite anymore — that path was
* removed, and memory_toolize accept / register are the only two entrances.
*/
function toolizeConfig(config) {
	return {
		enabled: config.maintenance.autoComposite || config.maintenance.autoToolize,
		autoSkill: config.maintenance.autoSkill,
		skillMinSessions: config.maintenance.skillMinSessions,
		skillRecencyDays: config.maintenance.skillRecencyDays,
		threshold: config.maintenance.signalsThreshold,
		cooldownMs: config.maintenance.toolizeCooldownMs,
		maxActive: config.maintenance.toolizeMax,
		minSteps: config.maintenance.toolizeMinSteps,
		minDistinctTools: config.maintenance.toolizeMinDistinctTools,
		nearMissHint: config.maintenance.nearMissHint,
		recycleIdleDays: config.maintenance.recycleIdleToolDays
	};
}
const Config = Schema.object({
	enabled: Schema.boolean().description("插件总开关").default(true),
	recall: Schema.object({
		maxItems: Schema.natural().description("recall 注入条数上限").default(5),
		minScore: Schema.natural().description("recall 注入最低分").default(1),
		halfLifeDays: Schema.natural().description("时间衰减半衰期（天）").default(14),
		maxChars: Schema.natural().description("recall 卡片字符上限").default(2400),
		injectStyle: Schema.union([Schema.const("gentle"), Schema.const("plain")]).description("注入语气：gentle 温和起步 / plain 直陈").default("gentle"),
		profile: Schema.union([
			Schema.const("legacy"),
			Schema.const("balanced"),
			Schema.const("strict")
		]).description("R63 检索档位：legacy=旧行为可回滚 / balanced=BM25+三道门+abstain（默认）/ strict=更严索引门").default("balanced"),
		shadow: Schema.boolean().description("R63：legacy 档位下同时计算 balanced 并只记录诊断（灰度和回滚观察用）").default(false),
		rerank: Schema.object({
			enabled: Schema.boolean().description("R63：条件 rerank（默认关；只有候选歧义时调用，失败保持规则顺序）").default(false),
			shadow: Schema.boolean().description("R63：rerank 先 shadow（只记录会怎么改，不改变注入顺序）").default(true),
			topK: Schema.natural().description("rerank 候选白名单上限（默认 8）").default(8),
			timeoutMs: Schema.natural().description("rerank 超时毫秒（默认 3000；超时保持 L1 顺序）").default(3e3),
			minCandidates: Schema.natural().description("触发 rerank 的最少候选数（默认 4）").default(4),
			tieRatio: Schema.number().description("前两名分差比例阈值（默认 0.25，表示歧义时触发）").default(.25),
			minQueryTokens: Schema.natural().description("查询至少多少 token 时触发 rerank（默认 6）").default(6),
			sendBody: Schema.boolean().description("R63：是否把候选正文前 200 字发给模型（默认否，只发 id/标题/标签/集合）").default(false),
			vetoBelow: Schema.natural().description("相关性低于该值即否决（0-3，默认 1 = 只否决 0；2/3 更严格）").default(1)
		}).description("条件 rerank 参数（默认关闭且 shadow；无模型时确定性走规则）").default({}),
		capabilityIndex: Schema.object({
			enabled: Schema.boolean().description("R52：中枢/分支会话注入「可用能力」索引卡（默认开；正文用 sm_cap_doc 按需读取，不进入 available_skills）").default(true),
			maxItems: Schema.natural().description("能力索引卡最多几条（默认 8，硬上限 8）").default(8),
			maxChars: Schema.natural().description("能力索引卡字符预算（遵守 R47 裁剪与省略标记）").default(1600)
		}).description("可用能力索引卡参数").default({}),
		repeat: Schema.object({
			enabled: Schema.boolean().description("过程内再召回开关（需求 A：同一请求执行过程中继续召回，不只在开头注入一次）").default(true),
			everySteps: Schema.natural().description("自上次召回后又执行了多少次工具调用才再次召回（默认 3，保守；每次召回后计数清零）").default(3),
			maxCardsPerRequest: Schema.natural().description("同一请求内召回卡片总数上限（含开头那张）").default(4),
			maxCharsPerRequest: Schema.natural().description("同一请求内召回卡片字符总量上限").default(6e3),
			dedupe: Schema.boolean().description("已注入过的 memory id 不再重复注入").default(true),
			hotSignal: Schema.boolean().description("高信号变化提前触发：工具报错，或与已有记忆关键词重合度显著上升（新路径单独出现不算，避免每读一个文件就注入）").default(true)
		}).description("过程内再召回参数").default({})
	}).description("检索注入参数").default({}),
	route: Schema.object({
		enabled: Schema.boolean().description("话题集路由开关").default(true),
		driftTurns: Schema.natural().description("连续多少轮低相关后**挂起**激活卡注入与 sticky 派发继承（默认 3；挂起后保留历史归属，显式激活/恢复才清零）").default(3),
		driftThreshold: Schema.number().description("legacy 回滚路径的归一化重合度阈值（0~1，默认 0.2）。新决策路径用统一门控，不再读这个值；旧默认 1 表示要求 100% 重合，已修正").default(.2),
		hint: Schema.boolean().description("通过门控的话题候选注入静默提示卡（不询问、不切换激活集）").default(true),
		planProfile: Schema.union([
			Schema.const("legacy"),
			Schema.const("candidate-gated"),
			Schema.const("unified")
		]).description("话题决策档位：legacy=旧行为可回滚 / candidate-gated=安全灰度默认（统一门控+精确@+统一分档）/ unified=完整统一排序（灰度期建议 candidate-gated + shadow）").default("candidate-gated"),
		topicShadow: Schema.boolean().description("candidate-gated 下同时计算 unified 并只记录差异（不改变注入/派发结果，默认开）").default(true),
		topicMaxTokens: Schema.natural().description("单张话题卡 token 上限（硬上限 480；预算不足时整卡不注入，不注入半张卡）").default(480),
		llmFallback: Schema.boolean().description("（未实现）当前版本没有 LLM 语义回退路径，此开关不会生效；保留键只为旧配置可加载").default(false),
		classifierProvider: Schema.string().description("（未实现）LLM 分类器 provider；当前版本不读取").default(""),
		classifierModel: Schema.string().description("（未实现）LLM 分类器模型；当前版本不读取").default("")
	}).description("话题集路由参数").default({}),
	dispatch: Schema.object({
		enabled: Schema.boolean().description("异步派发开关").default(true),
		idleReleaseMs: Schema.natural().description("分支空闲释放毫秒数（D5：释放前确认无未交付 outbox）").default(18e5)
	}).description("派发参数").default({}),
	observe: Schema.object({
		enabled: Schema.boolean().description("分支观察与投递开关").default(true),
		maxTokensPolicy: Schema.union([Schema.const("deliver-partial"), Schema.const("fail")]).description("max-tokens 终态处理").default("deliver-partial"),
		interruptAfterMs: Schema.natural().description("需求 D：派发超过多少毫秒没有任何分支活动就判定中断并补发回执（默认 15 分钟）").default(9e5)
	}).description("观察投递参数").default({}),
	maintenance: Schema.object({
		enabled: Schema.boolean().description("维护循环开关").default(true),
		signalsThreshold: Schema.natural().description("工具化序列阈值（同一短流程出现次数）").default(3),
		summaryEveryTurns: Schema.natural().description("话题集梗概滚动更新间隔（轮）").default(10),
		autoSkill: Schema.boolean().description("R45/R48：重复任务自动沉淀为 DSH skill（写入 <仓库>/.dsh/skills，模型目录可路由；默认开。任务级签名 + 跨会话阈值，宁可不生成也不生成工具序列壳子）").default(true),
		skillMinSessions: Schema.natural().description("R48：同一任务签名至少跨几个会话/派发才自动生成 skill（默认 2；同会话重复不算）").default(2),
		skillRecencyDays: Schema.natural().description("R48：任务签名的时间衰减窗口（天）：超过这么多天没再出现的任务不再自动新增/升版（默认 30）").default(30),
		autoComposite: Schema.boolean().description("R49：允许把「有业务对象」的重复工具序列记为待接受提议（默认关；宽泛工具序列如 run_code>run_code 一律不生成候选）。无论开关如何，阈值跨越/启动扫尾/过程内重复都不会自动注册组合工具——组合工具只能由用户显式 memory_toolize accept 或 register 产生").default(false),
		autoToolize: Schema.boolean().description("需求 B 的旧开关（向后兼容的 autoComposite 别名）：true 也只生成待接受提议，不注册组合工具").default(false),
		toolizeCooldownMs: Schema.natural().description("（R49 停用，保留键兼容旧配置）自动注册已移除，不存在自动固化冷却").default(6e4),
		toolizeMax: Schema.natural().description("（R49 停用，保留键兼容旧配置）显式 accept 不受数量上限约束").default(8),
		toolizeMinSteps: Schema.natural().description("自动固化的最少步数（默认 2）").default(2),
		toolizeMinDistinctTools: Schema.natural().description("自动固化要求的最少不同工具数（默认 2；同一工具重复不构成流程）").default(2),
		nearMissHint: Schema.boolean().description("模型手工执行组合工具前几步时，注入一句可直接调用组合工具的提示（走 post-execute additionalContexts，真实可见）").default(true),
		recycleIdleToolDays: Schema.natural().description("零使用组合工具回收天数（0=关闭，只记录不回收）").default(0)
	}).description("维护循环参数").default({}),
	ui: Schema.object({
		enabled: Schema.boolean().description("Web 管理台总开关（/supermemory 路由）").default(true),
		token: Schema.string().description("管理台访问令牌：留空=每次启动随机生成；off=不校验（仅可信 loopback）；其他值=固定令牌").default(""),
		carrier: Schema.union([Schema.const("own"), Schema.const("auto")]).description("HTTP 载体：own=自有 loopback 端口（与 GUI 不同源，侧边栏 browser tab 能打开，默认）；auto=优先宿主 webServer（GUI 同源，省一个端口，但侧边栏 browser tab 会以「应用自身」为由拒绝打开，仅适合系统浏览器）").default("own")
	}).description("Web 管理台参数").default({})
}).description("SuperMemory 记忆插件配置").default({});
const PROMPT_TEXT = [
	injectionTitle("pluginPrompt"),
	"- 涉及历史结论、约定、构建命令、文件用途、\"之前说过/做过什么\"时，先调用 memory_recall 检索再作答。",
	"- 用户明确要求记住某事、或某事实值得跨会话保留时，调用 memory_remember 写入（按工作区隔离）：",
	"  只写结论性、可复用的事实/决策/约定（标题 + 标签 + 正文），禁止把过程流水账、临时步骤、工具调用日志写进记忆。",
	"- 对话连续性：用户在当前对话框直接对话时，你就在当前对话的上下文中继续回答，不要询问是否切换话题、不要自行切换话题集；",
	"  话题集只在用户显式 @话题集名、执行 /memory switch，或调用 memory_topicsets 的 activate 时才切换；",
	"  /memory switch off 或 memory_topicsets 的 deactivate 可取消激活（历史归属保留）。候选卡/候选列表/recall 的 topicSets 都只是候选，不等于激活或归属。",
	"- 实质工作必须开新对话执行：当用户提出问题需要实际操作（读改文件、执行命令、多步调研、修复与验证等）时，",
	"  调用 memory_dispatch 把任务派发到话题集分支会话中完成，由分支汇报结果——不要在主对话框里直接完成整套操作或长篇大论；",
	"  主对话框（中枢）只做：判断、派发、收到 relay 结果后轻量转述与交付用户要的最终信息；不要直接读改文件、执行命令或长篇推理。",
	"  派发后即结束本轮回复，不要 wait_agent 等待分支；分支完成后 relay 会自动开启新一轮对话。",
	"  派发前用 capabilities 设定分支能力边界（改代码/跑命令用 full，只审阅用 read，纯编辑用 read-write，汇总/轻量核对用 minimal）；",
	"  纯问答、简单确认、记忆检索类问题不要派发。",
	"- 用户要求可视化管理记忆/打开记忆面板时：SuperMemory 面板已内置在左侧边栏（插件/自动化任务下方的\"超级记忆\"入口），",
	"  直接提示用户点击该入口即可；memory_ui 返回的浏览器管理台链接仅在用户明确要求外部链接时给出。",
	"- 对话中可能出现 " + injectionTitle("memory") + " / " + injectionTitle("topic") + " / " + injectionTitle("topicCandidate") + " 注入卡片：仅供参考，",
	"  与用户当前指令冲突时以当前指令为准；" + injectionTitle("topicCandidate") + " 只是候选列表，不代表已切换话题。"
].join("\n");
async function apply(ctx, config) {
	const logger = ctx.logger("supermemory");
	if (!config?.enabled) {
		logger.info("supermemory: disabled by config");
		return;
	}
	let store;
	try {
		store = await openStoreWithRetry(ctx.storageDomain, logger);
	} catch (error) {
		logger.warn(`supermemory: storage domain unavailable, memory features disabled: ${String(error)}`);
	}
	ctx.effect(() => () => {
		store?.close().catch(() => {});
	}, "supermemory: domain");
	if (store) {
		backfillHubRecords(store, logger).catch((error) => {
			logger.warn("supermemory: hub record backfill failed: " + String(error).slice(0, 160));
		});
		mergeLockedHubPolicies(store).then((result) => {
			if (result.updated > 0) logger.info("supermemory: merged locked hub policy entries into " + result.updated + " workspace row(s): " + result.added.join(", "));
		}).catch((error) => {
			logger.warn("supermemory: hub policy locked-entry merge failed: " + String(error).slice(0, 160));
		});
	}
	const modelDeps = {
		ctx,
		store,
		logger
	};
	try {
		const disposeTools = await attachTools(ctx, {
			ctx,
			store,
			dispatch: {
				ctx,
				store,
				logger,
				planMode: config.route.planProfile,
				driftTurns: config.route.driftTurns
			},
			model: modelDeps,
			logger
		}, {
			rememberEnabled: true,
			recall: {
				maxItems: config.recall.maxItems,
				minScore: config.recall.minScore,
				halfLifeDays: config.recall.halfLifeDays,
				profile: config.recall.profile,
				shadow: config.recall.shadow,
				rerank: config.recall.rerank
			}
		});
		ctx.effect(() => disposeTools, "supermemory: tools");
	} catch (error) {
		logger.warn(`supermemory: tool registration failed: ${String(error)}`);
	}
	ctx.effect(() => {
		const tools = ctx.tools;
		const markGuard = (patch) => {
			try {
				const current = store?.meta.get("role-guard") ?? {};
				store?.meta.put("role-guard", {
					...current,
					...patch
				}).catch(() => {});
			} catch {}
		};
		if (typeof tools.guard !== "function") {
			logger.warn("supermemory: [ALERT] ctx.tools.guard unavailable; hub/branch runtime guard NOT installed (host limitation)");
			markGuard({
				roleGuardFailedAt: Date.now(),
				roleGuardVersion: 4,
				roleGuardError: "ctx.tools.guard unavailable"
			});
			return () => {};
		}
		try {
			const dispose = tools.guard((exec) => roleGuardDecision(store, exec.agent, exec.name, exec.arguments, (message) => logger.warn(message)));
			markGuard({
				roleGuardInstalledAt: Date.now(),
				roleGuardVersion: 4
			});
			return dispose;
		} catch (error) {
			logger.warn("supermemory: [ALERT] ctx.tools.guard registration failed; hub/branch runtime guard NOT installed: " + String(error).slice(0, 200));
			markGuard({
				roleGuardFailedAt: Date.now(),
				roleGuardVersion: 4,
				roleGuardError: String(error).slice(0, 300)
			});
			return () => {};
		}
	}, "supermemory: role guard");
	const tracker = createTracker();
	const topicTurn = store ? createTopicTurnResolver({
		store,
		ctx,
		logger,
		mode: config.route.planProfile,
		driftTurns: config.route.driftTurns,
		shadow: config.route.topicShadow,
		maxCardTokens: config.route.topicMaxTokens
	}) : void 0;
	ctx.effect(() => attachPreStep(ctx, store, {
		enabled: true,
		maxItems: config.recall.maxItems,
		minScore: config.recall.minScore,
		halfLifeDays: config.recall.halfLifeDays,
		maxChars: config.recall.maxChars,
		injectStyle: config.recall.injectStyle,
		profile: config.recall.profile,
		shadow: config.recall.shadow,
		rerankPolicy: config.recall.rerank,
		capabilityIndex: config.recall.capabilityIndex,
		repeat: config.recall.repeat,
		tracker,
		topic: {
			enabled: config.route.enabled,
			hint: config.route.hint,
			mode: config.route.planProfile,
			driftTurns: config.route.driftTurns,
			shadow: config.route.topicShadow,
			maxTokens: config.route.topicMaxTokens
		},
		...topicTurn ? { topicTurn } : {}
	}, logger), "supermemory: pre-step");
	ctx.effect(() => attachToolActivity(ctx, store, tracker, {
		repeat: config.recall.repeat,
		nearMissHint: config.maintenance.nearMissHint
	}, logger), "supermemory: tool-activity");
	const routeDeps = {
		store,
		...store ? { ctx } : {},
		config: {
			enabled: config.route.enabled,
			driftTurns: config.route.driftTurns,
			driftThreshold: config.route.driftThreshold,
			hint: config.route.hint,
			planProfile: config.route.planProfile,
			topicShadow: config.route.topicShadow,
			topicMaxTokens: config.route.topicMaxTokens,
			llmFallback: config.route.llmFallback
		},
		...topicTurn ? { topicTurn } : {},
		...store ? { suppressCard: true } : {},
		logger
	};
	ctx.effect(() => attachRoute(ctx, routeDeps), "supermemory: route");
	if (store) (async () => {
		try {
			const { cleanupToolize, sweepTaskProposals } = await import("./toolize-B-rQJE_2.js");
			const { discoverSkillRoots } = await import("./skill-forge-8aqVebJf.js").then((n) => n.t);
			const toolize = toolizeConfig(config);
			const cleanup = await cleanupToolize({
				store,
				roots: discoverSkillRoots({
					store,
					cwd: process.cwd(),
					dshHome: process.env.DSH_HOME
				}),
				dropPending: false
			});
			if (cleanup.retiredCount > 0) logger.info("supermemory: retired " + cleanup.retiredCount + " legacy auto sequence composite(s): " + cleanup.retired.map((item) => item.name).join(", "));
			if (cleanup.clearedProposals > 0 || cleanup.prunedSignals > 0) logger.info("supermemory: proposal cleanup cleared " + cleanup.clearedProposals + " pending, pruned " + cleanup.prunedSignals + " broad sequence signal(s)");
			if (cleanup.archivedCount > 0) logger.info("supermemory: archived " + cleanup.archivedCount + " legacy shell skill(s) under " + cleanup.archiveRoots.filter((root) => root.archived > 0).map((root) => root.root).join(", "));
			if (cleanup.retiredShellUnits > 0) logger.info("supermemory: retired " + cleanup.retiredShellUnits + " adopted shell unit(s): " + cleanup.retiredShellNames.join(", "));
			await sweepTaskProposals(store, toolize, logger);
			const { rebuildCapabilities } = await import("./capability-aPnHSeq2.js").then((n) => n.t);
			const count = await rebuildCapabilities(ctx, store);
			if (count > 0) logger.info("supermemory: rebuilt " + count + " capability tool(s) (sm_cap_*)");
		} catch (error) {
			logger.warn(`supermemory: capability rebuild failed: ${String(error).slice(0, 200)}`);
		}
	})();
	ctx.effect(() => attachObserve(ctx, {
		ctx,
		store,
		config: {
			enabled: config.observe.enabled,
			maxTokensPolicy: config.observe.maxTokensPolicy
		},
		logger
	}), "supermemory: observe");
	ctx.effect(() => attachMaintenance(ctx, store, {
		enabled: config.maintenance.enabled,
		signalsThreshold: config.maintenance.signalsThreshold,
		summaryEveryTurns: config.maintenance.summaryEveryTurns,
		autoToolize: config.maintenance.autoComposite || config.maintenance.autoToolize,
		autoSkill: config.maintenance.autoSkill,
		skillMinSessions: config.maintenance.skillMinSessions,
		skillRecencyDays: config.maintenance.skillRecencyDays,
		toolizeCooldownMs: config.maintenance.toolizeCooldownMs,
		toolizeMax: config.maintenance.toolizeMax,
		toolizeMinSteps: config.maintenance.toolizeMinSteps,
		toolizeMinDistinctTools: config.maintenance.toolizeMinDistinctTools,
		nearMissHint: config.maintenance.nearMissHint,
		recycleIdleToolDays: config.maintenance.recycleIdleToolDays,
		collectionProfile: config.recall.profile
	}, logger), "supermemory: maintenance");
	const commandDeps = {
		ctx,
		store,
		model: modelDeps,
		logger,
		workspaceKeyOfCwd: workspaceKeyOf
	};
	ctx.effect(() => attachCommands(ctx, commandDeps), "supermemory: commands");
	ctx.effect(() => attachPanel(ctx, store, { collectionProfile: config.recall.profile }), "supermemory: panel");
	ctx.effect(() => attachWebui(ctx, store, {
		enabled: config.ui?.enabled ?? true,
		token: config.ui?.token ?? "",
		carrier: config.ui?.carrier ?? "own",
		collectionProfile: config.recall.profile
	}, logger), "supermemory: web-console");
	ctx.effect(() => ctx.systemPrompt.section({
		name: "supermemory:role",
		order: 900,
		text: PROMPT_TEXT
	}), "supermemory: prompt");
	ctx.effect(() => ctx.systemPrompt.section({
		name: "supermemory:hub-role",
		order: 901,
		text: (context) => {
			let agent;
			try {
				agent = ctx.agents.currentInitiator();
			} catch {
				agent = void 0;
			}
			if (!agent) agent = context?.scope;
			return isHubSession(store, agent) ? HUB_ROLE_TEXT : "";
		}
	}), "supermemory: prompt (hub role)");
	if (store) {
		runReconciliation({
			ctx,
			store,
			logger,
			observe: {
				enabled: config.observe.enabled,
				maxTokensPolicy: config.observe.maxTokensPolicy,
				interruptAfterMs: config.observe.interruptAfterMs
			}
		});
		migrateTruncatedTitles({
			ctx,
			store,
			logger
		}).catch((error) => {
			logger.warn("supermemory: title migration failed: " + String(error).slice(0, 160));
		});
		migrateHubSessionTitles({
			ctx,
			store,
			logger
		}).catch((error) => {
			logger.warn("supermemory: hub title migration failed: " + String(error).slice(0, 160));
		}).then(() => migrateHubSessionRecords({
			ctx,
			store,
			logger,
			workspaceKeys: knownWorkspaceKeys(store)
		})).catch((error) => {
			logger.warn("supermemory: hub record migration failed: " + String(error).slice(0, 160));
		}).then(() => {
			const repaired = repairPluginHubModels({
				ctx,
				store,
				logger
			});
			if (repaired.repaired > 0) logger.info("supermemory: model repair pass: " + repaired.repaired + " live hub(s) repaired — " + repaired.details.join("；"));
			if (repaired.failed.length > 0) logger.warn("supermemory: model repair pass had " + repaired.failed.length + " failure(s)");
		});
		const titleDeps = {
			ctx,
			store,
			logger
		};
		ctx.effect(() => attachSessionTitles(titleDeps), "supermemory: session-titles");
		startupSessionTitles(titleDeps).catch((error) => {
			logger.warn("supermemory: session-title startup pass failed: " + String(error).slice(0, 200));
		});
		applyMemoryOrganize(store, workspaceKeyOf(PLUGIN_REPO_ROOT), { logger }).catch((error) => {
			logger.warn("supermemory: memory organize failed: " + String(error).slice(0, 200));
		});
		settleInterruptedDispatches({
			ctx,
			store,
			config: {
				enabled: config.observe.enabled,
				maxTokensPolicy: config.observe.maxTokensPolicy,
				interruptAfterMs: config.observe.interruptAfterMs
			},
			logger
		}, {
			timeoutMs: 0,
			terminalOnly: true,
			reason: "启动对账补发历史中断"
		}).catch(() => {});
	}
	if (store) {
		const releaseStore = store;
		const observeConfig = {
			enabled: config.observe.enabled,
			maxTokensPolicy: config.observe.maxTokensPolicy,
			interruptAfterMs: config.observe.interruptAfterMs
		};
		const noticeState = { signatures: /* @__PURE__ */ new Map() };
		const timer = setInterval(() => {
			try {
				flushObserve({
					ctx,
					store: releaseStore,
					config: observeConfig,
					logger
				}).catch(() => {});
				settleInterruptedDispatches({
					ctx,
					store: releaseStore,
					config: observeConfig,
					logger
				}, { timeoutMs: config.observe.interruptAfterMs }).catch(() => {});
				detachIdleBranches(releaseStore, Date.now(), config.dispatch.idleReleaseMs, logger);
				notifyInterruptedDispatches({
					ctx,
					store: releaseStore,
					config: observeConfig,
					logger
				}, { state: noticeState }).catch(() => {});
			} catch {}
		}, 3e5);
		ctx.effect(() => () => clearInterval(timer), "supermemory: release-sweep");
		const noticeTimer = setTimeout(() => {
			notifyInterruptedDispatches({
				ctx,
				store: releaseStore,
				config: observeConfig,
				logger
			}, { state: noticeState }).catch(() => {});
		}, 1e4);
		ctx.effect(() => () => clearTimeout(noticeTimer), "supermemory: resume-notice");
		const restoreTimers = [];
		const runBranchRestore = (label) => {
			restoreBranchSessions({
				ctx,
				store: releaseStore,
				logger
			}).then((outcome) => {
				if (outcome.resumed.length > 0 || outcome.failed.length > 0 || outcome.live.length > 0) logger.info(renderBranchRestoreSummary(outcome) + "（" + label + "）");
			}).catch((error) => {
				logger.warn("supermemory: branch restore failed: " + String(error).slice(0, 160));
			});
		};
		restoreTimers.push(setTimeout(() => {
			unarchiveAllKnownLegacyBranches(ctx, releaseStore, logger).catch(() => {});
		}, 2e3));
		restoreTimers.push(setTimeout(() => runBranchRestore("启动恢复"), 5e3));
		restoreTimers.push(setTimeout(() => runBranchRestore("启动补恢复"), 35e3));
		ctx.effect(() => () => {
			for (const timer of restoreTimers) clearTimeout(timer);
		}, "supermemory: branch-restore");
		ctx.effect(() => () => {
			settleInterruptedDispatches({
				ctx,
				store: releaseStore,
				config: observeConfig,
				logger
			}, {
				timeoutMs: 0,
				reason: "插件重载/卸载导致分支中断"
			}).catch(() => {});
		}, "supermemory: settle-on-dispose");
	}
	logger.info(`supermemory: active (store=${store ? "open" : "degraded"})`);
}
export { Config, apply, inject, name, toolizeConfig };
