import { t as __exportAll } from "./rolldown-runtime-BJohB4LM.js";
import { C as touchTopicSet, E as updateTopicSetSummary$1, S as topicSetIdsOf, d as getTopicSet, f as listTopicSets$1, g as resolveStickyTopicSet, h as recordBranchAcquisition, l as createTopicSet$1, m as rankMembers, o as addMember, r as clipMarked, s as checkTopicSetUsable, v as sameWorkspaceKey, w as updateMember } from "./clip-CH86XEr9.js";
import { B as keywordsOf, F as mergeTags, I as normalizeTags, M as MEMORY_TEXT_MAX, N as assessConclusion, P as deriveTitle, R as tagsOfBody, T as matchTopicSets, W as isQualityAutoTag, _ as validateReasoningEffort, d as askLlmJson, f as applyModelSelection, g as resolveModelReasoning, h as hubSelection, i as collectionWritePolicy, j as injectionTitle, k as tokenize$1, l as resolveCollectionForEntry, m as enumerateModels, o as listCollections, r as collectionTierNote, u as touchCollection } from "./memory-collections-eHnoVX5D.js";
import { D as capabilityToolName, E as capabilitySkillName, G as fillTopicShapeOnCreate, H as recordHubSession, K as noteTopicSetActivated, T as capabilityRows, U as resolveRole, X as planTopicSets, _ as bumpCapabilityRun, b as liveCapabilityToolNames, c as acceptProposal$1, k as isShellUnit, n as deleteCapability, o as setCapabilityEnabled, p as capabilityBodyOf, r as editCapability, s as updateCapabilitySkillBody, u as declineProposal$1, x as runCapability, y as capabilityHealthOf } from "./capability-DMw91Ral.js";
import { i as loadHostModule, r as workspaceKeyOf, t as newId } from "./store-B-_UY2pi.js";
import { $ as stripLeadingDescription, A as resolveSessionTitle, B as composeBranchTitleFull, C as listHubBranches$1, D as relativeAgo, E as projectBranch, F as mirrorHubTitle, G as isNeutralTitle, H as composeHubTitleFull, I as patchTitleRow, J as clipEllipsis, K as validateManualTitle, L as titleRow, M as ensureTitleRow, N as hubRecord, P as memberTitleOf, Q as sessionTitleFor, R as clipTitleBytes, S as latestTaskByBranch, T as listWorkspaceBranches, U as composeRecordedHubTitle, V as composeHubTitle, W as isLegacyTitle, Z as firstLine, _ as compareDispatchesNewestFirst, a as memoryHistoryOf, b as isOpenDispatch, c as updateMemoryVersioned, et as errorText, g as listHubSessions$1, h as isPluginBranchId, i as memoryContentUnchanged, j as sessionTitleOf, k as taskExcerpt, n as currentVersionOf, nt as readHostTitle, p as isLegacyHubTitle, q as cleanTitleText, r as findMemoryByKey, rt as writeHostTitle, t as createMemoryVersioned, tt as isSessionLive, v as hubsByBranch, x as isUnresolvedFailure, z as composeBranchTitle } from "./memory-versions-DPwfJjCb.js";
import { C as openQuestionsOfDispatch, E as raiseQuestionForDispatch, O as renderQuestionsBlock, S as openModelQuestionIdsOfDispatch, _ as routeFromEvents, a as groupRelayText, b as episodeResult, c as branchErrorPatch, d as classifyBranchError, f as describeBranchError, g as isDeterministicCategory, h as groupStopBlock, i as groupRelayExists, k as resolveQuestions, l as branchErrorQuestion, m as failureSummary, n as groupEpisodeSummaries, p as extractBranchError, r as groupMembers, s as newGroupId, t as groupComplete, u as categoryLabel, v as stageLabel, x as openModelBlockingQuestion, y as clipRelayResult } from "./group-DaJaqlQK.js";
import { readFileSync, realpathSync } from "node:fs";
// src/topicset-match.ts
/**
* Dispatch-side topic-set matching (R23, 治本「派发即建集」碎片化).
*
* R30/D4: 这一层不再维护第二套相似度/门控。候选生成、索引信号、分档全部委托
* 给 `topicset-plan.ts` 的 dispatch 入口（与 route/prestep/memory_recall 共用
* 同一套 BM25 与「高分需要两个独立索引片段」规则）；本模块只做：
*  - 工作区/归档池过滤（plan 也会再过滤一次，纵深防御）；
*  - plan 决策 → high / medium / none 的 dispatch 契约映射；
*  - verify 集命名、自动标题清洗、need-confirm 回执文案；
*  - 合并聚类使用的标题相似度（单独口径，不参与派发路由）。
*
* Pure and host-free: it reads a Store-like surface only, so the smoke harness
* and the read-only replay tooling can drive it without a DSH host.
* @module supermemory/topicset-match
*/
/** Suffix of the per-workspace verification set (dispatch kind: 'verify'). */
const VERIFY_TOPIC_SET_SUFFIX = " · 验证";
/** One query text for the matcher (a parallel group joins its tasks). */
function matchQueryText(input) {
	const single = String(input.task ?? "").trim();
	if (single) return single;
	return (input.tasks ?? []).map((entry) => String(entry ?? "").trim()).filter(Boolean).join("\n");
}
/** Last path segment of a workspace key (both separators), e.g. 'SuperMemory'. */
function workspaceDirName(workspaceKey) {
	const raw = String(workspaceKey ?? "");
	const parts = raw.split(/[\\/]+/).filter(Boolean);
	return parts.length > 0 ? parts[parts.length - 1] : raw;
}
/** Title of the per-workspace verification set, e.g. 「SuperMemory · 验证」. */
function verifyTopicSetTitle(workspaceKey) {
	return clipEllipsis(`${workspaceDirName(workspaceKey)}${VERIFY_TOPIC_SET_SUFFIX}`, 60);
}
/**
* Find the workspace's verification set: an exact title match first, then a
* containment match (either direction) so a hand-renamed variant still counts.
* Archived sets never match. Read-only.
*/
function findVerifyTopicSet(store, workspaceKey) {
	const expected = verifyTopicSetTitle(workspaceKey);
	let contained;
	for (const [id, record] of store.topicsets.entries()) {
		if (!sameWorkspaceKey(record.workspaceKey, workspaceKey)) continue;
		if (record.status !== "active") continue;
		const title = String(record.title ?? "").trim();
		if (title === expected) return id;
		if (!contained && title.length >= 4 && (title.includes(expected) || expected.includes(title))) contained = id;
	}
	return contained;
}
/**
* Title of an AUTO-CREATED topic set from its creating task (R30 / F8).
*
* The raw task keeps its descriptive lead-ins («任务：」「背景：」「仓库根：»,
* «R31：») and those prefixes used to enter the index as if they were part of
* the topic. The title therefore reuses the ONE cleaning chain already used for
* session titles (markup → leading description → first line → ellipsis clip).
*/
function autoTopicSetTitle(task) {
	const cleaned = firstLine(cleanTitleText(task));
	const stripped = firstLine(stripLeadingDescription(cleaned));
	return clipEllipsis(stripped || cleaned || "未命名任务", 60);
}
const CANDIDATE_POOL_LIMIT = 8;
/** One plan candidate → the dispatch-side candidate shape. */
function toCandidate(item) {
	return {
		id: item.topicSetId,
		title: item.title,
		score: Math.round(item.normalized * 1e3) / 1e3
	};
}
/**
* Score a dispatch task against the existing topic sets of ONE workspace and
* dispose by tier, through the SHARED decision layer.
*
* Guardrails: same workspace only (cross-workspace never matches), archived
* sets skipped, read-only. AUTO-CREATE remains the caller's job; this function
* never writes (D2: dispatch records ownership, never activation).
*/
function matchTopicSetForTask(store, input) {
	const query = matchQueryText(input);
	const workspaceKey = String(input.workspaceKey ?? "");
	if (!query || !workspaceKey || workspaceKey === "unknown") return {
		tier: "none",
		score: 0,
		baseScore: 0,
		signals: 0,
		candidates: [],
		reason: "没有可匹配的任务文本，或工作区未知。"
	};
	const pool = [];
	for (const [id, record] of store.topicsets.entries()) {
		if (!sameWorkspaceKey(record.workspaceKey, workspaceKey)) continue;
		if (record.status !== "active") continue;
		pool.push({
			id,
			title: String(record.title ?? ""),
			summary: String(record.summary ?? ""),
			keywords: [...record.keywords ?? []],
			status: record.status,
			workspaceKey: record.workspaceKey,
			lastActiveAt: record.lastActiveAt
		});
	}
	if (pool.length === 0) return {
		tier: "none",
		score: 0,
		baseScore: 0,
		signals: 0,
		candidates: [],
		reason: "同工作区内没有可匹配的活跃话题集，按现状自动新建。"
	};
	const plan = planTopicSets({
		entry: "dispatch",
		query,
		pool,
		workspaceKey,
		mode: input.mode ?? "candidate-gated",
		...input.activeTopicSetId ? { active: { topicSetId: input.activeTopicSetId } } : {},
		...input.now !== void 0 ? { now: input.now } : {},
		maxCandidates: CANDIDATE_POOL_LIMIT
	});
	const top = plan.items[0];
	const candidates = plan.items.slice(0, CANDIDATE_POOL_LIMIT).map(toCandidate);
	const tier = plan.decision.kind === "reuse" ? "high" : plan.decision.kind === "ask-user" ? "medium" : "none";
	const score = top ? Math.round(top.normalized * 1e3) / 1e3 : 0;
	const signals = top?.indexHits ?? 0;
	if (tier === "high" && plan.decision.topicSetId) return {
		tier: "high",
		topicSetId: plan.decision.topicSetId,
		score,
		baseScore: score,
		signals,
		candidates,
		reason: `与话题集『${top?.title ?? ""}』高相似（归一化相关度 ${score}，独立索引片段 ${signals} 个），直接复用、不新建。`
	};
	if (tier === "medium" && top) return {
		tier: "medium",
		score,
		baseScore: score,
		signals,
		candidates,
		reason: `与话题集『${top.title}』中等相似（归一化相关度 ${score}，独立索引片段 ${signals} 个；需要至少两个片段且分数过线才是 high），不派发也不新建，等用户裁决。`
	};
	return {
		tier: "none",
		score,
		baseScore: score,
		signals,
		candidates,
		reason: top ? `最高归一化相关度 ${score} 未达到可复用门槛（或索引信号不足），按现状自动新建。` : "任务与同工作区话题集没有足够的关键词/索引重叠，按现状自动新建。"
	};
}
/** The hub-facing need-confirm text (directly transcribable to the user). */
function renderTopicSetConfirm(result) {
	const lines = [`任务与现有话题集中等相似（最高归一化相关度 ${result.score}），尚未派发、也未新建话题集。`, "候选话题集："];
	result.candidates.slice(0, 5).forEach((row, index) => {
		lines.push(`${index + 1}. 『${row.title}』（${row.id}，相关度 ${row.score}）`);
	});
	lines.push("请用户裁决后重试：复用某个候选（带 topicSetId 派发）、强制新建（forceNewTopicSet=true），或改述任务。");
	return lines.join("\n");
}
/**
* Symmetric pairwise similarity of two topic sets, for MERGE clustering
* (topicset-merge.ts).
*
* The comparison is TITLE vs TITLE through the same scorer (matchTopicSets):
* one set's title is the query, the other set's title is the only candidate
* field. Summaries are deliberately NOT read here — an LLM-generated summary
* is project boilerplate ("该话题集的目标是…") that makes every set of a
* single-project workspace look alike (measured on the real store: title +
* summary scoring merges all 20 active sets into one component at any
* threshold ≤ 25). The title is the identity label a human judges "same
* topic" by, and merging is a heavy, hard-to-reverse decision, so it requires
* title evidence. No dispatch guardrails (active/recency bonuses) apply:
* this is a catalog decision, not a routing one.
*/
function topicSetPairScore(a, b) {
	const titleOf = (set) => String(set.title ?? "");
	const candidate = (set) => [[titleOf(set), {
		title: titleOf(set),
		summary: "",
		keywords: [],
		status: "active"
	}]];
	const forward = matchTopicSets(candidate(b), titleOf(a), 1)[0]?.score ?? 0;
	const backward = matchTopicSets(candidate(a), titleOf(b), 1)[0]?.score ?? 0;
	return Math.max(forward, backward);
}
// src/session-title/member.ts
/**
* Persist the member title for one topic-set branch, computing it only when the
* member has no title yet (a reused branch / continue / resume keeps its first
* stable name — never renamed automatically).
*
* @param store - plugin store.
* @param topicSetId - owning topic set.
* @param member - branch identity and kind.
* @param topicTitle - topic-set title fallback when the row is gone.
* @param task - task text used for the snippet.
* @param options - `taskOnly` for plugin work branches.
* @returns the title now stored on the member (≤ 80 UTF-8 bytes).
*/
async function ensureMemberTitle(store, topicSetId, member, topicTitle, task, options = {}) {
	const record = store.topicsets.get(topicSetId);
	if (!record) return options.taskOnly ? composeBranchTitle(task) : clipTitleBytes(sessionTitleFor(topicTitle, task));
	const current = record.members.find((entry) => entry.sessionId === member.sessionId);
	if (current && current.title.trim()) return current.title;
	const others = record.members.filter((entry) => entry.sessionId !== member.sessionId).map((entry) => entry.title);
	const title = options.taskOnly ? composeBranchTitle(task) : clipTitleBytes(sessionTitleFor(record.title || topicTitle, task, others));
	if (current) await updateMember(store, topicSetId, member.sessionId, { title });
	else await addMember(store, topicSetId, {
		sessionId: member.sessionId,
		kind: member.kind,
		title
	});
	return title;
}
/**
* Run one task AFTER the current synchronous stack (microtask first, macrotask
* when microtasks are unavailable). Never runs the task inline: that is the
* whole point of this module.
*/
async function deferTitleTask(task) {
	await new Promise((resolve) => {
		try {
			queueMicrotask(resolve);
		} catch {
			setTimeout(resolve, 0);
		}
	});
	return task();
}
/**
* Retry one synchronous write attempt while it reports a re-entrant append.
*
* The first retry waits a macrotask (setTimeout 0), which is past the host's
* publication stack; the loop is bounded so a permanently hostile host can
* never spin. Returns the last result and how many attempts it took.
*/
async function retryReentrant(attempt, options = {}) {
	const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? 3));
	let result = attempt();
	let tries = 1;
	while (result.reentrant && tries < maxAttempts) {
		await new Promise((resolve) => setTimeout(resolve, 0));
		result = attempt();
		tries += 1;
	}
	return {
		result,
		tries
	};
}
// src/session-title/gate.ts
/** How long an unconsumed claim stays authoritative (a title event is immediate). */
const PENDING_TTL_MS = 6e4;
const chains = /* @__PURE__ */ new Map();
const pendingWrites = /* @__PURE__ */ new Map();
/** Serialize work per session (rejecting/erroring tasks never break the chain). */
function enqueue(sessionId, task) {
	const run = (chains.get(sessionId) ?? Promise.resolve()).then(() => task());
	let guard;
	guard = run.then(() => void 0, () => void 0).then(() => {
		if (chains.get(sessionId) === guard) chains.delete(sessionId);
	});
	chains.set(sessionId, guard);
	return run;
}
/** Register the claim of the host write that is about to happen. */
function claimHostWrite(sessionId, title) {
	pendingWrites.set(sessionId, {
		title,
		at: Date.now()
	});
}
/** The current claim of one session (expired claims are dropped). */
function pendingWrite(sessionId) {
	const claim = pendingWrites.get(sessionId);
	if (!claim) return void 0;
	if (Date.now() - claim.at > PENDING_TTL_MS) {
		pendingWrites.delete(sessionId);
		return;
	}
	return claim;
}
/** Consume the claim when the host event matches it (true = this was our write). */
function takeOwnWrite(sessionId, title) {
	const claim = pendingWrite(sessionId);
	if (!claim || claim.title !== title) return false;
	pendingWrites.delete(sessionId);
	return true;
}
/** The composition of one intent: final (byte-clipped) + full (diagnostics). */
function composeIntent(intent, row, kind) {
	const workspace = String(intent.workspaceKey ?? row.workspaceKey ?? "");
	if (intent.explicitTitle !== void 0) {
		const full = String(intent.explicitTitle ?? "").trim();
		return {
			desired: clipTitleBytes(full),
			full,
			topic: String(intent.topicText ?? row.topic ?? "").trim()
		};
	}
	const topic = String(intent.topicText ?? intent.firstMessage ?? row.topic ?? "").trim();
	if (kind === "hub") return {
		desired: composeHubTitle(workspace, topic),
		full: composeHubTitleFull(workspace, topic),
		topic
	};
	if (kind === "branch") return {
		desired: composeBranchTitle(topic),
		full: composeBranchTitleFull(topic),
		topic
	};
	return {
		desired: clipTitleBytes(topic),
		full: topic,
		topic
	};
}
/**
* The automatic title a reset should restore, or '' when none is known.
*
* Order: the preserved `autoTitle`, the stored desired (unless it is the human's
* own lastWritten), the durable mirror, the topic-set member title, then the
* stored topic recomposed under the current policy. A legacy user-locked row
* (desired was overwritten with the human title) therefore still recovers.
*/
function recoverAutoTitle(store, row, kind, workspace) {
	const preserved = String(row.autoTitle ?? "").trim();
	if (preserved) return preserved;
	const desired = String(row.desiredTitle ?? "").trim();
	if (desired && (row.state !== "user-locked" || desired !== row.lastWrittenTitle)) return desired;
	const usable = (value) => {
		const text = String(value ?? "").trim();
		if (!text || isNeutralTitle(text, workspace) || isLegacyTitle(text)) return "";
		return clipTitleBytes(text);
	};
	const mirror = usable(hubRecord(store, row.sessionId)?.title ?? "");
	if (mirror) return mirror;
	const member = usable(memberTitleOf(store, row.sessionId));
	if (member) return member;
	const topic = String(row.topic ?? "").trim();
	if (topic) {
		if (kind === "branch") return composeBranchTitle(topic);
		if (kind === "hub") return composeHubTitle(workspace, topic);
		return clipTitleBytes(topic);
	}
	return "";
}
/**
* One host write with the re-entrant retry loop, optionally deferred out of the
* current stack. The claim is registered immediately so the observer can
* attribute the resulting `session/title` event even when the write is deferred.
*/
async function runHostWrite(deps, sessionId, title, options) {
	claimHostWrite(sessionId, title);
	const attempt = () => retryReentrant(() => writeHostTitle(deps.ctx, sessionId, title));
	if (!options.defer) return attempt();
	return deferTitleTask(attempt);
}
/** Persist a failed write: keep the intent, record why, retry later. */
async function recordDeferred(deps, sessionId, row, composed, intent, result) {
	const reason = result.error ?? "host-write-failed";
	const live = isSessionLive(deps.ctx, sessionId);
	await patchTitleRow(deps.store, sessionId, {
		state: "deferred",
		desiredTitle: composed.desired || row.desiredTitle,
		autoTitle: composed.desired || row.autoTitle,
		desiredFull: composed.full,
		topic: composed.topic || row.topic,
		...intent.kind ? { kind: intent.kind } : {},
		...intent.workspaceKey ? { workspaceKey: intent.workspaceKey } : {},
		attempts: (row.attempts ?? 0) + 1,
		lastError: reason.slice(0, 300),
		source: intent.source ?? row.source
	});
	deps.logger.warn("supermemory: title deferred for " + sessionId + " (" + (live ? "host-write-failed" : "session-not-live") + "): " + reason);
	return {
		outcome: "deferred",
		title: composed.desired || row.desiredTitle,
		state: "deferred",
		reason: live ? reason : "session-not-live: " + reason
	};
}
/**
* Apply one naming intent. The ONLY function that writes a host title.
*
* @returns what happened; never throws (a naming failure must never break the
*   action that requested it — the caller's message/dispatch already happened).
*/
async function applySessionTitle(deps, intent) {
	const sessionId = String(intent.sessionId ?? "").trim();
	if (!sessionId) return {
		outcome: "skipped",
		title: "",
		reason: "missing-session-id"
	};
	if (!deps.store) return {
		outcome: "skipped",
		title: "",
		reason: "no-store"
	};
	try {
		return await enqueue(sessionId, () => applyInner(deps, {
			...intent,
			sessionId
		}));
	} catch (error) {
		deps.logger.warn("supermemory: title intent failed for " + sessionId + ": " + errorText(error));
		return {
			outcome: "skipped",
			title: "",
			reason: errorText(error)
		};
	}
}
async function applyInner(deps, intent) {
	const store = deps.store;
	const sessionId = intent.sessionId;
	let row = titleRow(store, sessionId);
	if (!row) row = await ensureTitleRow(store, {
		sessionId,
		workspaceKey: intent.workspaceKey,
		kind: intent.kind,
		source: intent.source
	});
	const kind = intent.kind ?? row.kind;
	const workspace = String(intent.workspaceKey ?? row.workspaceKey ?? "");
	if (intent.mode === "manual") {
		const validated = validateManualTitle(intent.explicitTitle ?? intent.topicText ?? "");
		if (!validated.ok) return {
			outcome: "skipped",
			title: row.desiredTitle,
			reason: validated.error
		};
		if (!isSessionLive(deps.ctx, sessionId)) return {
			outcome: "skipped",
			title: row.desiredTitle || row.autoTitle || "",
			reason: "session-not-live"
		};
		let autoTitle = recoverAutoTitle(store, row, kind, workspace);
		if (!autoTitle) {
			const before = readHostTitle(deps.ctx, sessionId)?.title;
			if (before && !isNeutralTitle(before, workspace) && !isLegacyTitle(before)) autoTitle = clipTitleBytes(before);
		}
		const { result } = await runHostWrite(deps, sessionId, validated.title, { defer: intent.defer });
		if (result.outcome === "none") {
			await patchTitleRow(store, sessionId, {
				...autoTitle ? { autoTitle } : {},
				attempts: (row.attempts ?? 0) + 1,
				lastError: (result.error ?? "host-write-failed").slice(0, 300)
			});
			return {
				outcome: "deferred",
				title: row.desiredTitle || autoTitle,
				state: row.state,
				reason: result.error ?? "host-write-failed"
			};
		}
		const accepted = result.accepted ?? validated.title;
		await patchTitleRow(store, sessionId, {
			state: "user-locked",
			kind,
			...autoTitle ? {
				autoTitle,
				desiredTitle: autoTitle,
				desiredFull: row.desiredFull || autoTitle
			} : {},
			lastWrittenTitle: accepted,
			lastTitleSeq: readHostTitle(deps.ctx, sessionId)?.seq,
			source: "manual",
			lockedReason: "manual",
			attempts: 0,
			lastError: ""
		});
		if (kind === "hub" && intent.mirror !== false) await mirrorHubTitle(store, sessionId, accepted, workspace);
		deps.logger.info("supermemory: session " + sessionId + " renamed by hand 「" + accepted + "」");
		return {
			outcome: result.outcome,
			title: accepted,
			state: "user-locked"
		};
	}
	if (intent.mode === "reset") row = await patchTitleRow(store, sessionId, {
		state: row.topic ? "named" : "provisional",
		lockedReason: ""
	}) ?? row;
	const locked = row.state === "user-locked";
	if (locked && !intent.force) return {
		outcome: "locked",
		title: row.desiredTitle || row.lastWrittenTitle,
		state: "user-locked",
		reason: row.lockedReason || "user-locked"
	};
	const composed = composeIntent(intent, row, kind);
	if (!composed.desired) return {
		outcome: "skipped",
		title: "",
		reason: "no-title"
	};
	const host = readHostTitle(deps.ctx, sessionId);
	const current = host?.title ?? "";
	const currentNeutral = !current || isNeutralTitle(current, workspace);
	const desiredNeutral = isNeutralTitle(composed.desired, workspace);
	if (!intent.force) {
		if (current && current !== row.lastWrittenTitle && !currentNeutral && current !== composed.desired) {
			const autoTitle = recoverAutoTitle(store, row, kind, workspace);
			await patchTitleRow(store, sessionId, {
				state: "user-locked",
				kind,
				...autoTitle ? {
					autoTitle,
					desiredTitle: autoTitle
				} : {},
				lastWrittenTitle: current,
				lastTitleSeq: host?.seq,
				lockedReason: "external-rename"
			});
			if (kind === "hub" && intent.mirror !== false) await mirrorHubTitle(store, sessionId, current, workspace);
			deps.logger.info("supermemory: session " + sessionId + " was renamed outside the plugin; auto-naming stops");
			return {
				outcome: "locked",
				title: current,
				state: "user-locked",
				reason: "external-rename"
			};
		}
		if (row.state === "named") {
			if (desiredNeutral || !currentNeutral || composed.desired !== row.desiredTitle) return {
				outcome: "already",
				title: current || row.desiredTitle,
				state: "named"
			};
		}
		if (composed.desired === row.desiredTitle && current === composed.desired) return {
			outcome: "already",
			title: current,
			state: row.state === "named" ? "named" : "provisional"
		};
	}
	const { result } = await runHostWrite(deps, sessionId, composed.desired, { defer: intent.defer });
	if (result.outcome === "none") return recordDeferred(deps, sessionId, row, composed, intent, result);
	const accepted = result.accepted ?? composed.desired;
	const acceptedNeutral = isNeutralTitle(accepted, workspace);
	const nextState = locked ? "user-locked" : acceptedNeutral && row.state !== "named" ? "provisional" : "named";
	await patchTitleRow(store, sessionId, {
		state: nextState,
		kind,
		...intent.workspaceKey ? { workspaceKey: intent.workspaceKey } : {},
		desiredTitle: accepted,
		autoTitle: accepted,
		desiredFull: composed.full,
		topic: composed.topic || row.topic,
		lastWrittenTitle: accepted,
		lastTitleSeq: readHostTitle(deps.ctx, sessionId)?.seq,
		source: intent.source ?? row.source,
		...intent.source === "manual" ? { lockedReason: "manual" } : {},
		attempts: 0,
		lastError: ""
	});
	if (kind === "hub" && intent.mirror !== false) await mirrorHubTitle(store, sessionId, accepted, workspace);
	deps.logger.info("supermemory: session " + sessionId + " named 「" + accepted + "」 (" + result.outcome + ")");
	return {
		outcome: result.outcome,
		title: accepted,
		state: nextState
	};
}
/** Manual rename (panel / GUI-equivalent): user-locked + exact bytes. */
async function renameSession(deps, input) {
	return applySessionTitle(deps, {
		sessionId: input.sessionId,
		workspaceKey: input.workspaceKey,
		kind: input.kind,
		explicitTitle: input.title,
		mode: "manual",
		force: true,
		defer: input.defer,
		source: "manual"
	});
}
/** Drop the user lock and recompute from the stored topic (restore auto naming). */
async function resetAutoTitle(deps, input) {
	const store = deps.store;
	const row = titleRow(store, input.sessionId);
	if (!row) return {
		outcome: "skipped",
		title: "",
		reason: "no-row"
	};
	const kind = input.kind ?? row.kind;
	const workspace = input.workspaceKey ?? row.workspaceKey;
	const autoTitle = recoverAutoTitle(store, row, kind, workspace);
	if (!autoTitle) return {
		outcome: "skipped",
		title: "",
		state: row.state,
		reason: "no-auto-title"
	};
	if (!isSessionLive(deps.ctx, row.sessionId)) return {
		outcome: "skipped",
		title: autoTitle,
		state: row.state,
		reason: "session-not-live"
	};
	return applySessionTitle(deps, {
		sessionId: input.sessionId,
		workspaceKey: workspace,
		kind,
		explicitTitle: autoTitle,
		mode: "reset",
		force: true,
		defer: input.defer,
		source: "reset"
	});
}
// src/session-title/durable.ts
/**
* Write `title` into every durable copy of one session: all dispatch rows whose
* branch is this session, and every topic-set member row for it. Idempotent;
* a closing/partial store loses only the projection.
*/
async function syncDurableTitles(store, sessionId, title) {
	const counts = {
		dispatches: 0,
		members: 0
	};
	const final = String(title ?? "").trim();
	if (!store || !sessionId || !final) return counts;
	try {
		for (const [id, row] of store.dispatches.entries()) {
			if (row.branchSessionId !== sessionId || row.title === final) continue;
			await store.dispatches.update(id, (record) => ({
				...record,
				title: final
			}));
			counts.dispatches += 1;
		}
	} catch {}
	try {
		for (const [setId, record] of store.topicsets.entries()) {
			let changed = false;
			const members = (record.members ?? []).map((member) => {
				if (member.sessionId !== sessionId || member.title === final) return member;
				changed = true;
				return {
					...member,
					title: final
				};
			});
			if (!changed) continue;
			await store.topicsets.update(setId, (row) => ({
				...row,
				members
			}));
			counts.members += 1;
		}
	} catch {}
	return counts;
}
/**
* Align ONE dispatch row's title with the branch's stable durable title. A
* CONTINUE/resume creates a new dispatch row; without this alignment the
* newest row would carry the new task's title and the branch card/list would
* silently rename a branch whose host/member title never changed.
*
* @returns true when the row was rewritten.
*/
async function syncDispatchTitle(store, dispatchId, title) {
	const final = String(title ?? "").trim();
	if (!store || !dispatchId || !final) return false;
	const row = store.dispatches.get(dispatchId);
	if (!row || row.title === final) return false;
	try {
		await store.dispatches.update(dispatchId, (record) => ({
			...record,
			title: final,
			updatedAt: Date.now()
		}));
		return true;
	} catch {
		return false;
	}
}
/** The session's naming kind (explicit > stored row > plugin id prefix). */
function titleKindOf(store, sessionId, explicit) {
	if (explicit && explicit !== "other") return explicit;
	const row = titleRow(store, sessionId);
	if (row && row.kind !== "other") return row.kind;
	return isPluginBranchId(sessionId) ? "branch" : "hub";
}
/**
* Manual rename: host + hub mirror (gate) then dispatch/member copies.
* Returns the gate result plus sync counts; a cold session is a `skipped`
* `session-not-live` (never resumed).
*/
async function renameSessionWithDurables(deps, input) {
	const kind = titleKindOf(deps.store, input.sessionId, input.kind);
	const result = await renameSession(deps, {
		...input,
		kind
	});
	if (result.outcome !== "host" && result.outcome !== "fallback") return result;
	const synced = await syncDurableTitles(deps.store, input.sessionId, result.title);
	return {
		...result,
		...synced
	};
}
/**
* Restore the automatic title: host + mirror (gate) then dispatch/member copies.
* A row with no recoverable automatic title is `skipped` `no-auto-title` and is
* NOT written.
*/
async function resetSessionWithDurables(deps, input) {
	const kind = titleKindOf(deps.store, input.sessionId, input.kind);
	const result = await resetAutoTitle(deps, {
		...input,
		kind
	});
	if (result.outcome !== "host" && result.outcome !== "fallback") return result;
	const synced = await syncDurableTitles(deps.store, input.sessionId, result.title);
	return {
		...result,
		...synced
	};
}
// src/chat-card.ts
/** Source field carrying the marker for a branch's dispatch input. */
const DISPATCH_SOURCE_FORM = "supermemory-dispatch";
/** Source field carrying the marker for a branch→hub relay. */
const RELAY_SOURCE_FORM = "relay";
/** Build the relay message source (branch → hub). */
function relaySource(input) {
	return {
		kind: "supermemory",
		form: RELAY_SOURCE_FORM,
		deliveryId: input.deliveryId,
		...input.fromSessionId ? { fromSessionId: input.fromSessionId } : {},
		...input.fromTitle ? { fromTitle: input.fromTitle } : {},
		...input.fromKind ? { fromKind: input.fromKind } : {},
		...input.dispatchId ? { dispatchId: input.dispatchId } : {},
		...input.groupId ? { groupId: input.groupId } : {},
		...input.task ? { task: input.task } : {},
		...input.topicSetTitle ? { topicSetTitle: input.topicSetTitle } : {},
		...input.capability ? { capability: input.capability } : {},
		...input.status ? { status: input.status } : {}
	};
}
/**
* Build the branch's first dispatch message source.
*
* `kind` stays 'user' ON PURPOSE (R25): the host's sidebar recency projection
* only advances on `user/message` with source.kind 'user'. The plugin's client
* card renderer keys off `form`, so the branch still sees a card while the
* session stays on top of the list.
*/
function dispatchSource(input) {
	return {
		kind: "user",
		form: DISPATCH_SOURCE_FORM,
		fromKind: "hub",
		...input.fromSessionId ? { fromSessionId: input.fromSessionId } : {},
		...input.fromTitle ? { fromTitle: input.fromTitle } : {},
		...input.task ? { task: input.task } : {},
		...input.topicSetTitle ? { topicSetTitle: input.topicSetTitle } : {},
		...input.capability ? { capability: input.capability } : {},
		...input.dispatchId ? { dispatchId: input.dispatchId } : {},
		...input.groupId ? { groupId: input.groupId } : {},
		...input.status ? { status: input.status } : {}
	};
}
// src/model-defaults.ts
const ROW_PREFIX = "model-defaults-";
/** Defensive copy: only a complete provider+model pair is a selection. */
function selectionOf(value) {
	if (!value || !value.provider || !value.model) return void 0;
	return {
		provider: String(value.provider),
		model: String(value.model),
		...value.reasoningEffort ? { reasoningEffort: String(value.reasoningEffort) } : {}
	};
}
function findRow(store, workspaceKey) {
	try {
		const table = store.modelDefaults;
		if (!table || typeof table.entries !== "function") return void 0;
		for (const [id, row] of table.entries()) if (row && row.workspaceKey === workspaceKey) return {
			id,
			row
		};
	} catch {}
}
/** Read one workspace's defaults. Never throws. */
function readModelDefaults(store, workspaceKey) {
	const key = String(workspaceKey ?? "");
	const fallback = {
		workspaceKey: key,
		source: "default"
	};
	if (!store || !key) return fallback;
	const found = findRow(store, key);
	if (!found) return fallback;
	const hub = selectionOf(found.row.hub);
	const branch = selectionOf(found.row.branch);
	return {
		workspaceKey: key,
		...hub ? { hub } : {},
		...branch ? { branch } : {},
		source: "stored"
	};
}
/** The default for one session kind, or undefined (follow the existing chain). */
function defaultModelFor(store, workspaceKey, kind) {
	const view = readModelDefaults(store, workspaceKey);
	return kind === "hub" ? view.hub : view.branch;
}
/**
* Save a partial patch:
*   - a complete selection replaces that kind's default;
*   - `null` clears it (falls back to the existing chain);
*   - an omitted key keeps the stored value;
*   - `reset: true` clears both (the row is deleted, so source returns default).
*/
async function writeModelDefaults(store, workspaceKey, patch, now = Date.now()) {
	const key = String(workspaceKey ?? "").trim();
	if (!key) throw new Error("缺少工作区键，无法保存默认模型。");
	const table = store.modelDefaults;
	if (!table) throw new Error("model_defaults 表不可用（存储域缺少该表）");
	const found = findRow(store, key);
	if (patch.reset) {
		if (found) await table.delete(found.id);
		return {
			workspaceKey: key,
			source: "default"
		};
	}
	const existing = found?.row;
	const hub = patch.hub === null ? void 0 : selectionOf(patch.hub) ?? selectionOf(existing?.hub);
	const branch = patch.branch === null ? void 0 : selectionOf(patch.branch) ?? selectionOf(existing?.branch);
	const record = {
		workspaceKey: key,
		...hub ? { hub } : {},
		...branch ? { branch } : {},
		updatedAt: now
	};
	if (!record.hub && !record.branch) {
		if (found) await table.delete(found.id);
		return {
			workspaceKey: key,
			source: "default"
		};
	}
	if (found) await table.update(found.id, () => record);
	else await table.put(ROW_PREFIX + key, record);
	return readModelDefaults(store, key);
}
// src/model-resolve.ts
/** A complete provider+model pair (effort preserved), or undefined. */
function asSelection(value) {
	if (!value || typeof value !== "object") return void 0;
	const row = value;
	const provider = typeof row.provider === "string" ? row.provider.trim() : "";
	const model = typeof row.model === "string" ? row.model.trim() : "";
	if (!provider || !model) return void 0;
	const effort = typeof row.reasoningEffort === "string" ? row.reasoningEffort.trim() : "";
	return {
		provider,
		model,
		...effort ? { reasoningEffort: effort } : {}
	};
}
/** The agent's model knob, when the host exposes one. */
function agentModelOf(agent) {
	const model = agent?.model;
	if (!model || typeof model !== "object") return void 0;
	return model;
}
/** The agent's CURRENT route (a recorded selection, else its options). */
function readAgentSelection(agent) {
	const model = agentModelOf(agent);
	if (!model || typeof model.current !== "function") return void 0;
	try {
		return asSelection(model.current());
	} catch {
		return;
	}
}
/** The agent session's cwd (workspace of the session, not of the caller). */
function agentCwdOf(agent) {
	const cwd = agent?.session?.header?.cwd;
	return typeof cwd === "string" && cwd ? cwd : void 0;
}
/**
* The HOST default model (`ctx.agentDefaultModel.currentSelection()`).
*
* Read through `ctx.get` on purpose: no `inject` entry is added, so a profile
* without the service (or an older host) answers undefined instead of throwing.
* An empty provider/model pair is NOT a selection: the host config can be blank
* while the service still exists, and treating an empty pair as a route is
* exactly the kind of fabricated model this round removes.
*/
function hostDefaultSelection(ctx) {
	if (!ctx) return void 0;
	try {
		const service = ctx.get?.("agentDefaultModel");
		if (!service || typeof service.currentSelection !== "function") return void 0;
		return asSelection(service.currentSelection());
	} catch {
		return;
	}
}
/** Human label of one source (relay text, diagnostics). */
function sourceLabel(source) {
	switch (source) {
		case "explicit": return "显式选择";
		case "member": return "分支级覆盖";
		case "topic-set": return "话题集默认";
		case "workspace": return "工作区默认";
		case "hub": return "中枢当前模型";
		case "host": return "宿主默认";
		case "existing": return "会话已有模型";
		case "none": return "无";
	}
}
/** "provider/model（思考强度 x）" for messages and audit lines. */
function describeSelection(selection) {
	if (!selection) return "（无）";
	return selection.provider + "/" + selection.model + (selection.reasoningEffort ? "（思考强度 " + selection.reasoningEffort + "）" : "");
}
/** Same complete selection (an absent effort is its own value; '' = absent). */
function sameModelSelection(left, right) {
	if (!left || !right) return false;
	const effortLeft = left.reasoningEffort ? left.reasoningEffort.trim() : "";
	const effortRight = right.reasoningEffort ? right.reasoningEffort.trim() : "";
	return left.provider === right.provider && left.model === right.model && effortLeft === effortRight;
}
/** One actionable, user-facing reason why a session cannot run. */
function noModelMessage(kind, action = "运行") {
	return "该" + (kind === "hub" ? "中枢会话" : "分支会话") + "没有可用模型（provider/model 均未设置），无法" + action + "：请先在 SuperMemory 面板「设置 → 默认模型」中为该类会话选择模型，或用 memory_set_model / 启动器显式指定 provider/model，也可以在宿主设置里配置默认模型后重试。";
}
/**
* A create/wake refusal that means "no provider/model", not a provider outage.
*
* Typed so the dispatch/reconcile/panel paths can report category
* `model-route` (deterministic → a blocking question) instead of "UNKNOWN".
*/
var ModelUnavailableError = class extends Error {
	code = "MODEL_UNAVAILABLE";
	constructor(message) {
		super(message);
		this.name = "ModelUnavailableError";
	}
};
/** Type guard that also tolerates a cross-module copy of the class. */
function isModelUnavailable(error) {
	return error instanceof ModelUnavailableError || typeof error === "object" && error !== null && error.code === "MODEL_UNAVAILABLE";
}
/** Resolve one session's route by the fixed precedence order above. */
function resolveModelForSession(deps, input) {
	const explicit = asSelection(input.explicit);
	if (explicit) return {
		selection: explicit,
		source: "explicit"
	};
	const member = asSelection(input.memberOverride);
	if (member) return {
		selection: member,
		source: "member"
	};
	const topicDefault = asSelection(input.topicSetDefault);
	if (topicDefault) return {
		selection: topicDefault,
		source: "topic-set"
	};
	const key = String(input.workspaceKey ?? "").trim() || (input.cwd ? workspaceKeyOf(input.cwd) : "");
	if (key) {
		const workspaceDefault = asSelection(defaultModelFor(deps.store, key, input.kind));
		if (workspaceDefault) return {
			selection: workspaceDefault,
			source: "workspace"
		};
	}
	const hub = asSelection(input.hubSelection) ?? asSelection(hubSelection(input.hubAgent));
	if (hub) return {
		selection: hub,
		source: "hub"
	};
	const host = hostDefaultSelection(deps.ctx);
	if (host) return {
		selection: host,
		source: "host"
	};
	return { source: "none" };
}
/**
* The universal guard: make sure ONE agent has a model before its turn starts.
*
* Rules (the user's explicit selection is never overwritten):
*  - the agent already reports a DIFFERENT selection → keep it untouched;
*  - the agent reports the SAME selection → `select()` it: a no-op when it is
*    recorded, and the durable write when the route only came from the
*    creation-time options (the restart-losing case);
*  - the agent reports NOTHING → resolve by precedence and `select()` it;
*  - nothing resolves → `ok:false` with an actionable message (callers must
*    refuse to create/followup — the host would otherwise fail the turn as
*    UNKNOWN with no route).
*
* Never throws; every host read/write is defensive.
*/
function ensureAgentModel(deps, input) {
	const model = agentModelOf(input.agent);
	const resolution = resolveModelForSession(deps, input);
	if (!model || typeof model.current !== "function" || typeof model.select !== "function") {
		const current = readAgentSelection(input.agent);
		return {
			ok: true,
			action: "unsupported",
			...current ? {
				selection: current,
				source: "existing"
			} : {},
			message: "宿主 agent 未暴露 model 接口：无法校验或写入模型，交由宿主路由决定。"
		};
	}
	const current = readAgentSelection(input.agent);
	if (current) {
		if (resolution.selection && sameModelSelection(current, resolution.selection)) try {
			model.select(resolution.selection);
			return {
				ok: true,
				action: "kept",
				selection: current,
				source: resolution.source,
				message: "会话模型已确认为 " + describeSelection(current) + "（来源：" + sourceLabel(resolution.source) + "）。"
			};
		} catch {
			return {
				ok: true,
				action: "kept",
				selection: current,
				source: "existing"
			};
		}
		return {
			ok: true,
			action: "kept",
			selection: current,
			source: "existing"
		};
	}
	if (!resolution.selection) return {
		ok: false,
		action: "none",
		source: "none",
		message: noModelMessage(input.kind)
	};
	const described = describeSelection(resolution.selection);
	const origin = sourceLabel(resolution.source);
	try {
		model.select(resolution.selection);
	} catch (error) {
		return {
			ok: false,
			action: "none",
			selection: resolution.selection,
			source: resolution.source,
			message: "已解析到模型 " + described + "（来源：" + origin + "），但写入会话失败：" + String(error).slice(0, 160) + "。请先在 SuperMemory 面板「设置 → 默认模型」中为该类会话选择模型，或用 memory_set_model / 启动器显式指定 provider/model，也可以在宿主设置里配置默认模型后重试。"
		};
	}
	const after = readAgentSelection(input.agent);
	if (!after) return {
		ok: false,
		action: "none",
		selection: resolution.selection,
		source: resolution.source,
		message: "已把模型 " + described + "（来源：" + origin + "）写入会话，但会话仍报告没有模型；请重试，或在面板「设置 → 默认模型」中显式保存后再试。"
	};
	return {
		ok: true,
		action: "applied",
		selection: after,
		source: resolution.source,
		message: "会话模型已补全为 " + describeSelection(after) + "（来源：" + origin + "）。"
	};
}
/** Round tokens of a task text: `R30`, `R30-B`, … (the round's own label). */
const ROUND_TOKEN = /(?:^|[^A-Za-z0-9])((?:R|r)\d{1,3}(?:-[A-Za-z]{1,3})?)/g;
/**
* The explicit branch title for one dispatch: the task's first line, markup
* stripped, descriptive lead-ins (「R31：」「任务：」「分支 · 」…) removed, and
* byte-clipped to 80 UTF-8 bytes ({@link TITLE_MAX_BYTES}) by the naming policy.
* When the task carries no readable line the neutral 「新会话」 fallback is
* returned.
*/
function branchTitleFor(task) {
	return composeBranchTitle(task);
}
/**
* Round tokens of a task text, upper-cased and de-duplicated (R30, R30-B…).
*
* A suffixed token also yields its bare round (`R30-B` → `R30-B`, `R30`): the
* requirement's tag shape is 话题集标签 + 轮次 + 任务性质 + 能力档位, and the
* bare round is what a hub filters by when a round fans out into A/B/C tasks.
*/
function roundTokensOf(task) {
	const out = [];
	const text = String(task ?? "");
	const push = (token) => {
		if (token && !out.includes(token)) out.push(token);
	};
	ROUND_TOKEN.lastIndex = 0;
	for (let match = ROUND_TOKEN.exec(text); match; match = ROUND_TOKEN.exec(text)) {
		const token = match[1].toUpperCase();
		push(token);
		const dash = token.indexOf("-");
		if (dash > 0) push(token.slice(0, dash));
	}
	return out;
}
/**
* The branch's tags: 话题集标签 + 轮次令牌 + 任务性质 + 能力档位.
*
* `kind` is the dispatch's nature (`verify` → 验证); `capability` the granted
* profile name (full / read / read-write / minimal). Order is stable so the
* chips read the same everywhere; the cap keeps a card bounded.
*/
function branchTagsFor(input) {
	const out = [];
	const push = (tag) => {
		const clean = String(tag ?? "").trim();
		if (!clean) return;
		const clipped = clipEllipsis(clean, 24);
		if (!out.includes(clipped) && out.length < 8) out.push(clipped);
	};
	for (const tag of input.topicTags ?? []) push(tag);
	for (const token of roundTokensOf(input.task ?? "")) push(token);
	push(input.kind === "verify" ? "验证" : void 0);
	push(input.capability);
	return out;
}
/**
* branchSessionId → the newest dispatch's explicit title + tags.
*
* Same newest-row-wins rule as `latestTaskByBranch` (hub-branches.ts): a
* branch's identity is its latest dispatch, and a resumed dispatch carries the
* mapping forward (resume.ts copies it). One pass over the dispatch table.
*/
function latestBranchMeta(store) {
	const latest = /* @__PURE__ */ new Map();
	if (store) for (const [, row] of store.dispatches.entries()) {
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId) continue;
		const current = latest.get(branchId);
		if (current && compareDispatchesNewestFirst(row, current.row) > 0) continue;
		latest.set(branchId, {
			title: String(row.title ?? ""),
			tags: [...row.tags ?? []],
			row
		});
	}
	const out = /* @__PURE__ */ new Map();
	for (const [branchId, row] of latest) out.set(branchId, {
		title: row.title,
		tags: row.tags
	});
	return out;
}
// src/branch-purpose.ts
/** Rule version: bump it when tokenisation/derivation changes (old keys fade). */
const PURPOSE_RULE_VERSION = "r63-v1";
/** Topic similarity above this is "high" (same subject). */
const TOPIC_HIGH_THRESHOLD = .5;
/** Below this the new task is weakly related to the set/branch. */
const TOPIC_LOW_THRESHOLD = .2;
/** Continuity above this is a direct follow-up of the same duty. */
const CONTINUITY_HIGH_THRESHOLD = .7;
const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const TOKEN_RE = /[\p{L}\p{N}_]+/gu;
/** Generic phrases removed before tokenising (they never identify a duty). */
const STOP_PHRASES = [
	"以及",
	"并且",
	"这个",
	"那个",
	"这些",
	"那些",
	"需要",
	"可以",
	"进行",
	"一下",
	"继续",
	"接着",
	"然后",
	"已经",
	"现在",
	"任务",
	"需求",
	"内容",
	"部分",
	"相关",
	"问题",
	"使用",
	"通过",
	"支持",
	"结果",
	"信息",
	"时间",
	"用户",
	"工作"
];
/** ASCII words too generic to identify a duty. */
const ASCII_STOP = /* @__PURE__ */ new Set([
	"the",
	"and",
	"for",
	"with",
	"task",
	"please",
	"code",
	"use",
	"add",
	"update",
	"fix",
	"a",
	"an",
	"of",
	"to",
	"in",
	"on",
	"by",
	"is",
	"are",
	"be",
	"it",
	"this",
	"that",
	"new",
	"old"
]);
/** Single Han characters that carry no duty signal on their own. */
const CHAR_STOP = /* @__PURE__ */ new Set([
	"的",
	"了",
	"和",
	"与",
	"及",
	"在",
	"是",
	"把",
	"对",
	"从",
	"到",
	"为",
	"这",
	"那",
	"个",
	"些",
	"上",
	"下",
	"中",
	"里",
	"我",
	"你",
	"他",
	"她",
	"们",
	"都",
	"就",
	"还",
	"也",
	"又",
	"很",
	"更",
	"最",
	"被",
	"让",
	"给",
	"用",
	"做",
	"把",
	"呢",
	"吧",
	"啊"
]);
/** Lower-case and strip generic phrases (longest first so overlaps cannot mangle). */
function normalizeText(text) {
	let out = String(text ?? "").toLowerCase();
	const phrases = [...STOP_PHRASES].sort((left, right) => right.length - left.length);
	for (const phrase of phrases) out = out.split(phrase).join(" ");
	return out;
}
/**
* CJK-aware tokenizer: Han runs become bigrams (a single Han char is dropped,
* unless part of a mixed run handled as ASCII), Latin/number runs become
* lower-case words of length >= 2. Bigrams are what makes "修构建" and
* "修构建 甲" share the same duty tokens (the ordinal suffix is dropped).
*/
function tokenize(text) {
	const source = normalizeText(text);
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	const push = (token) => {
		if (!token || seen.has(token)) return;
		seen.add(token);
		out.push(token);
	};
	const flushCjk = (run) => {
		if (run.length < 2) return;
		for (let index = 0; index + 1 < run.length; index += 1) {
			const bigram = run.slice(index, index + 2);
			if (CHAR_STOP.has(bigram[0]) && CHAR_STOP.has(bigram[1])) continue;
			push(bigram);
		}
	};
	const flushAscii = (run) => {
		const token = run.toLowerCase();
		if (token.length >= 2 && !ASCII_STOP.has(token)) push(token);
	};
	let cjkRun = "";
	let asciiRun = "";
	const flushAll = () => {
		flushCjk(cjkRun);
		flushAscii(asciiRun);
		cjkRun = "";
		asciiRun = "";
	};
	TOKEN_RE.lastIndex = 0;
	let match;
	while ((match = TOKEN_RE.exec(source)) !== null) {
		for (const char of match[0]) if (CJK_RE.test(char)) {
			flushAscii(asciiRun);
			asciiRun = "";
			cjkRun += char;
		} else {
			flushCjk(cjkRun);
			cjkRun = "";
			asciiRun += char;
		}
		flushAll();
	}
	return out;
}
/** File paths mentioned in a task -> normalised top-two directory scopes. */
function extractFileScope(task) {
	const text = String(task ?? "");
	const pattern = /(?:[A-Za-z]:)?[\\/]?(?:[A-Za-z0-9_.-]+[\\/])+[A-Za-z0-9_.-]+/g;
	const out = /* @__PURE__ */ new Set();
	let match;
	pattern.lastIndex = 0;
	while ((match = pattern.exec(text)) !== null) {
		const parts = match[0].replace(/\\/g, "/").replace(/^[A-Za-z]:\//, "").replace(/^\.\//, "").replace(/^\/+/, "").split("/").filter(Boolean);
		if (parts.length === 0) continue;
		const last = parts[parts.length - 1];
		const key = (parts.length > 1 && /\.[A-Za-z0-9]+$/.test(last) ? parts.slice(0, -1) : parts).slice(0, 2).join("/").toLowerCase();
		if (key) out.add(key);
	}
	return [...out].sort();
}
const KIND_RULES = [
	["verify", /(^|\s)verify|验证(?!码)|验收/iu],
	["fix", /修复|修正|修好|修一下|修|修改|解决|缺陷|故障|报错|错误|异常|卡死|卡住|失效|bug|regression|回归/iu],
	["feature", /实现|新增|添加|增加|支持|开发|功能|补齐|补全|完善|优化|改进|美化|调整|feat|implement/iu],
	["refactor", /重构|整理|清理|拆分|迁移|refactor/iu],
	["review", /评审|审阅|复核|盘点|调研|分析|排查|检查|定位|诊断|查明|查看|review/iu],
	["release", /发布|打包|版本|上线|release|tag/iu],
	["docs", /文档|说明|readme|注释|docs?/iu],
	["test", /测试|用例|冒烟|smoke|单测/iu]
];
/** Classify a task's nature (fix / feature / ... / general). */
function classifyKind(task, explicitKind) {
	if (explicitKind === "verify") return "verify";
	if (explicitKind === "test") return "test";
	const text = String(task ?? "");
	for (const [kind, pattern] of KIND_RULES) if (pattern.test(text)) return kind;
	return "general";
}
/** Classify what the task must produce (code / tests / docs / release / analysis / unknown). */
function classifyDeliverable(task, kind) {
	const text = String(task ?? "");
	if (/文档|说明|readme|注释|docs?/iu.test(text)) return "docs";
	if (/测试|用例|冒烟|smoke|单测/iu.test(text)) return "tests";
	if (/发布|打包|上线|release|tag/iu.test(text)) return "release";
	if (/评审|审阅|复核|盘点|调研|分析|方案|排查|检查|定位|诊断|查明/iu.test(text)) return "analysis";
	if (kind === "fix" || kind === "feature" || kind === "refactor") return "code";
	return "unknown";
}
const KIND_LABEL = {
	verify: "验证",
	fix: "修复",
	feature: "实现",
	refactor: "重构",
	review: "评审",
	release: "发布",
	docs: "文档",
	test: "测试",
	general: "任务"
};
/** Short, bounded text (code-point safe enough for labels). */
function clip(text, max) {
	const value = String(text ?? "").replace(/\s+/g, " ").trim();
	if (value.length <= max) return value;
	return value.slice(0, Math.max(0, max - 1)) + "…";
}
/** FNV-1a 32-bit; deterministic across processes (stable purpose keys). */
function stableHash(input) {
	let hash = 2166136261;
	const text = String(input ?? "");
	for (let index = 0; index < text.length; index += 1) {
		hash ^= text.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0).toString(16).padStart(8, "0");
}
/**
* Derive the stable duty profile of one task.
*
* The key deliberately EXCLUDES the capability profile: capability consistency
* is a separate hard gate (Q16), so the same duty keeps one key across a
* capability change instead of silently splitting the branch identity.
*/
function derivePurpose(input) {
	const task = String(input.task ?? "").trim();
	const title = String(input.title ?? "").trim();
	const basis = task || title;
	const kind = classifyKind(basis, input.kind);
	const deliverable = classifyDeliverable(basis, kind);
	const scope = extractFileScope(basis);
	const explicit = String(input.explicit ?? "").replace(/\s+/g, " ").trim();
	const tokens = tokenize((explicit ? explicit + " " : "") + basis + " " + title);
	const keyTokens = [...new Set(tokens)].sort().slice(0, 3).join(",");
	const key = explicit ? "p1-exp-" + stableHash(explicit.toLowerCase()) : "p1-" + stableHash([
		PURPOSE_RULE_VERSION,
		kind,
		deliverable,
		scope.join(","),
		keyTokens
	].join("|"));
	const labelToken = (input.topicTags ?? []).map((tag) => String(tag ?? "").trim()).find((tag) => tag.length >= 2 && basis.includes(tag)) || (scope.length > 0 ? scope[0] : tokens.length > 0 ? tokens[0] : "");
	const label = explicit ? clip(explicit, 60) : clip((KIND_LABEL[kind] ?? kind) + (labelToken ? " · " + labelToken : ""), 60);
	return {
		version: PURPOSE_RULE_VERSION,
		key,
		label,
		kind,
		deliverable,
		scope,
		tokens,
		source: explicit ? "explicit" : "derived"
	};
}
/** Is the purpose specific enough to gate reuse on? (Q13: unclear -> new) */
function purposeClarity(profile) {
	if (!profile) return false;
	if (profile.source === "explicit" && profile.label.trim().length >= 2) return true;
	if (profile.tokens.length === 0) return false;
	return profile.kind !== "general" || profile.deliverable !== "unknown" || profile.scope.length > 0;
}
/** Rebuild a stored purpose (member/dispatch row) without model calls. */
function purposeFromStored(input) {
	const label = String(input.purpose ?? "").trim();
	const storedKey = String(input.purposeKey ?? "").trim();
	if (!label && !storedKey) return void 0;
	const basis = [
		label,
		input.fallbackTitle,
		input.fallbackTask
	].filter((part) => String(part ?? "").trim()).join(" ");
	const storedKind = String(input.purposeKind ?? "").trim();
	const kind = storedKind && storedKind !== "general" ? storedKind : classifyKind(basis, input.kind);
	const storedDeliverable = String(input.purposeDeliverable ?? "").trim();
	const deliverable = storedDeliverable && storedDeliverable !== "unknown" ? storedDeliverable : classifyDeliverable(basis, kind);
	const storedScope = (input.purposeScope ?? []).map((part) => String(part).toLowerCase()).filter(Boolean).sort();
	const scope = storedScope.length > 0 ? storedScope : extractFileScope(basis);
	const tokens = tokenize(basis);
	const keyTokens = [...new Set(tokens)].sort().slice(0, 3).join(",");
	const key = storedKey || "p1-" + stableHash([
		"r63-v1",
		kind,
		deliverable,
		scope.join(","),
		keyTokens
	].join("|"));
	return {
		version: PURPOSE_RULE_VERSION,
		key,
		label: label || clip((KIND_LABEL[kind] ?? kind) + (scope[0] ? " · " + scope[0] : ""), 60),
		kind,
		deliverable,
		scope,
		tokens,
		source: "stored"
	};
}
function rowAt(row) {
	return Math.max(Number(row.updatedAt) || 0, Number(row.createdAt) || 0);
}
/** Collect the durable ledger facts of one branch (pure read). */
function branchLedgerFacts(store, branchSessionId) {
	const facts = {
		branchSessionId,
		dispatches: 0,
		openDispatches: 0,
		recentTasks: [],
		hubs: [],
		lastActivityAt: 0
	};
	if (!store || !branchSessionId) return facts;
	let latestRow;
	let lastTerminalRow;
	const matchedRows = [];
	for (const [, row] of store.dispatches.entries()) {
		if (String(row.branchSessionId ?? "") !== branchSessionId) continue;
		matchedRows.push(row);
		const at = rowAt(row);
		const entry = {
			status: row.status,
			...row.failureIgnoredAt ? { failureIgnoredAt: row.failureIgnoredAt } : {},
			task: String(row.task ?? ""),
			capability: String(row.capability ?? ""),
			purpose: String(row.purpose ?? ""),
			purposeKey: String(row.purposeKey ?? ""),
			hubSessionId: String(row.hubSessionId ?? ""),
			at
		};
		facts.dispatches += 1;
		if (isOpenDispatch(row)) facts.openDispatches += 1;
		if (entry.hubSessionId && !facts.hubs.includes(entry.hubSessionId)) facts.hubs.push(entry.hubSessionId);
		if (at > facts.lastActivityAt) facts.lastActivityAt = at;
		if (!latestRow || compareDispatchesNewestFirst(row, latestRow) < 0) {
			latestRow = row;
			facts.latest = entry;
		}
		if (!isOpenDispatch(row) && (!lastTerminalRow || compareDispatchesNewestFirst(row, lastTerminalRow) < 0)) {
			lastTerminalRow = row;
			facts.lastTerminal = entry;
		}
	}
	matchedRows.sort(compareDispatchesNewestFirst);
	facts.recentTasks = matchedRows.slice(0, 5).map((row) => String(row.task ?? "").trim()).filter(Boolean);
	return facts;
}
/** Health of a branch: busy > latest terminal verdict > legacy unknown. */
function branchHealth(facts) {
	if (facts.openDispatches > 0) return "busy";
	const terminal = facts.lastTerminal;
	if (!terminal) return "unknown";
	if (terminal.status === "delivered") return "healthy";
	if ((terminal.status === "failed" || terminal.status === "interrupted") && terminal.failureIgnoredAt) return "healthy";
	if (terminal.status === "failed") return "failed";
	if (terminal.status === "interrupted") return "interrupted";
	return "unknown";
}
/** Tokens of one branch's latest delivered summary (episode 成果摘要). */
function latestOutcomeTokens(store, branchSessionId) {
	if (!store) return [];
	let bestSummary = "";
	let bestAt = -1;
	for (const [, episode] of store.episodes.entries()) {
		if (String(episode.branchSessionId ?? "") !== branchSessionId) continue;
		const at = Number(episode.timeEnd) || 0;
		if (at < bestAt) continue;
		bestAt = at;
		bestSummary = [String(episode.summary ?? ""), ...episode.nextSteps ?? []].join(" ");
	}
	return bestSummary ? tokenize(bestSummary) : [];
}
/** Build candidate facts for one stored member. */
function candidateFactsFor(store, topicSet, member, now = Date.now()) {
	const ledger = branchLedgerFacts(store, member.sessionId);
	const title = String(member.title ?? "").trim();
	const derived = purposeFromStored({
		purpose: member.purpose,
		purposeKey: member.purposeKey,
		purposeKind: member.purposeKind,
		purposeScope: member.purposeScope,
		purposeDeliverable: member.purposeDeliverable,
		fallbackTask: ledger.latest?.task ?? "",
		fallbackTitle: title,
		topicTags: topicSet.keywords
	}) ?? purposeFromStored({
		purpose: ledger.latest?.purpose ?? "",
		purposeKey: ledger.latest?.purposeKey ?? "",
		fallbackTask: ledger.latest?.task ?? "",
		fallbackTitle: title,
		topicTags: topicSet.keywords
	}) ?? derivePurpose({
		task: ledger.latest?.task ?? "",
		title,
		topicTags: topicSet.keywords
	});
	const lastActiveAt = Math.max(Number(member.lastActiveAt) || 0, ledger.lastActivityAt);
	return {
		member,
		branchSessionId: member.sessionId,
		title,
		ledger,
		purpose: derived,
		purposeClear: purposeClarity(derived),
		health: branchHealth(ledger),
		sealed: Boolean(member.sealed),
		capability: String(ledger.latest?.capability ?? member.capability ?? ""),
		lastActiveAt,
		outcomeTokens: latestOutcomeTokens(store, member.sessionId)
	};
}
function tierOf(score, high, low) {
	if (score >= high) return "high";
	if (score >= low) return "mid";
	return "low";
}
/** Overlap coefficient: |A∩B| / min(|A|,|B|) — robust to very different task lengths. */
function overlapCoefficient(left, right) {
	const a = new Set(left);
	const b = new Set(right);
	if (a.size === 0 || b.size === 0) return 0;
	let shared = 0;
	for (const token of a) if (b.has(token)) shared += 1;
	return shared / Math.min(a.size, b.size);
}
function jaccard(left, right) {
	const a = new Set(left);
	const b = new Set(right);
	if (a.size === 0 && b.size === 0) return 1;
	if (a.size === 0 || b.size === 0) return 0;
	let shared = 0;
	for (const token of a) if (b.has(token)) shared += 1;
	return shared / (a.size + b.size - shared);
}
function containsText(haystack, needle) {
	if (!needle || needle.length < 2) return false;
	return String(haystack ?? "").toLowerCase().includes(needle.toLowerCase());
}
/** Tokens of a topic set's title + keywords (the durable subject vocabulary). */
function topicTokensOf(topicSet) {
	return tokenize([String(topicSet.title ?? ""), ...topicSet.keywords ?? []].join(" "));
}
function branchVocabulary(candidate) {
	const recent = candidate.ledger.recentTasks?.length ? candidate.ledger.recentTasks : candidate.ledger.latest?.task ? [candidate.ledger.latest.task] : [];
	return [
		...candidate.purpose?.tokens ?? [],
		...tokenize(recent.join(" ")),
		...candidate.outcomeTokens
	];
}
/**
* Topic similarity: task↔branch token overlap combined with topic-set signal
* (literal tag hits OR tokenized title/keyword overlap). Auto-created topic
* sets start with empty keywords and a full-sentence title; using tokenized
* topic overlap keeps sparse metadata from capping similarity below 0.50.
*/
function topicSimilarity(task, taskTokens, candidate, topicSet, taskScope = []) {
	const rawOverlap = overlapCoefficient(taskTokens, branchVocabulary(candidate));
	const branchScope = candidate.purpose?.scope ?? [];
	const scopeOverlap = taskScope.length > 0 && branchScope.length > 0 ? jaccard(taskScope, branchScope) : 0;
	const overlap = scopeOverlap > 0 ? Math.max(rawOverlap, scopeOverlap * .6 + rawOverlap * .4) : rawOverlap;
	const tags = [...topicSet.keywords ?? [], ...topicSet.title ? [topicSet.title] : []].map((tag) => String(tag ?? "").trim()).filter((tag) => tag.length >= 2);
	let hits = 0;
	for (const tag of tags) if (containsText(task, tag)) hits += 1;
	const tagHit = tags.length === 0 ? 0 : Math.min(1, hits / Math.min(2, tags.length));
	const topicTokens = topicTokensOf(topicSet);
	const topicTokenOverlap = overlapCoefficient(taskTokens, topicTokens);
	const topicSignal = Math.max(tagHit, topicTokenOverlap);
	if (tags.length === 0 && topicTokens.length === 0) return Math.max(0, Math.min(1, overlap));
	const combined = Math.max(overlap * .65 + topicSignal * .35, overlap * .5 + tagHit * .5);
	return Math.max(0, Math.min(1, combined));
}
const FOLLOW_UP_RE = /(继续|接着|下一步|补做|补充|紧随|然后做|上一次|上次|刚才|同一|后续|再修|再改|再补|再调|顺便|接着做|进一步|一起修|一并)/iu;
/** A new task that explicitly points back at the branch's last task. */
function isFollowUpTask(task) {
	return FOLLOW_UP_RE.test(String(task ?? ""));
}
/** Continuity: is the new task the SAME duty directly continued? */
function taskContinuity(input) {
	const branch = input.candidate.purpose;
	const branchTokens = branchVocabulary(input.candidate);
	const overlap = overlapCoefficient(input.taskPurpose.tokens, branchTokens);
	const explicitLabelMatch = Boolean(branch && input.taskPurpose.source === "explicit" && branch.label.trim().toLowerCase() === input.taskPurpose.label.trim().toLowerCase());
	const purposeMatch = Boolean(branch && (branch.key === input.taskPurpose.key || explicitLabelMatch));
	const newScope = input.taskPurpose.scope;
	const oldScope = branch?.scope ?? [];
	let scopeAgreement = .75;
	if (newScope.length > 0 && oldScope.length > 0) scopeAgreement = jaccard(newScope, oldScope);
	else if (newScope.length > 0 || oldScope.length > 0) scopeAgreement = .45;
	const newKind = input.taskPurpose.kind;
	const oldKind = branch?.kind ?? "general";
	const newDeliverable = input.taskPurpose.deliverable;
	const oldDeliverable = branch?.deliverable ?? "unknown";
	const investigationToAction = oldKind === "review" && (newKind === "fix" || newKind === "feature") && newDeliverable === "code" && overlap >= .6;
	const deliverableMatch = newDeliverable === oldDeliverable && newDeliverable !== "unknown" ? 1 : investigationToAction ? .8 : newDeliverable === "unknown" || oldDeliverable === "unknown" ? .5 : 0;
	const kindMatch = newKind === oldKind && newKind !== "general" ? 1 : investigationToAction ? .8 : newKind === "general" || oldKind === "general" ? .5 : 0;
	const followUp = isFollowUpTask(input.task);
	const score = .3 * overlap + .2 * scopeAgreement + .25 * deliverableMatch + .2 * kindMatch + .1 * (followUp ? 1 : 0) + .25 * (purposeMatch ? 1 : 0);
	return {
		score: Math.max(0, Math.min(1, score)),
		purposeMatch,
		directContinuation: purposeMatch || followUp && scopeAgreement >= .75 && deliverableMatch === 1 && kindMatch === 1 && overlap >= .35,
		scopeAgreement,
		deliverableMatch,
		kindMatch,
		overlap,
		followUp
	};
}
function gateOf(candidate, requestedCapability) {
	if (candidate.health === "busy") return "busy";
	if (candidate.health === "failed") return "last-failed";
	if (candidate.health === "interrupted") return "last-interrupted";
	if (candidate.sealed) return "sealed";
	if (!candidate.purposeClear) return "branch-purpose-unclear";
	const known = String(candidate.capability ?? "").trim();
	if (known && known !== requestedCapability) return "capability-mismatch";
}
function rankByScore(left, right) {
	if (right.score !== left.score) return right.score - left.score;
	return right.facts.lastActiveAt - left.facts.lastActiveAt;
}
/**
* Evaluate one new task against the candidate pool (PURE).
*
* Mode semantics preserved from the host contract:
*  - new: never reuse;
*  - fork: the caller may fork an explicit parent, otherwise a fresh branch;
*  - continue: explicit user intent -> bypass the new-task gates (busy queues);
*  - auto: hard gates + high topic & high continuity only.
*/
function evaluateReuse(input, candidates) {
	const warnings = [];
	const scored = candidates.map((facts) => {
		const topic = topicSimilarity(input.task, input.taskPurpose.tokens, facts, input.topicSet, input.taskPurpose.scope);
		const continuity = taskContinuity({
			task: input.task,
			taskPurpose: input.taskPurpose,
			candidate: facts
		});
		const ageDays = facts.lastActiveAt > 0 ? Math.max(0, Math.round((input.now - facts.lastActiveAt) / 864e5)) : -1;
		const observedContext = Number(facts.member.lastContextChars) || 0;
		const contextChars = observedContext > 0 ? observedContext : null;
		const rejection = gateOf(facts, input.requestedCapability);
		const candidateWarnings = [];
		if (facts.health === "unknown") candidateWarnings.push("health-unknown-legacy");
		if (!String(facts.capability ?? "").trim()) candidateWarnings.push("capability-unknown-legacy");
		if (ageDays > 30) candidateWarnings.push("branch-older-than-30d");
		if (observedContext > 12e4) candidateWarnings.push("context-large-observed");
		const score = continuity.score * .5 + topic * .25 + (continuity.purposeMatch ? .15 : 0) + continuity.scopeAgreement * .06 + continuity.deliverableMatch * .04;
		return {
			facts,
			topic,
			topicTier: tierOf(topic, TOPIC_HIGH_THRESHOLD, TOPIC_LOW_THRESHOLD),
			continuity: continuity.score,
			continuityTier: tierOf(continuity.score, CONTINUITY_HIGH_THRESHOLD, .35),
			purposeMatch: continuity.purposeMatch,
			directContinuation: continuity.directContinuation,
			scopeAgreement: continuity.scopeAgreement,
			deliverableMatch: continuity.deliverableMatch,
			score: Math.max(0, Math.min(1, score)),
			eligible: rejection === void 0,
			...rejection ? { rejection } : {},
			ageDays,
			contextChars,
			warnings: candidateWarnings
		};
	});
	scored.sort(rankByScore);
	const rejected = scored.filter((entry) => entry.rejection !== void 0).map((entry) => ({
		branchSessionId: entry.facts.branchSessionId,
		why: String(entry.rejection)
	}));
	const diagnosticsBase = {
		ruleVersion: PURPOSE_RULE_VERSION,
		mode: input.mode,
		action: "new",
		reason: "",
		candidatesConsidered: scored.length,
		eligible: scored.filter((entry) => entry.eligible).length,
		rejected,
		warnings
	};
	if (input.mode === "new") return {
		action: "new",
		reason: "new-explicit",
		reuseOrder: [],
		order: [],
		observation: false,
		diagnostics: {
			...diagnosticsBase,
			reason: "new-explicit"
		}
	};
	if (input.mode === "fork") return {
		action: "fork",
		reason: "fork-explicit",
		reuseOrder: [],
		order: [],
		observation: false,
		diagnostics: {
			...diagnosticsBase,
			action: "fork",
			reason: "fork-explicit"
		}
	};
	if (input.mode === "continue") {
		if (scored.length === 0) return {
			action: "new",
			reason: "no-candidate",
			reuseOrder: [],
			order: [],
			observation: false,
			diagnostics: {
				...diagnosticsBase,
				reason: "no-candidate"
			}
		};
		const chosen = scored[0];
		return {
			action: "reuse",
			reason: "explicit-continue",
			chosen,
			reuseOrder: [chosen],
			order: scored,
			observation: false,
			diagnostics: {
				...diagnosticsBase,
				action: "reuse",
				reason: "explicit-continue",
				topicTier: chosen.topicTier,
				continuityTier: chosen.continuityTier,
				purposeMatch: chosen.purposeMatch,
				chosen: {
					branchSessionId: chosen.facts.branchSessionId,
					topic: chosen.topic,
					continuity: chosen.continuity,
					purposeMatch: chosen.purposeMatch,
					score: chosen.score,
					reuseCount: Number(chosen.facts.member.reuseCount) || 0
				},
				ageDays: chosen.ageDays >= 0 ? chosen.ageDays : void 0,
				warnings: [...warnings, ...chosen.warnings]
			}
		};
	}
	if (!purposeClarity(input.taskPurpose)) return {
		action: "new",
		reason: "task-purpose-unclear",
		reuseOrder: [],
		order: scored,
		observation: false,
		diagnostics: {
			...diagnosticsBase,
			reason: "task-purpose-unclear"
		}
	};
	if (scored.length === 0) return {
		action: "new",
		reason: "no-candidate",
		reuseOrder: [],
		order: [],
		observation: false,
		diagnostics: {
			...diagnosticsBase,
			reason: "no-candidate"
		}
	};
	const eligible = scored.filter((entry) => entry.eligible);
	if (eligible.length === 0) {
		const priority = [
			"last-failed",
			"last-interrupted",
			"capability-mismatch",
			"sealed",
			"branch-purpose-unclear",
			"busy"
		];
		let reason = "no-eligible-candidate";
		for (const candidateReason of priority) if (rejected.some((entry) => entry.why === candidateReason)) {
			reason = candidateReason;
			break;
		}
		return {
			action: "new",
			reason,
			reuseOrder: [],
			order: scored,
			observation: false,
			diagnostics: {
				...diagnosticsBase,
				reason
			}
		};
	}
	const reuseOrder = eligible.filter((entry) => entry.topicTier === "high" && (entry.continuityTier === "high" || entry.directContinuation)).sort(rankByScore);
	const best = reuseOrder[0] ?? eligible[0];
	if (reuseOrder.length > 0) return {
		action: "reuse",
		reason: "same-purpose-continuation",
		chosen: reuseOrder[0],
		reuseOrder,
		order: scored,
		observation: false,
		diagnostics: {
			...diagnosticsBase,
			action: "reuse",
			reason: "same-purpose-continuation",
			topicTier: reuseOrder[0].topicTier,
			continuityTier: reuseOrder[0].continuityTier,
			purposeMatch: reuseOrder[0].purposeMatch,
			chosen: {
				branchSessionId: reuseOrder[0].facts.branchSessionId,
				topic: reuseOrder[0].topic,
				continuity: reuseOrder[0].continuity,
				purposeMatch: reuseOrder[0].purposeMatch,
				score: reuseOrder[0].score,
				reuseCount: Number(reuseOrder[0].facts.member.reuseCount) || 0
			},
			ageDays: reuseOrder[0].ageDays >= 0 ? reuseOrder[0].ageDays : void 0,
			warnings: [...warnings, ...reuseOrder[0].warnings]
		}
	};
	const bestByTopic = [...eligible].sort((left, right) => right.topic - left.topic || right.score - left.score)[0] ?? best;
	if (bestByTopic && bestByTopic.topicTier === "high") return {
		action: "new",
		reason: "same-topic-different-duty",
		reuseOrder: [],
		order: scored,
		handoffFrom: bestByTopic.facts.branchSessionId,
		observation: false,
		diagnostics: {
			...diagnosticsBase,
			reason: "same-topic-different-duty",
			topicTier: bestByTopic.topicTier,
			continuityTier: bestByTopic.continuityTier,
			purposeMatch: bestByTopic.purposeMatch,
			handoffFrom: bestByTopic.facts.branchSessionId,
			ageDays: bestByTopic.ageDays >= 0 ? bestByTopic.ageDays : void 0,
			warnings: [...warnings, ...bestByTopic.warnings]
		}
	};
	if (!eligible.some((entry) => entry.topicTier !== "low")) return {
		action: "new",
		reason: "weak-topic",
		reuseOrder: [],
		order: scored,
		observation: false,
		diagnostics: {
			...diagnosticsBase,
			reason: "weak-topic"
		}
	};
	return {
		action: "new",
		reason: "grey-zone",
		reuseOrder: [],
		order: scored,
		handoffFrom: bestByTopic?.facts.branchSessionId,
		observation: true,
		diagnostics: {
			...diagnosticsBase,
			reason: "grey-zone",
			observation: "grey-zone",
			topicTier: bestByTopic?.topicTier,
			continuityTier: bestByTopic?.continuityTier,
			purposeMatch: bestByTopic?.purposeMatch,
			handoffFrom: bestByTopic?.facts.branchSessionId,
			ageDays: bestByTopic && bestByTopic.ageDays >= 0 ? bestByTopic.ageDays : void 0,
			warnings: [...warnings, ...bestByTopic?.warnings ?? []]
		}
	};
}
/** One-line, hub-visible explanation of a reuse/new decision (receipt text). */
function renderAcquireNote(action, reason) {
	const mode = String(action ?? "").trim();
	const why = String(reason ?? "").trim();
	if (!mode && !why) return "";
	if (mode === "reused" || mode === "continued" || mode === "reuse") {
		if (why === "explicit-continue") return "（分支：显式继续，忙则排队）";
		if (why === "same-purpose-continuation") return "（分支：同一用途的直接后续，自动复用）";
		return "（分支：复用已有分支" + (why ? "，原因 " + why : "") + "）";
	}
	return "（分支：" + ({
		"new-explicit": "显式要求新建",
		"fork-explicit": "显式 fork 继承前缀",
		"fork-failed-new": "fork 失败，改为新建",
		"fork-no-parent": "无可 fork 的父分支，改为新建",
		"same-topic-different-duty": "主题相关但职责不同，新建并附前序结论摘要",
		"grey-zone": "相关性处于灰色区间，保守新建并附前序结论摘要",
		"weak-topic": "与现有分支弱相关，全新分支",
		"task-purpose-unclear": "新任务用途不明确，不自动复用",
		"branch-purpose-unclear": "现有分支用途不明确，不自动复用",
		"capability-mismatch": "能力档位不一致，默认新建",
		"last-failed": "最近一次派发失败，不自动复用",
		"last-interrupted": "最近一次派发中断，不自动复用",
		"sealed": "原分支已显式封存，不自动复用",
		busy: "相关分支都在忙，新建",
		"resume-failed-new": "复用分支无法恢复，新建",
		"no-candidate": "没有可复用候选，新建",
		"no-eligible-candidate": "候选均未通过门禁，新建"
	}[why] ?? (why || "新建")) + "）";
}
/** Persistable diagnostics JSON, bounded so a dispatch row stays small. */
function serializeDiagnostics(diagnostics, limit = 1600) {
	try {
		const text = JSON.stringify(diagnostics);
		return text.length <= limit ? text : text.slice(0, Math.max(0, limit - 1)) + "…";
	} catch {
		return "";
	}
}
function clipText(text, limit) {
	const value = String(text ?? "").replace(/\s+/g, " ").trim();
	if (value.length <= limit) return {
		text: value,
		truncated: false
	};
	return {
		text: clipMarked(value, limit),
		truncated: true
	};
}
function latestEpisodeOf(store, branchSessionId) {
	let best;
	for (const [id, episode] of store.episodes.entries()) {
		if (String(episode.branchSessionId ?? "") !== branchSessionId) continue;
		if (!best || Number(episode.timeEnd) >= Number(best.episode.timeEnd)) best = {
			id,
			episode
		};
	}
	return best;
}
function latestDeliveredPayloadOf(store, branchSessionId) {
	const dispatchIds = /* @__PURE__ */ new Set();
	let latestAt = -1;
	let latestId = "";
	for (const [id, row] of store.dispatches.entries()) {
		if (String(row.branchSessionId ?? "") !== branchSessionId) continue;
		if (row.status !== "delivered") continue;
		const at = Math.max(Number(row.updatedAt) || 0, Number(row.createdAt) || 0);
		if (at > latestAt) {
			latestAt = at;
			latestId = id;
		}
		dispatchIds.add(id);
	}
	if (!latestId) return "";
	let payload = "";
	for (const [, item] of store.outbox.entries()) {
		if (String(item.dispatchId ?? "") !== latestId) continue;
		if (item.status !== "relayed" && item.status !== "confirmed" && item.status !== "pending") continue;
		if (String(item.payload ?? "").length > payload.length) payload = String(item.payload);
	}
	return payload;
}
/**
* Bounded context observation of one branch: chars of its latest delivered
* episode (summary + full result), else its delivered relay payload. 0 means
* "unknown" — the observation is NEVER a hard gate (Q17).
*/
function latestDeliveredContextChars(store, branchSessionId) {
	if (!store || !branchSessionId) return 0;
	const episode = latestEpisodeOf(store, branchSessionId);
	if (episode) {
		const chars = String(episode.episode.summary ?? "").length + String(episode.episode.result ?? "").length;
		if (chars > 0) return chars;
	}
	return latestDeliveredPayloadOf(store, branchSessionId).length;
}
/** Latest task text of one branch (newest dispatch row wins). */
function latestTaskOfBranch(store, branchSessionId) {
	let best = "";
	let bestAt = -1;
	if (!store) return "";
	for (const [, row] of store.dispatches.entries()) {
		if (String(row.branchSessionId ?? "") !== branchSessionId) continue;
		const at = Math.max(Number(row.updatedAt) || 0, Number(row.createdAt) || 0);
		if (at >= bestAt) {
			bestAt = at;
			best = String(row.task ?? "");
		}
	}
	return best;
}
/**
* Build the bounded handoff summary for a new branch.
*
* Missing data is reported as an explicit UNKNOWN marker with the reason; the
* summary never invents conclusions it did not read.
*/
function buildHandoffSummary(store, branchSessionId, options = {}) {
	const max = Math.max(120, Math.min(600, Number(options.max) || 600));
	const task = latestTaskOfBranch(store, branchSessionId);
	const unknownText = "（前序结论：未知——没有可用的交付摘要，不要臆测未记录的内容。）";
	if (!store || !branchSessionId) return {
		text: unknownText,
		source: "unknown",
		branchSessionId,
		task,
		truncated: false
	};
	const episode = latestEpisodeOf(store, branchSessionId);
	if (episode) {
		const parts = [];
		const summary = String(episode.episode.summary ?? "").trim();
		if (summary) parts.push(summary);
		const decisions = (episode.episode.decisions ?? []).map((value) => String(value ?? "").trim()).filter(Boolean);
		if (decisions.length > 0) parts.push("关键决策：" + decisions.slice(0, 4).join("；"));
		const nextSteps = (episode.episode.nextSteps ?? []).map((value) => String(value ?? "").trim()).filter(Boolean);
		if (nextSteps.length > 0) parts.push("下一步：" + nextSteps.slice(0, 3).join("；"));
		const files = (episode.episode.files ?? []).map((value) => String(value ?? "").trim()).filter(Boolean);
		if (files.length > 0) parts.push("涉及文件：" + files.slice(0, 5).join("、"));
		const assembled = parts.join("。").replace(/。+/g, "。").trim();
		if (assembled) {
			const clipped = clipText(assembled, max);
			return {
				text: clipped.text,
				source: "episode",
				branchSessionId,
				task,
				episodeId: episode.id,
				truncated: clipped.truncated
			};
		}
	}
	const payload = latestDeliveredPayloadOf(store, branchSessionId);
	if (payload.trim()) {
		const clipped = clipText(payload, max);
		return {
			text: clipped.text,
			source: "relay",
			branchSessionId,
			task,
			truncated: clipped.truncated
		};
	}
	return {
		text: unknownText,
		source: "unknown",
		branchSessionId,
		task,
		truncated: false
	};
}
/** Render the handoff block appended to a NEW branch's first message. */
function renderHandoffBlock(handoff, options = {}) {
	if (!handoff || !handoff.text) return "";
	const max = Math.max(120, Math.min(600, Number(options.max) || 600));
	const clipped = clipText(handoff.text, max);
	const source = handoff.source === "episode" ? "来自前序分支的交付摘要" : handoff.source === "relay" ? "来自前序分支的交付回执（有界摘录）" : "没有可用的前序交付摘要";
	return "[前序结论摘要｜交接自 " + handoff.branchSessionId.slice(0, 18) + "｜" + source + "]\n" + clipped.text + "\n（以上为有界摘要，不含完整日志；需要细节请查记忆或重新确认。）";
}
// src/workspace.ts
/**
* Workspace visibility for branch sessions (§1.5 / P1) and one-time recovery
* of legacy archived branches.
*
* - Newly created / forked branches carry `origin: 'side'` in their session
*   header (DSH 0.3+), so DSH natively hides them from the left sidebar even
*   when the SuperMemory plugin is disabled/closed — no archiving required.
* - Legacy branches created before `origin: 'side'` stay ordinary sessions
*   (marked with the 「分支」 badge while the plugin is enabled, and shown as
*   plain sessions if the plugin is disabled). `unarchiveLegacyBranches`
*   restores any `branch-*` / `fork-*` sessions previously auto-archived into
*   `archivedSessionIds`, without touching user-archived `session-*` rows.
* @module supermemory/workspace
*/
const LEGACY_BRANCH_UNARCHIVE_MARKER = "legacy-branch-unarchive";
function registryOf(ctx) {
	if (!ctx) return void 0;
	const host = ctx;
	return (typeof host.get === "function" ? host.get("workspaceRegistry") : void 0) ?? host.workspaceRegistry;
}
async function attachBranchToWorkspace(ctx, branchSessionId, cwd, logger) {
	const registry = registryOf(ctx);
	if (!registry) {
		logger.warn("supermemory: workspaceRegistry unavailable; branch stays ungrouped");
		return;
	}
	let path;
	try {
		path = realpathSync(cwd);
	} catch {
		path = cwd;
	}
	let workspace = await registry.resolveByPath(path);
	if (!workspace) {
		workspace = await registry.create(path);
		logger.info(`supermemory: created workspace for ${path}`);
	}
	await workspace.attachSession(branchSessionId);
}
/** Collect every branch session id provably belonging to `workspaceKey`. */
async function collectWorkspaceOwnedBranchIds(registry, workspaceKey, cwd, store) {
	const owned = /* @__PURE__ */ new Set();
	if (cwd && typeof registry.resolveByPath === "function") {
		let resolvedPath = cwd;
		try {
			resolvedPath = realpathSync(cwd);
		} catch {}
		try {
			const sessionIds = (await registry.resolveByPath(resolvedPath))?.sessionIds;
			if (sessionIds) {
				for (const id of sessionIds) if (typeof id === "string" && isPluginBranchId(id)) owned.add(id);
			}
		} catch {}
	}
	if (!store) return owned;
	if (store.topicsets) for (const [, topicSet] of store.topicsets.entries()) {
		if (topicSet.workspaceKey !== workspaceKey) continue;
		for (const member of topicSet.members) if (isPluginBranchId(member.sessionId)) owned.add(member.sessionId);
	}
	if (store.sessionTitles) {
		for (const [sid, row] of store.sessionTitles.entries()) if (row.workspaceKey === workspaceKey && isPluginBranchId(sid)) owned.add(sid);
	}
	if (store.dispatches) for (const [, row] of store.dispatches.entries()) {
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId || !isPluginBranchId(branchId)) continue;
		let owner;
		if (row.topicSetId) owner = store.topicsets?.get?.(row.topicSetId)?.workspaceKey;
		if (!owner && row.hubSessionId) owner = store.hubs?.get?.(row.hubSessionId)?.workspaceKey;
		if (!owner) owner = store.sessionTitles?.get?.(branchId)?.workspaceKey;
		if (owner === workspaceKey) owned.add(branchId);
	}
	return owned;
}
/**
* Collect every real workspace key present in the durable store (`topicsets`,
* `sessionTitles`, `hubs`). Used by startup migration so launching DSH from an
* install directory or shortcut (where `process.cwd()` is not a project
* workspace) still discovers real workspaces accurately.
*/
function collectKnownBranchWorkspaceKeys(store) {
	if (!store) return [];
	const keys = /* @__PURE__ */ new Set();
	const add = (value) => {
		const key = String(value ?? "").trim();
		if (key && key !== "unknown") keys.add(key);
	};
	if (store.topicsets) for (const [, topicSet] of store.topicsets.entries()) add(topicSet.workspaceKey);
	if (store.sessionTitles) for (const [, row] of store.sessionTitles.entries()) add(row.workspaceKey);
	if (store.hubs) for (const [, row] of store.hubs.entries()) add(row.workspaceKey);
	return [...keys];
}
/**
* One-time, workspace-scoped recovery of plugin branch sessions (`branch-*` /
* `fork-*`) that were auto-archived by an earlier build.
*
* - Scoped strictly to `workspaceKey` (never touches other workspaces' archived
*   branches or any user-archived `session-*` sessions).
* - Only persists the completion marker in `store.meta` when `ownedIds.size > 0`
*   (so an unrelated `process.cwd()` install directory never gets stamped).
* - Subsequent startups skip already-migrated workspaces so later manual
*   archives by the user are permanently preserved.
*/
async function unarchiveLegacyBranches(ctx, options = {}) {
	const registry = registryOf(ctx);
	if (!registry || typeof registry.unarchiveSession !== "function") return {
		unarchived: [],
		failed: 0,
		skipped: true
	};
	const targetWorkspaceKey = (options.workspaceKey ?? "").trim() || (options.cwd ? workspaceKeyOf(options.cwd) : "");
	if (!targetWorkspaceKey || targetWorkspaceKey === "unknown") return {
		unarchived: [],
		failed: 0,
		skipped: true
	};
	const meta = options.store?.meta;
	const existingMarker = meta?.get?.(LEGACY_BRANCH_UNARCHIVE_MARKER);
	const completedWorkspaces = existingMarker?.legacyBranchUnarchiveVersion === 1 ? existingMarker.legacyBranchUnarchiveWorkspaces ?? [] : [];
	if (completedWorkspaces.includes(targetWorkspaceKey)) return {
		unarchived: [],
		failed: 0,
		skipped: true
	};
	const archived = Array.isArray(registry.archivedSessionIds) ? [...registry.archivedSessionIds] : [];
	const ownedIds = await collectWorkspaceOwnedBranchIds(registry, targetWorkspaceKey, options.cwd, options.store);
	if (ownedIds.size === 0) return {
		unarchived: [],
		failed: 0,
		skipped: true
	};
	const targets = archived.filter((id) => isPluginBranchId(id) && ownedIds.has(id));
	const unarchived = [];
	let failed = 0;
	for (const id of targets) try {
		await registry.unarchiveSession(id);
		unarchived.push(id);
	} catch {
		failed += 1;
	}
	if (failed === 0 && meta && typeof meta.put === "function") {
		const nextWorkspaces = completedWorkspaces.includes(targetWorkspaceKey) ? completedWorkspaces : [...completedWorkspaces, targetWorkspaceKey];
		await meta.put(LEGACY_BRANCH_UNARCHIVE_MARKER, {
			...existingMarker ?? {},
			legacyBranchUnarchiveVersion: 1,
			legacyBranchUnarchiveAt: Date.now(),
			legacyBranchUnarchiveWorkspaces: nextWorkspaces
		});
	}
	if (unarchived.length > 0) options.logger?.info?.(`supermemory: restored ${unarchived.length} previously archived legacy branch session(s) in workspace ${targetWorkspaceKey}`);
	return {
		unarchived,
		failed,
		skipped: false
	};
}
/**
* Production startup wiring: discover every real workspace recorded in `store`
* (`topicsets` / `sessionTitles` / `hubs`) and run the one-time legacy-branch
* unarchive migration per workspace (never relying on `process.cwd()`).
*/
async function unarchiveAllKnownLegacyBranches(ctx, store, logger) {
	const workspaceKeys = collectKnownBranchWorkspaceKeys(store);
	const unarchived = [];
	const workspaces = [];
	let failed = 0;
	for (const workspaceKey of workspaceKeys) {
		const outcome = await unarchiveLegacyBranches(ctx, {
			store,
			workspaceKey,
			logger
		});
		if (!outcome.skipped) workspaces.push(workspaceKey);
		unarchived.push(...outcome.unarchived);
		failed += outcome.failed;
	}
	return {
		unarchived,
		failed,
		workspaces
	};
}
// src/capabilities.ts
/** Anything that is not one of the profiles falls back to the default. */
const DEFAULT_CAPABILITY = "read-write";
/** Tools a minimal branch keeps (plus every `memory_*` tool). */
const MINIMAL_ALLOWED = Object.freeze([
	"read",
	"send_message",
	"wait_agent"
]);
/**
* The static vocabulary. `minimal` denies everything the other profiles deny
* (an exhaustive deny list is impossible without the live registry, so the
* restriction step below additionally removes every visible tool that is not
* on {@link MINIMAL_ALLOWED} or `memory_*`).
*/
const CAPABILITY_PROFILES = Object.freeze({
	minimal: Object.freeze({
		profile: "minimal",
		deny: Object.freeze([
			"write",
			"edit",
			"apply_patch",
			"bash",
			"terminal_open",
			"terminal_read",
			"terminal_close",
			"terminal_signal",
			"job_kill",
			"job_output",
			"job_list",
			"memory_dispatch",
			"web_search",
			"web_fetch",
			"subagent",
			"subagent_fork",
			"workflow",
			"present",
			"todo_write",
			"glob",
			"grep",
			"read_image",
			"office_render",
			"office_convert",
			"office_recalculate",
			"inspect",
			"session_search",
			"session_trace"
		]),
		label: "最小（只读文件 + 记忆/汇总）",
		description: "只能 read 文件与调用 memory_* / send_message / wait_agent，不能写文件、不能执行命令、不能继续派发"
	}),
	read: Object.freeze({
		profile: "read",
		deny: Object.freeze([
			"write",
			"edit",
			"apply_patch",
			"bash",
			"terminal_open",
			"terminal_read",
			"terminal_close",
			"terminal_signal",
			"job_kill",
			"job_output",
			"job_list",
			"memory_dispatch"
		]),
		label: "只读审阅",
		description: "可读文件、检索记忆、汇报结果；不能写文件、不能执行 shell/终端命令、不能继续派发"
	}),
	"read-write": Object.freeze({
		profile: "read-write",
		deny: Object.freeze([
			"bash",
			"apply_patch",
			"terminal_open",
			"terminal_read",
			"terminal_close",
			"terminal_signal"
		]),
		label: "读写代码（无命令）",
		description: "可读改文件（write/edit），不能执行 shell/终端命令；需要跑命令时请让中枢用 full 派发"
	}),
	full: Object.freeze({
		profile: "full",
		deny: Object.freeze([]),
		label: "完全能力",
		description: "与中枢一致：可读改文件、执行命令（含 shell/终端）"
	})
});
/**
* Resolve an untrusted profile name (`memory_dispatch.capabilities`).
* Unknown/omitted values resolve to the default (`read-write`).
*/
function resolveCapabilities(name) {
	const raw = typeof name === "string" ? name.trim().toLowerCase() : "";
	const profile = raw in CAPABILITY_PROFILES ? raw : DEFAULT_CAPABILITY;
	return CAPABILITY_PROFILES[profile];
}
/**
* Recover the names a failed `tools.restrict()` refused.
*
* The registry's message names every unknown/scope-local tool in the first
* segment (`… names unknown global tool "a", "b"; known global tools: …`).
* Parsing it is preferable to dropping the whole profile: one scope-local name
* (a preset that registers `bash` itself) would otherwise lift every
* restriction on the branch.
*/
function refusedNames(message) {
	return [...(message.split("; known global tools:")[0] ?? "").matchAll(/"([^"]+)"/g)].map((match) => match[1]).filter(Boolean);
}
/** A tool the minimal profile keeps: `memory_*` plus the explicit allow list. */
function minimalAllowed(name) {
	return name.startsWith("memory_") || MINIMAL_ALLOWED.includes(name);
}
/**
* Restrict one branch agent scope to a profile.
*
* DSH's `tools.restrict()` rejects unknown names outright (it validates against
* the scope's restrictable set), so the static deny list is intersected with the
* names the live registry reports through `definitions(agent)`. Without that
* projection the raw list is attempted and a rejection is reported, never
* thrown: capability degradation must not lose a dispatch that is already
* recorded.
*
* @param tools - `agentCtx.tools` of the branch's creation/resume scope.
* @param agent - the branch Agent (definitions' viewing scope).
* @param resolved - profile from {@link resolveCapabilities}.
* @param logger - warning sink; `applied`/`unsupported` log nothing.
*/
function applyCapabilities(tools, agent, resolved, logger) {
	if (resolved.deny.length === 0 && resolved.profile === "full") return {
		status: "applied",
		profile: resolved.profile,
		denied: []
	};
	const service = tools;
	if (!service || typeof service.restrict !== "function") return {
		status: "unsupported",
		profile: resolved.profile,
		denied: []
	};
	let known;
	try {
		const rows = typeof service.getAll === "function" ? service.getAll(agent) : typeof service.definitions === "function" ? service.definitions(agent) : void 0;
		if (Array.isArray(rows)) known = new Set(rows.map((row) => String(row?.name ?? "")).filter(Boolean));
	} catch {}
	let deny;
	if (resolved.profile === "minimal") deny = known ? [...known].filter((name) => !minimalAllowed(name)) : [...resolved.deny];
	else deny = known ? resolved.deny.filter((name) => known.has(name)) : [...resolved.deny];
	if (deny.length === 0) return {
		status: "applied",
		profile: resolved.profile,
		denied: []
	};
	try {
		service.restrict({ deny });
		return {
			status: "applied",
			profile: resolved.profile,
			denied: deny
		};
	} catch (error) {
		const refused = new Set(refusedNames(String(error)));
		const retry = deny.filter((name) => !refused.has(name));
		if (refused.size > 0 && retry.length > 0 && retry.length < deny.length) try {
			service.restrict({ deny: retry });
			return {
				status: "applied",
				profile: resolved.profile,
				denied: retry
			};
		} catch {}
		const message = String(error).slice(0, 200);
		logger?.warn(`supermemory: 分支能力限制（${resolved.profile}）未生效：${message}`);
		return {
			status: "failed",
			profile: resolved.profile,
			denied: [],
			message
		};
	}
}
// src/script-delegation.ts
/**
* The branch's first message, built as a pure function (R18, 需求④).
*
* Capability setup must not live only in the hub model's head: it is written
* into the delegation script itself, so the branch reads its boundary from the
* first line of its own input ("本轮能力边界：…；越界请汇报而不是硬做"). The
* host additionally restricts the branch's tools (src/capabilities.ts), but a
* host without that seam still gets the explicit contract.
*
* R30 需求⑥: the script also names the hub session that dispatched this task
* (`hubSessionId`). The dispatch record carries the same id, and the relay
* channel (observe.ts `deliver`) targets THAT record — so the branch knows
* which conversation its result returns to without maintaining its own map.
* Omitted for a dry run, which then stays id-free.
*
* Pure on purpose: scripts/mechanism-smoke.mjs asserts the exact text without a
* DSH host.
* @module supermemory/script-delegation
*/
/**
* Build the branch's opening message: header + topic set + task + the explicit
* capability boundary + the working-branch contract (R20: proceed under the
* best interpretation; ask the HUB through `memory_raise_question`, never the
* user directly).
*/
function buildDispatchScript(input) {
	const capability = resolveCapabilities(input.capabilities);
	return [
		"[supermemory-dispatch" + (input.dispatchId ? ` ${input.dispatchId}` : "") + "]",
		`话题集：${input.topicTitle}`,
		...input.branchSessionId ? [`分支会话：${input.branchSessionId}`] : [],
		...input.hubSessionId ? [`中枢会话：${input.hubSessionId}（派发记录与 relay 回送目标都是这个 id；完成后结果会自动送回该会话）`] : [],
		`任务：${input.task}`,
		"",
		`本轮能力边界：${capability.label}（${capability.description}）；越界请汇报而不是硬做——做不到就说清楚缺什么，不要假装完成。`,
		"",
		"你是该话题集的一个工作分支：完成实质工作并汇报结果。",
		"遇到分歧按「最合理解释」直接执行，不要停下来等用户确认；把做出的假设写进最终汇报。",
		"",
		"提问约定（必须遵守）：",
		"- 需要用户裁决时，调用 memory_raise_question 把问题结构化上交中枢（title/question 必填，可选 options/severity/blocking/progress/defaultPlan），由中枢汇总所有分支的问题后统一向用户提问。",
		"- 不要在本分支对话里直接向用户提问，也不要因为提问而卡住不干活：非阻塞问题（blocking=false）上交后继续按最合理解释推进并完成实质工作。",
		"- 只有真正阻断、非用户裁决无法继续时才 blocking=true，并同时写清已完成的进度（progress）与默认备选方案（defaultPlan）。"
	].join("\n");
}
// src/round-end.ts
/**
* R24: 派发 / 续跑回执的「收口」契约。
*
* 宿主对空闲会话收到 followup 会**新开一个 turn**，只有会话正忙时才排队
* （见 dsh-agent 的 inbox：nextTurn 在 turn 结束后才被 claim）。因此中枢在
* 本轮里等分支，等于把 relay 锁在队列里——分支不是中枢 subagent 树的成员，
* wait_agent 永远等不到它们。回执带 nextAction，让模型在拿到回执的同一步
* 结束本轮，由 relay 开启下一轮。
*
* 文案是唯一来源：dispatch.ts 的回执、tools.ts 的输出 schema 渲染、冒烟断言
* 都引用这里，防止三处文案漂移。
* @module supermemory/round-end
*/
/** memory_dispatch 成功回执的收口提示（单条 / 并行组通用）。 */
const DISPATCH_NEXT_ACTION = "已派发，结束本轮，等待 relay：请立即结束本轮回复，不要调用 wait_agent、不要轮询分支状态；分支完成后 relay 会自动开启新一轮对话，届时再汇总转述给用户。";
/** memory_resume 续跑回执的收口提示（只查清单时不需要）。 */
const RESUME_NEXT_ACTION = "已续跑，结束本轮，等待 relay：请立即结束本轮回复，不要调用 wait_agent、不要轮询分支状态；分支完成后 relay 会自动开启新一轮对话，届时再汇总转述给用户。";
// src/observe.ts
/** Per-branch settle chain: concurrent settles (live turn/end + startup
* reconcile) must not both episode + relay the same dispatch, and a trigger that
* arrives while one is running must still get its own pass afterwards (dropping
* it would leave a later turn's dispatch unsettled until the next event). */
const settlingBranches = /* @__PURE__ */ new Map();
let sharedFactory$1;
/** Process-wide cached `createUserMessage` (loaded through the host anchor). */
async function messageFactory$3() {
	if (!sharedFactory$1) sharedFactory$1 = (await loadHostModule("@deepseek-ai/dsh-llm")).createUserMessage;
	return sharedFactory$1;
}
/** Read one session's durable log range through the persistence seam. */
async function coldRead$1(ctx, sessionId, afterSeq, untilSeq) {
	const handle = await ctx.sessionPersistence.open(sessionId, "read");
	try {
		const { events } = await handle.read(afterSeq + 1);
		const out = [];
		for (const event of events) {
			if (untilSeq !== void 0 && event.seq > untilSeq) break;
			out.push({
				type: event.type,
				seq: event.seq,
				time: event.time,
				data: event.data
			});
		}
		return out;
	} finally {
		await handle.close();
	}
}
/** True when a committed user message is this plugin's dispatch input. */
function isDispatchInput(message) {
	if (message.source?.kind !== "user") return false;
	const form = message.source?.form;
	return form !== "recall" && form !== "notice" && form !== "relay";
}
/**
* Locate the dispatch's own input message and the first turn/end after it.
*
* Ownership is the CLAIMED user/message only. followup() durably appends an
* agent/inbox/spliced the moment it is called — even while the branch is
* mid-turn — so treating a splice as the input attributed the PREVIOUS turn's
* answer to this dispatch (and then lost the real answer). The host appends the
* claimed message as user/message at the start of the owning step
* (agent-loop agent.ts step()).
*/
function locateOwnership(events, startSeq) {
	let messageSeq;
	for (const event of events) {
		if (event.seq < startSeq) continue;
		if (event.type !== "user/message") continue;
		if (isDispatchInput(event.data)) {
			messageSeq = event.seq;
			break;
		}
	}
	if (messageSeq === void 0) return void 0;
	for (const event of events) {
		if (event.seq <= messageSeq) continue;
		if (event.type === "turn/end") return {
			messageSeq,
			turnEndSeq: event.seq,
			reason: event.data?.reason
		};
	}
}
/** `summary` is the memory-facing short form; the full answer lives in `result`. */
const EPISODE_SUMMARY_MAX = 400;
/** Rule-based episode from the branch's owned turn (no LLM in the loop). */
function buildEpisode(events, dispatchId, topicSetId, branchSessionId) {
	const timeStart = events[0]?.time ?? Date.now();
	const timeEnd = events[events.length - 1]?.time ?? timeStart;
	const assistantTexts = [];
	const decisions = [];
	const files = [];
	const toolNames = [];
	for (const event of events) if (event.type === "assistant/message") {
		const text = (event.data.message?.content ?? []).map((b) => b.type === "text" ? String(b.text ?? "") : "").filter(Boolean).join("\n").trim();
		if (text) assistantTexts.push(text);
	} else if (event.type === "tool/call") {
		const data = event.data;
		if (data.name) toolNames.push(data.name);
		const args = data.arguments;
		if (args?.file_path) files.push(args.file_path);
		if (args?.path) files.push(args.path);
	}
	const finalText = assistantTexts[assistantTexts.length - 1] ?? "";
	const summary = finalText.length > EPISODE_SUMMARY_MAX ? `${finalText.slice(0, EPISODE_SUMMARY_MAX)}…` : finalText;
	for (const name of new Set(toolNames)) decisions.push(`调用了 ${name}`);
	return {
		topicSetId,
		branchSessionId,
		timeStart,
		timeEnd,
		summary,
		result: finalText,
		decisions,
		files: [...new Set(files)].slice(0, 20),
		nextSteps: [],
		reqIds: [],
		sourceSessionId: branchSessionId,
		sourceSeqStart: events[0]?.seq ?? 0,
		sourceSeqEnd: events[events.length - 1]?.seq ?? 0
	};
}
/** The hub-facing relay text for one dispatch outcome. */
function relayText(dispatch, episode, failure, questions = []) {
	const head = `[supermemory-relay ${dispatch.branchSessionId}]`;
	const questionBlock = renderQuestionsBlock(questions);
	const tail = questionBlock ? `\n\n${questionBlock}` : "";
	if (failure) {
		const partialText = episodeResult(episode);
		const partial = partialText ? `\n已完成部分：${clipRelayResult(partialText, dispatch.branchSessionId)}` : "";
		const resumeHint = "\n如需继续该任务：memory_resume（无参查看清单，带 dispatchId 续跑）或 /memory resume。";
		const resultLine = failure.includes("\n") ? `\n结果：分支未成功完成。\n${failure}` : `\n结果：分支未成功完成（${failure}）。`;
		return `${head}\n任务：${dispatch.task}${resultLine}${partial}\n以上为失败事实，未伪装成答案。${resumeHint}${tail}`;
	}
	const body = clipRelayResult(episodeResult(episode), dispatch.branchSessionId) || "（分支已完成，但未生成摘要）";
	return `${head}\n任务：${dispatch.task}\n分支结果：\n${body}${tail}`;
}
/** R61: parse the dispatch row's requested route (fallback when the log has none). */
function recordRoute(record) {
	const raw = String(record.model ?? "");
	const slash = raw.indexOf("/");
	if (slash <= 0 || slash === raw.length - 1) return void 0;
	return {
		provider: raw.slice(0, slash),
		model: raw.slice(slash + 1),
		...record.reasoningEffort ? { reasoningEffort: record.reasoningEffort } : {}
	};
}
/**
* R61: turn one classified branch failure into the hub-facing facts.
*
* - deterministic model/quota/auth/context failures: persist ONE blocking
*   question (idempotent per dispatch+title) with source branch, task,
*   progress, defaultPlan and actionable options;
* - every failure: build the honest error block (provider/model, code, stage,
*   retryability, actions taken) for the relay;
* - only callers that have NO normal relay (group members, pre-start failures)
*   pass deliver=true; a single dispatch embeds the block in its own failure
*   relay instead of sending two cards.
*/
async function reportBranchFailure(deps, dispatchId, record, info, options = {}) {
	const { store, logger } = deps;
	let questionId;
	if (info.deterministic) try {
		const raised = await raiseQuestionForDispatch(store, dispatchId, branchErrorQuestion({
			info,
			dispatchId,
			...record.branchSessionId ? { branchSessionId: record.branchSessionId } : {},
			task: record.task,
			...options.partialText ? { partial: options.partialText } : {},
			canContinue: Boolean(record.branchSessionId)
		}));
		if (raised.status === "recorded" && raised.questionId) questionId = raised.questionId;
		else if (raised.status === "error") logger.warn("supermemory: failure question not recorded: " + raised.message.slice(0, 160));
	} catch (error) {
		logger.warn("supermemory: failure question raised threw: " + String(error).slice(0, 160));
	}
	const detail = describeBranchError(info);
	const questionBlock = renderQuestionsBlock(openQuestionsOfDispatch(store, dispatchId));
	const partialText = String(options.partialText ?? "").trim();
	const lines = [
		"[supermemory-relay " + (record.branchSessionId || dispatchId) + "]",
		"任务：" + record.task,
		"结果：分支未成功完成（" + failureSummary(info) + "）。",
		detail
	];
	if (partialText) lines.push("已完成部分：" + clipRelayResult(partialText, record.branchSessionId || dispatchId));
	lines.push("以上为失败事实，未伪装成答案。");
	if (questionBlock) lines.push("", questionBlock);
	const text = lines.join("\n");
	if (options.deliver) try {
		await deliverRelay(deps, {
			deliveryId: "dlv-err-" + dispatchId,
			dispatchId,
			hubSessionId: record.hubSessionId,
			text,
			...record.branchSessionId ? {
				fromSessionId: record.branchSessionId,
				fromKind: "branch"
			} : { fromKind: "system" },
			...record.title ? { fromTitle: record.title } : {}
		});
	} catch (error) {
		logger.warn("supermemory: failure error delivery failed for " + dispatchId + ": " + String(error).slice(0, 160));
	}
	return {
		...questionId ? { questionId } : {},
		detail,
		text
	};
}
/** Attach observation + delivery; returns the effect disposer. */
function attachObserve(ctx, deps) {
	if (!deps.config.enabled) return () => {};
	const { store, logger } = deps;
	const off = ctx.on("session/event", (session, event) => {
		if (event.type !== "turn/end") return;
		settleOpenDispatches(deps, String(session.id), event.seq).catch((error) => logger.warn("supermemory: settle failed: " + String(error).slice(0, 160)));
	});
	const offConfirm = ctx.on("session/event", (session, event) => {
		if (event.type !== "user/message") return;
		const message = event.data;
		const deliveryId = message.source?.deliveryId;
		if (!deliveryId || message.source?.kind !== "supermemory") return;
		const item = store.outbox.get(deliveryId);
		if (item && item.status !== "confirmed") store.outbox.update(deliveryId, (r) => ({
			...r,
			status: "confirmed",
			relayedAt: Date.now()
		})).then(() => logger.info(`supermemory: delivery ${deliveryId} confirmed in ${String(session.id).slice(0, 13)}`)).catch(() => {});
	});
	const lastBeat = /* @__PURE__ */ new Map();
	const openOf = (branchSessionId) => {
		const rows = [];
		for (const [dispatchId, record] of store.dispatches.entries()) {
			if (record.branchSessionId !== branchSessionId) continue;
			if (record.status === "delivered" || record.status === "failed" || record.status === "interrupted") continue;
			rows.push([dispatchId, record]);
		}
		return rows;
	};
	const offBeat = ctx.on("session/event", (session, _event) => {
		const branchSessionId = String(session.id);
		const now = Date.now();
		if (now - (lastBeat.get(branchSessionId) ?? 0) < 3e4) return;
		const open = openOf(branchSessionId);
		if (open.length === 0) return;
		lastBeat.set(branchSessionId, now);
		for (const [dispatchId] of open) store.dispatches.update(dispatchId, (r) => ({
			...r,
			lastActivityAt: now
		})).catch(() => {});
	});
	return () => {
		off();
		offConfirm();
		offBeat();
	};
}
/**
* Settle every open dispatch of one branch against its durable log. Called by
* the live `turn/end` listener (with that event's seq) and by startup
* reconciliation (with no bound) so a dispatch whose turn ended while the
* plugin was down still settles exactly once.
*/
async function settleOpenDispatches(deps, branchSessionId, turnEndSeq) {
	const inFlight = settlingBranches.get(branchSessionId);
	if (inFlight) await inFlight.catch(() => {});
	const run = settleBranch(deps, branchSessionId, turnEndSeq);
	settlingBranches.set(branchSessionId, run);
	try {
		await run;
	} finally {
		if (settlingBranches.get(branchSessionId) === run) settlingBranches.delete(branchSessionId);
	}
}
/** The settle body; runs under the per-branch lock above. */
async function settleBranch(deps, branchSessionId, turnEndSeq) {
	const { ctx, store, logger } = deps;
	const open = [];
	for (const [dispatchId, record] of store.dispatches.entries()) {
		if (record.branchSessionId !== branchSessionId) continue;
		if (record.status === "delivered" || record.status === "failed" || record.status === "interrupted") continue;
		if (turnEndSeq !== void 0 && record.startSeq >= turnEndSeq) continue;
		open.push([dispatchId, record]);
	}
	if (open.length === 0) return;
	const events = await coldRead$1(ctx, branchSessionId, -1, turnEndSeq);
	const touchedGroups = /* @__PURE__ */ new Set();
	for (const [dispatchId, record] of open) try {
		const ownership = locateOwnership(events, record.startSeq);
		if (!ownership) {
			logger.info(`supermemory: dispatch ${dispatchId} has no owned input yet; waiting`);
			continue;
		}
		if (record.groupId) touchedGroups.add(record.groupId);
		if (turnEndSeq !== void 0 && ownership.turnEndSeq > turnEndSeq) continue;
		const owned = events.filter((e) => e.seq > ownership.messageSeq && e.seq <= ownership.turnEndSeq);
		const reason = ownership.reason?.kind ?? "error";
		if (reason === "completed" || reason === "max-tokens" && deps.config.maxTokensPolicy === "deliver-partial") {
			const episode = buildEpisode(owned, dispatchId, record.topicSetId ?? "", branchSessionId);
			const episodeId = newId("epi");
			await store.episodes.put(episodeId, episode);
			if (!record.groupId) await deliver(deps, {
				dispatchId,
				record,
				text: relayText(record, episode, void 0, openQuestionsOfDispatch(store, dispatchId))
			});
			await store.dispatches.update(dispatchId, (r) => ({
				...r,
				status: "delivered",
				turnEndReason: reason,
				updatedAt: Date.now()
			}));
			await updateMember(store, record.topicSetId ?? "", branchSessionId, { status: "idle" });
			logger.info(`supermemory: dispatch ${dispatchId} completed → episode ${episodeId}${record.groupId ? " (group member)" : ""}`);
		} else {
			const partial = owned.length > 0 ? buildEpisode(owned, dispatchId, record.topicSetId ?? "", branchSessionId) : void 0;
			let failure = reason === "max-tokens" ? "输出达到上限被截断" : `分支终态 ${reason}`;
			let errorFields;
			if (reason !== "max-tokens") {
				const extracted = extractBranchError(ownership.reason);
				const route = routeFromEvents(owned) ?? recordRoute(record);
				const info = classifyBranchError({
					stage: "branch-turn",
					extracted,
					...route ? { route } : {}
				});
				failure = (await reportBranchFailure(deps, dispatchId, record, info, {
					...partial ? { partialText: episodeResult(partial) } : {},
					deliver: Boolean(record.groupId)
				})).detail;
				errorFields = branchErrorPatch(info);
			}
			if (!record.groupId) await deliver(deps, {
				dispatchId,
				record,
				text: relayText(record, partial, failure, openQuestionsOfDispatch(store, dispatchId))
			});
			await store.dispatches.update(dispatchId, (r) => ({
				...r,
				status: "failed",
				turnEndReason: reason,
				...errorFields ?? {},
				updatedAt: Date.now()
			}));
			await updateMember(store, record.topicSetId ?? "", branchSessionId, { status: "idle" });
			logger.info(`supermemory: dispatch ${dispatchId} failed (${reason})`);
		}
	} catch (error) {
		logger.warn(`supermemory: observe ${dispatchId} failed: ${String(error).slice(0, 200)}`);
	}
	for (const groupId of touchedGroups) try {
		if (!groupComplete(store, groupId) || groupRelayExists(store, groupId)) continue;
		const text = groupRelayText(store, groupId, groupEpisodeSummaries(store, groupId));
		const members = groupMembers(store, groupId);
		const hubSessionId = members[0]?.[1].hubSessionId;
		if (!hubSessionId) continue;
		await deliver(deps, {
			dispatchId: groupId,
			record: { hubSessionId },
			text,
			groupId
		});
		logger.info(`supermemory: group ${groupId} relayed (${members.length} members)`);
	} catch (error) {
		logger.warn(`supermemory: group relay ${groupId} failed: ${String(error).slice(0, 200)}`);
	}
}
/**
* Resolve every card field for one relay from durable rows.
*
* R33 需求⑦:
*   - a GROUP's source session is its first member BRANCH (`branchSessionId`),
*     not the group id; the group id is its own card row;
*   - task / topic set / capability are carried in both directions (they used to
*     be dropped for relays, so the branch→hub card rows were always empty);
*   - a pre-R33 outbox row (no persisted fields) is reconstructed from the
*     dispatch row / group member, and a missing title is looked up live.
*
* Pure except for the optional `sessionTitleOf` host read; never throws (a
* missing table answers ''), so a host-free fixture can still deliver.
*/
function relayCardFields(ctx, store, input) {
	let dispatch;
	let groupFirst;
	try {
		dispatch = input.dispatchId ? store.dispatches.get(input.dispatchId) : void 0;
		groupFirst = input.groupId ? groupMembers(store, input.groupId)[0]?.[1] : void 0;
	} catch {}
	const record = dispatch ?? groupFirst;
	const fromKind = input.fromKind ?? (input.groupId ? "group" : "branch");
	const fromSessionId = String(input.fromSessionId ?? record?.branchSessionId ?? "").trim();
	let topicSetTitle = String(input.topicSetTitle ?? "").trim();
	if (!topicSetTitle && record?.topicSetId) try {
		topicSetTitle = String(store.topicsets?.get?.(record.topicSetId)?.title ?? "").trim();
	} catch {}
	let fromTitle = String(input.fromTitle ?? "").trim();
	if (!fromTitle && fromSessionId) try {
		fromTitle = String(sessionTitleOf(ctx, store, fromSessionId) ?? "").trim();
	} catch {}
	if (!fromTitle && input.groupId) fromTitle = topicSetTitle ? `并行组 · ${topicSetTitle}` : "并行组";
	return {
		fromSessionId,
		fromTitle,
		fromKind,
		task: String(input.task ?? record?.task ?? ""),
		topicSetTitle,
		capability: String(input.capability ?? record?.capability ?? "")
	};
}
/** Enqueue + send one relay delivery to the hub (at-least-once, idempotent). */
async function deliver(deps, input) {
	const { ctx, store, logger } = deps;
	const deliveryId = input.deliveryId ?? (input.groupId ? "dlv-grp-" + input.groupId : "dlv-" + input.dispatchId);
	const existing = store.outbox.get(deliveryId);
	if (existing && (existing.status === "relayed" || existing.status === "confirmed")) {
		logger.info(`supermemory: delivery ${deliveryId} already ${existing.status}; not re-sending`);
		return;
	}
	const card = relayCardFields(ctx, store, {
		dispatchId: input.dispatchId,
		groupId: input.groupId,
		...input.fromSessionId === void 0 ? {} : { fromSessionId: input.fromSessionId },
		...input.fromTitle === void 0 ? {} : { fromTitle: input.fromTitle },
		...input.fromKind === void 0 ? {} : { fromKind: input.fromKind }
	});
	await store.outbox.put(deliveryId, {
		dispatchId: input.groupId ? void 0 : input.dispatchId || void 0,
		groupId: input.groupId,
		kind: input.groupId ? "group" : "single",
		payload: input.text,
		status: "pending",
		enqueuedAt: Date.now(),
		...card.fromSessionId ? { fromSessionId: card.fromSessionId } : {},
		...card.fromTitle ? { fromTitle: card.fromTitle } : {},
		...card.fromKind ? { fromKind: card.fromKind } : {},
		task: card.task,
		topicSetTitle: card.topicSetTitle,
		capability: card.capability,
		...input.ledgerOnly ? { suppressedOf: input.ledgerOnly } : {}
	});
	if (input.ledgerOnly) {
		await store.outbox.update(deliveryId, (r) => ({
			...r,
			status: "relayed",
			relayedAt: Date.now()
		})).catch(() => {});
		logger.info(`supermemory: delivery ${deliveryId} suppressed (twin ${input.ledgerOnly} already relayed)`);
		return;
	}
	const hub = ctx.agents.get(input.record.hubSessionId);
	if (!hub) {
		logger.info(`supermemory: hub ${input.record.hubSessionId.slice(0, 13)} not live; delivery ${deliveryId} stays pending`);
		return;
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
		logger.warn(`supermemory: delivery ${deliveryId} deferred — ${String(hubModel.message)}`);
		return;
	}
	try {
		const factory = deps.createMessage ?? await messageFactory$3();
		hub.followup(factory({
			content: [{
				type: "text",
				text: input.text
			}],
			source: relaySource({
				deliveryId,
				...card.fromSessionId ? { fromSessionId: card.fromSessionId } : {},
				...card.fromTitle ? { fromTitle: card.fromTitle } : {},
				fromKind: card.fromKind,
				...input.groupId ? { groupId: input.groupId } : { dispatchId: input.dispatchId },
				...card.task ? { task: card.task } : {},
				...card.topicSetTitle ? { topicSetTitle: card.topicSetTitle } : {},
				...card.capability ? { capability: card.capability } : {},
				status: "returned"
			})
		}));
		await store.outbox.update(deliveryId, (r) => ({
			...r,
			status: "relayed",
			relayedAt: Date.now()
		}));
		logger.info(`supermemory: relayed ${deliveryId} to hub`);
	} catch (error) {
		logger.warn(`supermemory: relay ${deliveryId} failed: ${String(error).slice(0, 160)}`);
	}
}
/**
* Delivery seam for non-settle relays (the startup interrupted notice, resume.ts):
* same at-least-once outbox contract with a caller-supplied stable deliveryId.
*/
async function deliverRelay(deps, input) {
	await deliver(deps, {
		dispatchId: input.dispatchId ?? "",
		record: { hubSessionId: input.hubSessionId },
		text: input.text,
		deliveryId: input.deliveryId,
		...input.fromSessionId === void 0 ? {} : { fromSessionId: input.fromSessionId },
		...input.fromTitle === void 0 ? {} : { fromTitle: input.fromTitle },
		...input.fromKind === void 0 ? {} : { fromKind: input.fromKind }
	});
}
/**
* Self-healing delivery pass (the at-least-once contract).
*
* Two windows used to strand results permanently:
*   - a group whose members ALL became terminal right before a crash/reload
*     never got its single relay (the live path only scans groups touched by
*     the current settle, and startup reconcile returned early when no
*     dispatch was open);
*   - an outbox row whose hub was not live stayed pending forever, because the
*     only retry attempt was one startup pass.
* Called from startup reconciliation and from the periodic sweep in apply().
*/
async function flushObserve(deps) {
	const { ctx, store, logger } = deps;
	const groupIds = /* @__PURE__ */ new Set();
	for (const [, record] of store.dispatches.entries()) if (record.groupId) groupIds.add(record.groupId);
	for (const groupId of groupIds) try {
		if (!groupComplete(store, groupId) || groupRelayExists(store, groupId)) continue;
		const hubSessionId = groupMembers(store, groupId)[0]?.[1].hubSessionId;
		if (!hubSessionId) continue;
		await deliver(deps, {
			dispatchId: groupId,
			record: { hubSessionId },
			text: groupRelayText(store, groupId, groupEpisodeSummaries(store, groupId)),
			groupId
		});
		logger.info("supermemory: group " + groupId + " relayed by flush");
	} catch (error) {
		logger.warn("supermemory: group flush " + groupId + " failed: " + String(error).slice(0, 160));
	}
	for (const [deliveryId, item] of [...store.outbox.entries()]) {
		if (item.status !== "pending") continue;
		if (item.suppressedOf) continue;
		const hubSessionId = item.dispatchId ? store.dispatches.get(item.dispatchId)?.hubSessionId : item.groupId ? groupMembers(store, item.groupId)[0]?.[1].hubSessionId : void 0;
		if (!hubSessionId) continue;
		const hub = ctx.agents.get(hubSessionId);
		if (!hub?.followup) continue;
		if ([...hub.inbox?.nextTurn ?? [], ...hub.inbox?.nextStep ?? []].some((message) => message.source?.deliveryId === deliveryId)) continue;
		const hubModel = ensureAgentModel({
			ctx,
			store
		}, {
			agent: hub,
			kind: "hub",
			...agentCwdOf(hub) ? { cwd: agentCwdOf(hub) } : {}
		});
		if (!hubModel.ok) {
			logger.warn("supermemory: delivery " + deliveryId + " deferred — " + String(hubModel.message));
			continue;
		}
		try {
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
			const factory = deps.createMessage ?? await messageFactory$3();
			hub.followup(factory({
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
			logger.info("supermemory: flushed pending delivery " + deliveryId);
		} catch (error) {
			logger.warn("supermemory: flush delivery " + deliveryId + " failed: " + String(error).slice(0, 160));
		}
	}
}
/**
* D: turn silence into a relay.
*
* A branch that is stopped / crashes / is unloaded never emits `turn/end`, so the
* live settle path can never fire and the hub waits forever. This pass runs from
* the periodic sweep, from plugin disposal and from startup reconciliation:
*  - an open dispatch whose heartbeat is older than `timeoutMs` is marked
*    `interrupted` and relayed once (idempotent through the outbox key);
*  - a terminal dispatch that never reached the hub (crash between settle and
*    deliver) is backfilled with the same one-shot relay.
* Group members are skipped: their single relay belongs to the group.
*
* R42 (relay 重复投递修复): idempotency is PERSISTENT and two-layered —
*  1. the canonical `dlv-<dispatchId>` outbox row (deliver() refuses to re-send
*     a row already relayed/confirmed), so ticks, reloads and late events never
*     produce a second copy;
*  2. within ONE pass, a twin dispatch (same branch + same task — the hub
*     retried a dispatch after a host tool error) is ledgered, not re-sent.
*/
async function settleInterruptedDispatches(deps, options) {
	const { store, logger } = deps;
	const now = options.now ?? Date.now();
	const settled = [];
	const touchedGroups = /* @__PURE__ */ new Set();
	const announced = /* @__PURE__ */ new Map();
	for (const [dispatchId, record] of [...store.dispatches.entries()]) {
		if (record.status === "delivered") continue;
		const terminal = record.status === "failed" || record.status === "interrupted";
		if (record.groupId) {
			if (terminal) {
				if (!groupRelayExists(store, record.groupId)) touchedGroups.add(record.groupId);
				continue;
			}
			const idleSince = record.lastActivityAt ?? record.updatedAt;
			if (options.terminalOnly || now - idleSince < options.timeoutMs) continue;
			touchedGroups.add(record.groupId);
			const reason = `分支中断（${options.reason ?? "超时未结算"}）`;
			try {
				await store.dispatches.update(dispatchId, (r) => ({
					...r,
					status: "interrupted",
					turnEndReason: r.turnEndReason ?? options.reason ?? "silent",
					updatedAt: Date.now()
				}));
				settled.push(dispatchId);
				logger.info(`supermemory: dispatch ${dispatchId} interrupted (${reason})`);
			} catch (error) {
				logger.warn(`supermemory: interrupt settle ${dispatchId} failed: ${String(error).slice(0, 160)}`);
			}
			continue;
		}
		const deliveryId = "dlv-" + dispatchId;
		if (store.outbox.get(deliveryId)) continue;
		const stale = now - (record.lastActivityAt ?? record.updatedAt) >= options.timeoutMs;
		if (!terminal) {
			if (options.terminalOnly) continue;
			if (!stale) continue;
		}
		const reason = terminal ? `分支中断（${record.turnEndReason ? "终态 " + record.turnEndReason : options.reason ?? "未结算"}）` : `分支中断（${options.reason ?? "超时未结算"}）`;
		const logicalKey = `${record.branchSessionId}\u0000${record.task}`;
		const twinOf = announced.get(logicalKey);
		try {
			const partial = await partialSummary(deps, record);
			try {
				await deliver(deps, {
					dispatchId,
					record,
					text: relayText(record, partial, reason, openQuestionsOfDispatch(store, dispatchId)),
					...twinOf ? { ledgerOnly: twinOf } : {}
				});
				if (!twinOf) announced.set(logicalKey, dispatchId);
			} catch (error) {
				logger.warn(`supermemory: interrupt relay ${dispatchId} deferred: ${String(error).slice(0, 160)}`);
			}
			if (!terminal) await store.dispatches.update(dispatchId, (r) => ({
				...r,
				status: "interrupted",
				turnEndReason: r.turnEndReason ?? options.reason ?? "silent",
				updatedAt: Date.now()
			}));
			settled.push(dispatchId);
			logger.info(`supermemory: dispatch ${dispatchId} ${terminal ? "backfilled" : "interrupted"} (${reason})`);
		} catch (error) {
			logger.warn(`supermemory: interrupt settle ${dispatchId} failed: ${String(error).slice(0, 160)}`);
		}
	}
	for (const groupId of touchedGroups) try {
		if (!groupComplete(store, groupId) || groupRelayExists(store, groupId)) continue;
		const members = groupMembers(store, groupId);
		const hubSessionId = members[0]?.[1].hubSessionId;
		if (!hubSessionId) continue;
		await deliver(deps, {
			dispatchId: groupId,
			record: { hubSessionId },
			text: groupRelayText(store, groupId, groupEpisodeSummaries(store, groupId)),
			groupId
		});
		logger.info(`supermemory: group ${groupId} relayed by interrupt sweep (${members.length} members)`);
	} catch (error) {
		logger.warn(`supermemory: interrupt group relay ${groupId} failed: ${String(error).slice(0, 160)}`);
	}
	return settled;
}
/** Best-effort partial episode for an interrupted branch (never blocks a relay). */
async function partialSummary(deps, record) {
	if (!deps.ctx.sessionPersistence || !record.branchSessionId) return void 0;
	try {
		const events = await coldRead$1(deps.ctx, record.branchSessionId, record.startSeq);
		if (events.length === 0) return void 0;
		return buildEpisode(events, record.branchSessionId, record.topicSetId ?? "", record.branchSessionId);
	} catch {
		return;
	}
}
// src/dispatch.ts
/** R63: per-group acquisition counts for the group receipt (hub-visible). */
function renderGroupAcquireSummary(store, receipts) {
	const counts = {
		reused: 0,
		continued: 0,
		new: 0,
		forked: 0
	};
	let unknown = 0;
	for (const row of receipts) {
		const dispatchId = row.result.dispatchId;
		if (!dispatchId) {
			unknown += 1;
			continue;
		}
		const action = store.dispatches.get(dispatchId)?.acquireAction;
		if (action === "reused" || action === "continued" || action === "new" || action === "forked") counts[action] += 1;
		else unknown += 1;
	}
	const parts = [];
	if (counts.reused > 0) parts.push("自动复用 " + counts.reused);
	if (counts.continued > 0) parts.push("显式继续 " + counts.continued);
	if (counts.forked > 0) parts.push("fork " + counts.forked);
	if (counts.new > 0) parts.push("新建 " + counts.new);
	if (unknown > 0) parts.push("未获取分支 " + unknown);
	return parts.length > 0 ? "分支获取：" + parts.join(" / ") : "分支获取：见各任务结果";
}
/** R63: hub-visible note of the durable acquisition decision of one dispatch. */
function acquireNoteFor(store, dispatchId) {
	if (!dispatchId) return "";
	const row = store.dispatches.get(dispatchId);
	if (!row) return "";
	const base = renderAcquireNote(row.acquireAction, row.acquireReason);
	if (!base) return "";
	try {
		const diagnostics = JSON.parse(String(row.acquireDiagnostics ?? "{}"));
		const considered = Number(diagnostics.candidatesConsidered) || 0;
		if (considered === 0) return base;
		const chosen = diagnostics.chosen;
		if (chosen && typeof chosen.topic === "number" && typeof chosen.continuity === "number") return base + "（候选 " + considered + " · 主题 " + chosen.topic.toFixed(2) + " / 连续 " + chosen.continuity.toFixed(2) + " · 复用 " + (Number(chosen.reuseCount) || 0) + " 次）";
		const topic = String(diagnostics.topicTier ?? "low");
		const continuity = diagnostics.continuityTier ? " / 连续 " + String(diagnostics.continuityTier) : "";
		return base + "（候选 " + considered + " · 主题 " + topic + continuity + "）";
	} catch {
		return base;
	}
}
/** ObserveDeps view for the failure relay (no settle loop is started). */
function observeDepsFor(deps) {
	return {
		ctx: deps.ctx,
		store: deps.store,
		logger: deps.logger,
		config: {
			enabled: true,
			maxTokensPolicy: "fail"
		},
		...deps.createMessage ? { createMessage: deps.createMessage } : {}
	};
}
const branchHandles = /* @__PURE__ */ new Map();
let createMessage$1;
async function messageFactory$2() {
	if (!createMessage$1) createMessage$1 = (await loadHostModule("@deepseek-ai/dsh-llm")).createUserMessage;
	return createMessage$1;
}
/**
* Parse the "provider/model" text stored on a topic-set member, plus the optional
* R61 reasoning-effort field stored beside it. A member override must keep BOTH
* or a resumed branch silently falls back to the model's default effort.
*/
function parseMemberModel(raw, reasoningEffort) {
	if (!raw) return void 0;
	const slash = raw.indexOf("/");
	if (slash <= 0 || slash === raw.length - 1) return void 0;
	return {
		provider: raw.slice(0, slash),
		model: raw.slice(slash + 1),
		...reasoningEffort ? { reasoningEffort } : {}
	};
}
function agentCwd(agent) {
	return agent?.session?.header?.cwd;
}
/** R61: apply an explicit route to a live branch and persist the override. */
async function applyBranchModelOverride(ctx, store, topicSetId, branchSessionId, selection) {
	try {
		ctx.agents.get(branchSessionId)?.model.select(selection);
	} catch {}
	try {
		await updateMember(store, topicSetId, branchSessionId, {
			model: selection.provider + "/" + selection.model,
			reasoningEffort: selection.reasoningEffort ?? "",
			modelOverridden: true
		});
	} catch {}
}
/**
* R62: the branch guard used by every acquisition path.
*
* An agent that already records a route is kept as-is; a missing one is filled
* from the precedence chain and persisted; when NOTHING resolves the dispatch
* must fail BEFORE a turn starts — the host would otherwise fail that turn as
* UNKNOWN with no route (the very symptom this round removes).
*/
function ensureBranchAgent(ctx, store, logger, agent, facts) {
	const ensured = ensureAgentModel({
		ctx,
		store
	}, {
		agent,
		kind: "branch",
		...facts.cwd ? { cwd: facts.cwd } : {},
		...facts.topicSetDefault ? { topicSetDefault: facts.topicSetDefault } : {},
		...facts.memberOverride ? { memberOverride: facts.memberOverride } : {},
		...facts.explicit ? { explicit: facts.explicit } : {},
		...facts.hubModel ? { hubSelection: facts.hubModel } : {}
	});
	if (!ensured.ok) throw new ModelUnavailableError(ensured.message ?? noModelMessage("branch"));
	if (ensured.action === "applied" && ensured.selection) logger.info("supermemory: branch model ← " + describeSelection(ensured.selection) + "（来源：" + String(ensured.source) + "）");
}
function serviceOf$1(ctx, name) {
	try {
		return ctx.get?.(name);
	} catch {
		return;
	}
}
function sessionOf(agent) {
	return agent?.session;
}
/** Read the hub's preset and permission facts, each independently optional. */
function hubComposition(ctx, hubAgent) {
	const session = sessionOf(hubAgent);
	if (!session) return {};
	const out = {};
	try {
		const presetId = serviceOf$1(ctx, "agentPresets")?.presetForSession(session) ?? session.header?.agentPreset;
		if (presetId) out.presetId = presetId;
	} catch {}
	try {
		const sandbox = serviceOf$1(ctx, "sandboxPolicy");
		const mode = sandbox?.resolve?.({ session }).mode ?? sandbox?.overrideOf?.(session);
		if (mode) out.sandboxMode = mode;
	} catch {}
	try {
		const approval = serviceOf$1(ctx, "approval");
		const policy = approval?.overrideOf?.(session) ?? approval?.config?.policy;
		if (policy) out.approvalPolicy = policy;
	} catch {}
	return out;
}
/**
* Build the pre-publication `setup` callback that mounts the preset onto the
* fresh agent scope and copies the hub's permission facts.
*
* Exported as the seam scripts/mechanism-smoke.mjs drives (F5): the branch
* capability contract must hold without a DSH host.
*
* Mount is best-effort on purpose: a roster that lost the preset must not fail
* the dispatch (the branch still gets the Host tools and the relay channel),
* but the degradation is logged so the cause is visible.
*/
function compositionSetup(ctx, wanted, logger, capabilities) {
	return async (agentCtx, agent) => {
		const session = sessionOf(agent);
		const presets = serviceOf$1(ctx, "agentPresets");
		let presetId = wanted.presetId;
		try {
			const recorded = session ? presets?.presetForSession(session) : null;
			if (recorded) presetId = recorded;
		} catch {}
		if (presets && presetId) try {
			await presets.mount(agentCtx, presetId);
		} catch (error) {
			logger.warn(`supermemory: agent preset「${presetId}」mount failed for a branch (${String(error).slice(0, 160)}); the branch keeps host tools only`);
		}
		if (capabilities) {
			const applied = applyCapabilities(agentCtx.tools, agent, capabilities, logger);
			if (applied.status === "applied" && applied.denied.length > 0) logger.info?.(`supermemory: branch capability「${capabilities.profile}」applied (${applied.denied.length} tools denied)`);
		}
		if (!session?.append) return;
		try {
			if (wanted.sandboxMode) session.append("sandbox/mode", {
				mode: wanted.sandboxMode,
				source: "delegation"
			});
			if (wanted.approvalPolicy) session.append("approval/policy", {
				policy: wanted.approvalPolicy,
				source: "delegation"
			});
		} catch (error) {
			logger.warn(`supermemory: permission inheritance failed for a branch (${String(error).slice(0, 160)})`);
		}
	};
}
/** Human-readable reason why a sticky activation was NOT inherited. */
function stickySkipNote(sticky) {
	if (sticky.available) return "";
	const title = sticky.title ? `『${sticky.title}』` : "";
	switch (sticky.reason) {
		case "archived": return `原激活话题集${title}已归档，未继承`;
		case "cross-workspace": return `原激活话题集${title}属于其他工作区，未继承`;
		case "suspended": return `原激活话题集${title}连续低相关已挂起，未继承`;
		case "missing": return "原激活话题集已不存在，未继承";
		default: return "";
	}
}
/** The model-facing landing line of a receipt (id + title + why). */
function renderLanding(landing) {
	const set = `话题集『${landing.title}』（${landing.topicSetId}）`;
	const parts = [(() => {
		switch (landing.source) {
			case "explicit": return `落点：显式指定${set}`;
			case "sticky": return `落点：继承本会话激活${set}`;
			case "verify": return `落点：验证集${set}${landing.created ? "（首次新建）" : "（复用已有）"}`;
			case "force-new": return `落点：强制新建${set}`;
			case "reused": return `落点：高相似复用${set}`;
			default: return `落点：自动新建${set}`;
		}
	})(), "未改变激活集"];
	if (landing.skipped.length > 0) parts.push(...landing.skipped);
	return parts.join("；");
}
/**
* The dispatch tool body. `tasks[]` (2+) becomes one parallel group (D6);
* a single `task` is the single-dispatch path. Returns receipts immediately;
* the hub never blocks beyond branch acquisition.
*
* R19 协同①: parallel groups were silently weaker than advertised. The old code
* mapped every group task to `new` (so `continue`/`auto` reuse was impossible)
* and acquisition always ranked `members[0]`, so two similar tasks could be
* steered at one branch and merged into a single conversation. Group tasks now
* CLAIM distinct branches (`claimed`), each task reuses an idle topic-set branch
* when one ranks and otherwise gets its own fresh branch, and one task's
* exception no longer aborts the remaining tasks (it becomes an annotated
* failure member, so the single group relay still accounts for every task).
*
* R19 协同③: a branch belongs to its TOPIC SET, not to the hub that created it.
* `acquireBranch` never scopes reuse by `hubSessionId`; any hub of the same set
* can continue an idle branch (that is what "共享" means here), while a busy
* branch is never silently merged into — `auto` falls back to a fresh branch and
* only an explicit `mode=continue` queues behind the busy branch.
*/
async function runDispatch(deps, args, exec) {
	const { ctx, store, logger } = deps;
	const hubSessionId = String(exec.agent?.id ?? "");
	const cwd = agentCwd(exec.agent);
	if (!hubSessionId || !cwd) return {
		status: "error",
		message: "无法确定中枢会话或工作区（agent 会话缺少 cwd），已拒绝派发。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	if (!args.bypassModelBlock) {
		const pending = openModelBlockingQuestion(store, workspaceKey);
		if (pending) return {
			status: "error",
			message: "存在未裁决的模型/额度错误（问题 " + pending.id + "，派发 " + (pending.question.dispatchId ?? "?") + "）。请先用 memory_questions 汇总询问用户；裁决后用 memory_resume 带 provider/model（可选 reasoningEffort）继续原分支，或明确停止后再派发。",
			reason: "model-blocked"
		};
	}
	const firstTask = (args.task ?? args.tasks?.[0] ?? "").trim();
	if (!(Boolean(firstTask) || (args.tasks ?? []).some((entry) => String(entry ?? "").trim().length > 0))) return {
		status: "error",
		message: "task 不能为空。"
	};
	let topicSetId;
	let topicSetSource = "auto-created";
	let landingCreated = false;
	const skipped = [];
	if (args.topicSetId?.trim()) {
		const explicitId = args.topicSetId.trim();
		const check = checkTopicSetUsable(store, explicitId, workspaceKey, { requireActive: true });
		if (!check.ok) return {
			status: "error",
			message: check.message,
			reason: check.code
		};
		topicSetId = explicitId;
		topicSetSource = "explicit";
	}
	if (!topicSetId && args.forceNewTopicSet) {
		topicSetId = await createTopicSet$1(store, {
			workspaceKey,
			title: autoTopicSetTitle(firstTask)
		});
		topicSetSource = "force-new";
		landingCreated = true;
		noteTopicSetActivated({
			ctx,
			store,
			logger
		}, topicSetId);
		logger.info(`supermemory: dispatch force-created topic set ${topicSetId} (activation unchanged)`);
	}
	if (!topicSetId && args.kind === "verify") {
		const existing = findVerifyTopicSet(store, workspaceKey);
		if (existing) {
			topicSetId = existing;
			topicSetSource = "verify";
			logger.info(`supermemory: dispatch reused verify topic set ${topicSetId} (activation unchanged)`);
		} else {
			topicSetId = await createTopicSet$1(store, {
				workspaceKey,
				title: verifyTopicSetTitle(workspaceKey)
			});
			topicSetSource = "verify";
			landingCreated = true;
			logger.info(`supermemory: dispatch created verify topic set ${topicSetId} (activation unchanged)`);
		}
		noteTopicSetActivated({
			ctx,
			store,
			logger
		}, topicSetId);
	}
	const sticky = resolveStickyTopicSet(store, hubSessionId, {
		workspaceKey,
		...deps.driftTurns !== void 0 ? { driftTurns: deps.driftTurns } : {}
	});
	if (!topicSetId) {
		if (sticky.available) {
			topicSetId = sticky.topicSetId;
			topicSetSource = "sticky";
			logger.info(`supermemory: dispatch inherits sticky topic set ${topicSetId} (activation unchanged)`);
		} else if (sticky.reason !== "none") {
			skipped.push(stickySkipNote(sticky));
			logger.info(`supermemory: sticky topic set not inherited (${sticky.reason}); falling back to similarity match`);
		}
	}
	if (!topicSetId) {
		const match = matchTopicSetForTask(store, {
			task: firstTask,
			...args.tasks ? { tasks: args.tasks } : {},
			workspaceKey,
			...sticky.available ? { activeTopicSetId: sticky.topicSetId } : {},
			...deps.planMode ? { mode: deps.planMode } : {}
		});
		if (match.tier === "high" && match.topicSetId) {
			topicSetId = match.topicSetId;
			topicSetSource = "reused";
			noteTopicSetActivated({
				ctx,
				store,
				logger
			}, topicSetId);
			logger.info(`supermemory: dispatch reused topic set ${topicSetId} (score ${match.score}, signals ${match.signals}, activation unchanged)`);
		} else if (match.tier === "medium") {
			logger.info(`supermemory: dispatch needs topic-set confirmation (top score ${match.score}, signals ${match.signals})`);
			return {
				status: "need-confirm",
				message: renderTopicSetConfirm(match),
				candidates: match.candidates.slice(0, 5),
				reason: match.reason
			};
		} else {
			topicSetId = await createTopicSet$1(store, {
				workspaceKey,
				title: autoTopicSetTitle(firstTask)
			});
			topicSetSource = "auto-created";
			landingCreated = true;
			noteTopicSetActivated({
				ctx,
				store,
				logger
			}, topicSetId);
			logger.info(`supermemory: dispatch auto-created topic set ${topicSetId} (activation unchanged)`);
		}
	}
	if (!topicSetId) return {
		status: "error",
		message: "话题集解析失败（未解析出目标集）。"
	};
	const resolvedTopicSetId = topicSetId;
	const topicSet = getTopicSet(store, resolvedTopicSetId);
	if (!topicSet) return {
		status: "error",
		message: "话题集解析失败。"
	};
	await touchTopicSet(store, resolvedTopicSetId);
	const landing = {
		topicSetId: resolvedTopicSetId,
		title: String(topicSet.title ?? ""),
		source: topicSetSource,
		created: landingCreated,
		skipped
	};
	const landingText = renderLanding(landing);
	const hubModel = hubSelection(exec.agent);
	const composition = hubComposition(ctx, exec.agent);
	const capabilities = resolveCapabilities(args.capabilities);
	const mode = args.mode ?? "auto";
	const tasks = (args.tasks ?? []).map((t) => String(t ?? "").trim()).filter(Boolean);
	if (tasks.length >= 2) {
		const groupId = newGroupId();
		const groupMode = mode === "fork" ? "fork" : mode === "new" ? "new" : "auto";
		const claimed = /* @__PURE__ */ new Set();
		const receipts = [];
		let blocked;
		for (const task of tasks) {
			let result;
			if (blocked) {
				const skippedId = await recordGroupBlocked(deps, {
					topicSetId: resolvedTopicSetId,
					task,
					hubSessionId,
					groupId,
					category: blocked.category,
					message: blocked.message,
					source: blocked.source
				});
				receipts.push({
					task,
					result: {
						status: "error",
						dispatchId: skippedId,
						groupId,
						topicSetId: resolvedTopicSetId,
						message: "未派发：并行组前序成员发生确定性模型错误，等待用户裁决。"
					}
				});
				continue;
			}
			try {
				result = await dispatchOne(deps, {
					topicSetId: resolvedTopicSetId,
					topicSet,
					task,
					cwd,
					hubSessionId,
					hubModel,
					composition,
					capabilities,
					mode: groupMode,
					kind: args.kind,
					groupId,
					excludeBranches: claimed,
					...args.purpose ? { purpose: args.purpose } : {},
					...args.model ? { modelOverride: args.model } : {}
				});
			} catch (error) {
				result = {
					status: "error",
					dispatchId: await recordGroupFailure(deps, {
						topicSetId: resolvedTopicSetId,
						task,
						hubSessionId,
						groupId,
						error
					}),
					groupId,
					topicSetId: resolvedTopicSetId,
					message: `分支派发异常：${String(error).slice(0, 200)}`
				};
			}
			if (result.branchSessionId) claimed.add(result.branchSessionId);
			const row = result.dispatchId ? store.dispatches.get(result.dispatchId) : void 0;
			const block = row ? groupStopBlock(row) : void 0;
			if (block) blocked = {
				...block,
				source: String(result.dispatchId)
			};
			receipts.push({
				task,
				result
			});
		}
		const ok = receipts.filter((row) => row.result.status === "dispatched").length;
		logger.info(`supermemory: group ${groupId} dispatched ${ok}/${tasks.length} (distinct branches: ${claimed.size})`);
		const firstId = receipts[0]?.result.dispatchId;
		return {
			status: ok > 0 ? "dispatched" : "error",
			...firstId ? { dispatchId: firstId } : {},
			groupId,
			topicSetId: resolvedTopicSetId,
			nextAction: DISPATCH_NEXT_ACTION,
			branches: receipts.map((row) => ({
				...row.result.branchSessionId ? { branchSessionId: row.result.branchSessionId } : {},
				task: row.task,
				status: row.result.status,
				...row.result.action ? { action: row.result.action } : {}
			})),
			message: ok > 0 ? `已派发 ${ok}/${tasks.length} 个分支任务（组 ${groupId}，每个任务独占一个分支并行执行；` + renderGroupAcquireSummary(store, receipts) + "）；" + landingText + "；全部到达终态后只回送一次汇总，失败成员会单独标注。" : `全部任务派发失败（组 ${groupId}）。；话题集落点：『${landing.title}』（${landing.topicSetId}）；未改变激活集。`
		};
	}
	const task = firstTask;
	if (!task) return {
		status: "error",
		message: "task 不能为空。"
	};
	const one = await dispatchOne(deps, {
		topicSetId: resolvedTopicSetId,
		topicSet,
		task,
		cwd,
		hubSessionId,
		hubModel,
		composition,
		capabilities,
		mode,
		kind: args.kind,
		...args.purpose ? { purpose: args.purpose } : {},
		...args.model ? { modelOverride: args.model } : {}
	});
	const acquireNote = acquireNoteFor(store, one.dispatchId);
	if (one.status === "dispatched") return {
		...one,
		message: `已派发到分支 ${one.branchSessionId ?? ""}；${landingText}${acquireNote}；完成后结果会主动送回本会话。`
	};
	return one;
}
/**
* Record a group member whose dispatch threw before a record was written. A
* missing row would make `groupComplete` skip the task entirely (the relay then
* claims "N 成功 / 0 失败" while a task silently vanished). Returns the id.
*/
async function recordGroupFailure(deps, input) {
	const dispatchId = newId("dsp");
	const now = Date.now();
	const topicSet = deps.store.topicsets.get(input.topicSetId);
	const info = classifyBranchError({
		stage: "group-member",
		extracted: extractBranchError(input.error)
	});
	try {
		await deps.store.dispatches.put(dispatchId, {
			topicSetId: input.topicSetId,
			groupId: input.groupId,
			branchSessionId: "",
			task: input.task,
			hubSessionId: input.hubSessionId,
			startSeq: 0,
			status: "failed",
			turnEndReason: `dispatch-error: ${String(input.error).slice(0, 120)}`,
			title: branchTitleFor(input.task),
			tags: branchTagsFor({
				topicTags: topicSet?.keywords,
				task: input.task
			}),
			capability: "",
			...branchErrorPatch(info),
			createdAt: now,
			updatedAt: now
		});
		const row = deps.store.dispatches.get(dispatchId);
		if (row) await reportBranchFailure(observeDepsFor(deps), dispatchId, row, info, { deliver: true });
	} catch (error) {
		deps.logger.warn(`supermemory: group failure record failed: ${String(error).slice(0, 160)}`);
	}
	return dispatchId;
}
/**
* R61: record a group task that was NOT dispatched because an earlier member
* hit a deterministic model/quota error. It is terminal so the single group
* relay still accounts for every task; the real error stays on the source row.
*/
async function recordGroupBlocked(deps, input) {
	const dispatchId = newId("dsp");
	const now = Date.now();
	const topicSet = deps.store.topicsets.get(input.topicSetId);
	const reason = "前序成员 " + input.source + " 发生确定性模型错误（" + input.category + "）；未派发本任务。";
	try {
		await deps.store.dispatches.put(dispatchId, {
			topicSetId: input.topicSetId,
			groupId: input.groupId,
			branchSessionId: "",
			task: input.task,
			hubSessionId: input.hubSessionId,
			startSeq: 0,
			status: "failed",
			turnEndReason: "model-blocked",
			title: branchTitleFor(input.task),
			tags: branchTagsFor({
				topicTags: topicSet?.keywords,
				task: input.task
			}),
			capability: "",
			errorStage: "group-blocked",
			errorCategory: input.category,
			errorMessage: reason + (input.message ? " 源错误：" + input.message : ""),
			errorRetryable: false,
			errorAt: now,
			createdAt: now,
			updatedAt: now
		});
	} catch (error) {
		deps.logger.warn(`supermemory: group blocked record failed: ${String(error).slice(0, 160)}`);
	}
	return dispatchId;
}
/** One dispatch: record → acquire → wake → receipt. Shared by both paths. */
async function dispatchOne(deps, input) {
	const { ctx, store, logger } = deps;
	const { topicSetId, topicSet, task, cwd, hubSessionId, hubModel, composition, capabilities, mode, kind: taskKind, groupId, excludeBranches, modelOverride, purpose: explicitPurpose } = input;
	const taskPurpose = derivePurpose({
		task,
		...taskKind ? { kind: taskKind } : {},
		capability: capabilities.profile,
		topicTags: topicSet.keywords,
		...explicitPurpose ? { explicit: explicitPurpose } : {}
	});
	const dispatchId = newId("dsp");
	const now = Date.now();
	const record = {
		topicSetId,
		groupId,
		branchSessionId: "",
		task,
		hubSessionId,
		startSeq: 0,
		status: "queued",
		title: branchTitleFor(task),
		tags: branchTagsFor({
			topicTags: topicSet.keywords,
			task,
			kind: taskKind,
			capability: capabilities.profile
		}),
		capability: capabilities.profile,
		purpose: taskPurpose.label,
		purposeKey: taskPurpose.key,
		purposeKind: taskPurpose.kind,
		...modelOverride ? { model: modelOverride.provider + "/" + modelOverride.model } : {},
		...modelOverride?.reasoningEffort ? { reasoningEffort: modelOverride.reasoningEffort } : {},
		createdAt: now,
		updatedAt: now
	};
	await store.dispatches.put(dispatchId, record);
	await recordHubSession(store, {
		sessionId: hubSessionId,
		workspaceKey: workspaceKeyOf(cwd),
		source: "dispatch"
	});
	let branchSessionId;
	let handle;
	let kind = "root";
	let acquisition;
	try {
		const acquired = await acquireBranch(deps, {
			topicSetId,
			topicSet,
			task,
			cwd,
			mode,
			hubModel,
			composition,
			capabilities,
			taskPurpose,
			...excludeBranches && excludeBranches.size > 0 ? { exclude: excludeBranches } : {},
			...modelOverride ? { modelOverride } : {}
		});
		acquisition = acquired;
		branchSessionId = acquired.sessionId;
		handle = acquired.handle;
		kind = acquired.kind;
	} catch (error) {
		const route = resolveModelForSession({
			ctx,
			store
		}, {
			explicit: modelOverride,
			...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
			kind: "branch",
			workspaceKey: workspaceKeyOf(cwd),
			...hubModel ? { hubSelection: hubModel } : {}
		});
		const info = isModelUnavailable(error) ? {
			stage: "branch-acquire",
			category: "model-route",
			code: "MODEL_UNAVAILABLE",
			message: String(error.message ?? error).slice(0, 2e3),
			retryable: false,
			deterministic: true,
			action: "ask-user",
			...route.selection ? {
				provider: route.selection.provider,
				model: route.selection.model
			} : {}
		} : classifyBranchError({
			stage: "branch-acquire",
			extracted: extractBranchError(error)
		});
		const failedRecord = {
			...record,
			status: "failed",
			...branchErrorPatch(info),
			updatedAt: Date.now()
		};
		await store.dispatches.update(dispatchId, (r) => ({
			...r,
			status: "failed",
			...branchErrorPatch(info),
			updatedAt: Date.now()
		}));
		await reportBranchFailure(observeDepsFor(deps), dispatchId, failedRecord, info, { deliver: true });
		return {
			status: "error",
			dispatchId,
			...groupId ? { groupId } : {},
			message: isModelUnavailable(error) ? String(error.message ?? error) : `分支获取失败：${String(error).slice(0, 200)}`
		};
	}
	await store.dispatches.update(dispatchId, (r) => ({
		...r,
		branchSessionId,
		startSeq: ctx.sessions.get(branchSessionId)?.seq ?? 0,
		status: "dispatched",
		...acquisition ? {
			purpose: acquisition.taskPurpose.label,
			purposeKey: acquisition.taskPurpose.key,
			purposeKind: acquisition.taskPurpose.kind,
			acquireAction: acquisition.action,
			acquireReason: acquisition.reason,
			acquireDiagnostics: serializeDiagnostics(acquisition.diagnostics),
			...acquisition.handoff ? { handoff: acquisition.handoff.text.slice(0, 600) } : {}
		} : {},
		updatedAt: Date.now()
	}));
	if (acquisition) logger.info("supermemory: dispatch " + dispatchId + " branch acquire " + acquisition.action + ":" + acquisition.reason + " → " + branchSessionId);
	try {
		const named = await ensureMemberTitle(store, topicSetId, {
			sessionId: branchSessionId,
			kind
		}, topicSet.title, task, { taskOnly: true });
		await syncDispatchTitle(store, dispatchId, named);
		const applied = await applySessionTitle({
			ctx,
			store,
			logger
		}, {
			sessionId: branchSessionId,
			kind: "branch",
			explicitTitle: named,
			source: "dispatch"
		});
		if (applied.outcome === "host" || applied.outcome === "fallback") logger.info(`supermemory: named branch ${branchSessionId.slice(0, 20)} 「${applied.title}」 via ${applied.outcome}`);
	} catch (error) {
		logger.warn(`supermemory: branch naming failed for ${branchSessionId}: ${String(error).slice(0, 160)}`);
	}
	if (acquisition) try {
		const branchPurpose = acquisition.branchPurpose;
		await recordBranchAcquisition(store, topicSetId, branchSessionId, {
			action: acquisition.action,
			capability: capabilities.profile,
			...acquisition.contextChars && acquisition.contextChars > 0 ? { contextChars: acquisition.contextChars } : {},
			purpose: {
				purpose: branchPurpose.label,
				purposeKey: branchPurpose.key,
				purposeKind: branchPurpose.kind,
				purposeScope: branchPurpose.scope,
				purposeDeliverable: branchPurpose.deliverable
			},
			stampPurpose: acquisition.action === "new" || acquisition.action === "forked"
		});
	} catch (error) {
		logger.warn("supermemory: branch purpose bookkeeping failed: " + String(error).slice(0, 160));
	}
	try {
		await attachBranchToWorkspace(ctx, branchSessionId, cwd, logger);
	} catch (error) {
		logger.warn(`supermemory: workspace attach failed for ${branchSessionId}: ${String(error).slice(0, 160)}`);
	}
	try {
		const factory = deps.createMessage ?? await messageFactory$2();
		const script = buildDispatchScript({
			task,
			capabilities: capabilities.profile,
			topicTitle: topicSet.title,
			branchSessionId,
			dispatchId,
			hubSessionId
		});
		const handoffBlock = acquisition?.handoff ? renderHandoffBlock(acquisition.handoff) : "";
		const hubTitle = sessionTitleOf(ctx, store, hubSessionId);
		const message = factory({
			content: [{
				type: "text",
				text: groupId ? script + (handoffBlock ? "\n\n" + handoffBlock : "") + `\n\n本任务是并行组 ${groupId} 的一员：只负责这一个任务；全部成员到达终态后由中枢统一汇总，不要等待其他分支。` : script + (handoffBlock ? "\n\n" + handoffBlock : "")
			}],
			source: dispatchSource({
				fromSessionId: hubSessionId,
				...hubTitle ? { fromTitle: hubTitle } : {},
				task,
				topicSetTitle: topicSet.title,
				capability: capabilities.profile,
				dispatchId,
				...groupId ? { groupId } : {},
				status: "dispatched"
			})
		});
		if (!handle) throw new Error("分支句柄缺失（acquireBranch 未返回 handle）");
		const seqBefore = ctx.sessions.get(branchSessionId)?.seq;
		handle.agent.followup(message);
		if (typeof seqBefore === "number") await store.dispatches.update(dispatchId, (r) => ({
			...r,
			startSeq: seqBefore,
			updatedAt: Date.now()
		}));
		logger.info(`supermemory: branch ${branchSessionId.slice(0, 20)} followup queued at seq ${String(seqBefore ?? "unknown")}; observation settles the turn`);
	} catch (error) {
		logger.warn(`supermemory: branch followup threw: ${String(error).slice(0, 300)}`);
		const info = classifyBranchError({
			stage: "branch-wake",
			extracted: extractBranchError(error),
			...modelOverride ? { route: modelOverride } : {}
		});
		const failedRecord = {
			...record,
			branchSessionId,
			status: "failed",
			...branchErrorPatch(info),
			updatedAt: Date.now()
		};
		await store.dispatches.update(dispatchId, (r) => ({
			...r,
			status: "failed",
			...branchErrorPatch(info),
			updatedAt: Date.now()
		}));
		await reportBranchFailure(observeDepsFor(deps), dispatchId, failedRecord, info, { deliver: true });
		return {
			status: "error",
			dispatchId,
			...groupId ? { groupId } : {},
			branchSessionId,
			message: `分支唤醒失败：${String(error).slice(0, 200)}`
		};
	}
	logger.info(`supermemory: dispatched ${dispatchId} → ${branchSessionId}`);
	return {
		dispatchId,
		branchSessionId,
		status: "dispatched",
		topicSetId,
		nextAction: DISPATCH_NEXT_ACTION,
		...acquisition ? {
			action: acquisition.action,
			reason: acquisition.action + ":" + acquisition.reason,
			...acquisition.action === "reused" || acquisition.action === "continued" ? { reused: {
				branchSessionId,
				reuseCount: Number(acquisition.reuseCount) || 0,
				purposeMatch: Boolean(acquisition.diagnostics.purposeMatch)
			} } : {},
			...acquisition.diagnostics.topicTier && acquisition.diagnostics.continuityTier ? { dimensions: {
				topicSimilarity: acquisition.diagnostics.topicTier,
				continuity: acquisition.diagnostics.continuityTier
			} } : {},
			candidatesConsidered: acquisition.diagnostics.candidatesConsidered,
			rejected: acquisition.diagnostics.rejected.slice(0, 8)
		} : {},
		...groupId ? { groupId } : {}
	};
}
/**
* Pure branch-selection plan (R19 协同①③), exported as the test seam.
*
* `busy` is the set of branches with an open dispatch; `exclude` the branches a
* parallel group already claimed. The rules are:
*  - `new`: never reuse (candidates empty);
*  - `fork`: fork the best ranked member (when any);
*  - `continue`: rank order as-is, INCLUDING busy branches (explicit queueing);
*  - `auto`: rank order restricted to IDLE branches — a busy branch is never
*    merged into implicitly. No idle candidate means a fresh branch.
* Hub identity is deliberately absent: branches belong to the topic set and any
* hub of that set may continue one (cross-hub sharing).
*/
function branchCandidates(topicSet, task, mode, busy, exclude, isHubMember) {
	const taskTokens = new Set(task.toLowerCase().split(/[\s,，。;；:：]+/).filter(Boolean));
	const ranked = rankMembers(topicSet, taskTokens).filter((member) => !(isHubMember?.(member.sessionId) ?? false)).filter((member) => !exclude?.has(member.sessionId));
	if (mode === "new") return { candidates: [] };
	return {
		...mode === "fork" && ranked.length > 0 ? { forkParent: ranked[0] } : {},
		candidates: mode === "continue" ? ranked : ranked.filter((member) => !busy.has(member.sessionId))
	};
}
/** Branches with at least one open dispatch (the `busy` input of the plan). */
function busyBranches(store) {
	const busy = /* @__PURE__ */ new Set();
	for (const [, record] of store.dispatches.entries()) if (record.branchSessionId && isOpenDispatch(record)) busy.add(record.branchSessionId);
	return busy;
}
/** Re-scope a decision's diagnostics to the outcome that actually happened. */
function decisionDiagnostics(diagnostics, action, reason) {
	return {
		...diagnostics,
		action,
		reason
	};
}
/**
* R63 (Q16): a LIVE branch keeps a host scope from its previous grant, so a
* reuse must re-apply the currently granted capability profile. Best-effort:
* an older host/fake context reports 'unsupported' and the script contract still
* states the boundary (never throws, never blocks the dispatch).
*/
function reapplyCapabilitiesForReuse(ctx, agent, capabilities, logger) {
	try {
		const tools = ctx.tools;
		const applied = applyCapabilities(tools, agent, capabilities, logger);
		if (applied.status === "applied" && applied.denied.length > 0) logger.info?.("supermemory: capability re-applied on live branch reuse (" + capabilities.profile + ", " + applied.denied.length + " tools denied)");
		else if (applied.status === "failed") logger.warn("supermemory: capability re-apply on live reuse failed: " + String(applied.message ?? "").slice(0, 160));
	} catch (error) {
		logger.warn("supermemory: capability re-apply on live reuse threw: " + String(error).slice(0, 160));
	}
}
/**
* Branch acquisition order (R63): the pure reuse decision (branch-purpose.ts)
* decides WHICH branch, if any; this function only executes it.
*
*  - auto: hard gates (busy / health / capability / sealed / purpose) then a
*    same-duty continuation reuses; everything else creates a NEW branch with a
*    bounded handoff summary when the task was related but not a continuation.
*  - continue: explicit user intent bypasses the new-task gates (busy queues)
*    and tries the ranked candidates in order.
*  - fork: explicit prefix inheritance only; a failed fork falls back to NEW and
*    never silently merges the task into an unrelated idle branch.
*  - new: always a fresh branch.
*
* Model resolution and live/resume mechanics are unchanged from R62.
*/
async function acquireBranch(deps, input) {
	const { ctx, store, logger } = deps;
	const { topicSetId, topicSet, task, cwd, mode, hubModel, composition, capabilities, taskPurpose, exclude, modelOverride } = input;
	const workspaceKey = workspaceKeyOf(cwd);
	const agentOptions = resolveModelForSession({
		ctx,
		store
	}, {
		explicit: modelOverride,
		...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
		kind: "branch",
		workspaceKey,
		...hubModel ? { hubSelection: hubModel } : {}
	}).selection;
	const now = Date.now();
	const busy = busyBranches(store);
	const isHubMember = (sessionId) => resolveRole(store, { id: sessionId }).role === "hub";
	const plan = branchCandidates(topicSet, task, mode, busy, exclude, isHubMember);
	const busyDiagnostics = mode === "auto" ? topicSet.members.filter((member) => busy.has(member.sessionId) && !(exclude?.has(member.sessionId) ?? false) && !isHubMember(member.sessionId) && !plan.candidates.some((candidate) => candidate.sessionId === member.sessionId)) : [];
	const candidates = [...plan.candidates, ...busyDiagnostics].map((member) => candidateFactsFor(store, topicSet, member, now));
	const decision = evaluateReuse({
		mode,
		task,
		taskPurpose,
		requestedCapability: capabilities.profile,
		topicSet,
		now
	}, candidates);
	logger.info("supermemory: branch acquire decision " + decision.action + ":" + decision.reason + " (mode=" + mode + ", candidates=" + decision.diagnostics.candidatesConsidered + ", eligible=" + decision.diagnostics.eligible + ")");
	const observed = decision.diagnostics.warnings.filter((warning) => warning !== "health-unknown-legacy" && warning !== "capability-unknown-legacy");
	if (observed.length > 0) logger.warn("supermemory: branch reuse observation (non-blocking): " + observed.join(", "));
	const createFresh = async (action, reason, handoff) => {
		if (!agentOptions) throw new ModelUnavailableError(noModelMessage("branch", "创建分支会话"));
		const sessionId = newId("branch");
		const handle = await createAgentWithSideOrigin(ctx, {
			sessionId,
			meta: {
				cwd,
				origin: "side",
				...composition.presetId ? { agentPreset: composition.presetId } : {}
			},
			setup: compositionSetup(ctx, composition, logger, capabilities),
			agentOptions: { ...agentOptions }
		}, logger, "branch");
		ensureBranchAgent(ctx, store, logger, handle.agent, {
			cwd,
			...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
			...modelOverride ? { explicit: modelOverride } : {},
			...hubModel ? { hubModel } : {}
		});
		const branch = {
			agent: handle.agent,
			dispose: () => handle.dispose()
		};
		branchHandles.set(sessionId, branch);
		return {
			sessionId,
			handle: branch,
			kind: "root",
			action,
			reason,
			taskPurpose,
			branchPurpose: taskPurpose,
			diagnostics: decisionDiagnostics(decision.diagnostics, action, reason),
			...handoff ? { handoff } : {},
			contextChars: 0
		};
	};
	if (mode === "fork") {
		if (plan.forkParent) {
			const forked = await forkFromParent(ctx, store, plan.forkParent.sessionId, cwd, agentOptions, composition, capabilities, logger);
			if (forked) return {
				...forked,
				kind: "fork",
				action: "forked",
				reason: "fork-explicit",
				taskPurpose,
				branchPurpose: taskPurpose,
				diagnostics: decisionDiagnostics(decision.diagnostics, "forked", "fork-explicit"),
				contextChars: 0
			};
			return createFresh("new", "fork-failed-new");
		}
		return createFresh("new", "fork-no-parent");
	}
	const attemptOrder = mode === "continue" ? decision.order : decision.action === "reuse" ? decision.reuseOrder : [];
	for (const picked of attemptOrder) {
		const target = picked.facts.member;
		const branchPurpose = picked.facts.purpose ?? taskPurpose;
		const contextChars = latestDeliveredContextChars(store, target.sessionId);
		const action = mode === "continue" ? "continued" : "reused";
		const reason = decision.reason;
		const held = branchHandles.get(target.sessionId);
		if (held) {
			if (modelOverride) await applyBranchModelOverride(ctx, store, topicSetId, target.sessionId, modelOverride);
			ensureBranchAgent(ctx, store, logger, held.agent, {
				cwd,
				...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
				...modelOverride ? { explicit: modelOverride } : {},
				...hubModel ? { hubModel } : {}
			});
			reapplyCapabilitiesForReuse(ctx, held.agent, capabilities, logger);
			return {
				sessionId: target.sessionId,
				handle: held,
				kind: target.kind,
				action,
				reason,
				taskPurpose,
				branchPurpose,
				reuseCount: Number(target.reuseCount) || 0,
				diagnostics: decisionDiagnostics(decision.diagnostics, action, reason),
				contextChars
			};
		}
		const live = ctx.agents.get(target.sessionId);
		if (live) {
			if (modelOverride) await applyBranchModelOverride(ctx, store, topicSetId, target.sessionId, modelOverride);
			ensureBranchAgent(ctx, store, logger, live, {
				cwd,
				...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
				...modelOverride ? { explicit: modelOverride } : {},
				...hubModel ? { hubModel } : {}
			});
			reapplyCapabilitiesForReuse(ctx, live, capabilities, logger);
			await updateMember(store, topicSetId, target.sessionId, { status: "live" });
			return {
				sessionId: target.sessionId,
				handle: {
					agent: live,
					dispose: async () => {}
				},
				kind: target.kind,
				action,
				reason,
				taskPurpose,
				branchPurpose,
				reuseCount: Number(target.reuseCount) || 0,
				diagnostics: decisionDiagnostics(decision.diagnostics, action, reason),
				contextChars
			};
		}
		try {
			const memberModel = parseMemberModel(target.model, target.reasoningEffort);
			const resumeOptions = memberModel ? resolveModelForSession({
				ctx,
				store
			}, {
				explicit: modelOverride,
				memberOverride: memberModel,
				...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
				kind: "branch",
				workspaceKey,
				...hubModel ? { hubSelection: hubModel } : {}
			}).selection ?? memberModel : agentOptions;
			const handle = await ctx.agents.resume({
				resumeSessionId: target.sessionId,
				...resumeOptions ? { agentOptions: { ...resumeOptions } } : {},
				setup: compositionSetup(ctx, composition, logger, capabilities)
			});
			ensureBranchAgent(ctx, store, logger, handle.agent, {
				cwd,
				...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
				...memberModel ? { memberOverride: memberModel } : {},
				...modelOverride ? { explicit: modelOverride } : {},
				...hubModel ? { hubModel } : {}
			});
			const branch = {
				agent: handle.agent,
				dispose: () => handle.dispose()
			};
			branchHandles.set(target.sessionId, branch);
			await updateMember(store, topicSetId, target.sessionId, { status: "live" });
			return {
				sessionId: target.sessionId,
				handle: branch,
				kind: target.kind,
				action,
				reason,
				taskPurpose,
				branchPurpose,
				reuseCount: Number(target.reuseCount) || 0,
				diagnostics: decisionDiagnostics(decision.diagnostics, action, reason),
				contextChars
			};
		} catch (error) {
			logger.warn("supermemory: resume " + target.sessionId + " failed: " + String(error).slice(0, 160));
		}
	}
	const handoff = decision.handoffFrom ? buildHandoffSummary(store, decision.handoffFrom) : void 0;
	return createFresh("new", attemptOrder.length > 0 ? "resume-failed-new" : decision.reason, handoff);
}
/**
* Narrow compatibility predicate: true ONLY when the host explicitly rejected
* the `meta.origin` schema field/option (DSH 0.2 hosts that predate
* `origin: 'side'`). Never matches unrelated errors that merely contain the
* word "origin" (e.g. CORS origin, git origin, origin server, original error).
*/
function isUnsupportedOriginError(error) {
	if (!error) return false;
	if (typeof error === "object") {
		const record = error;
		const code = String(record.code ?? "").toUpperCase();
		if (code === "UNSUPPORTED_ORIGIN" || code === "INVALID_META_ORIGIN") return true;
		if ((code === "UNRECOGNIZED_KEYS" || code === "INVALID_META" || code === "ERR_INVALID_META") && (record.field === "origin" || record.key === "origin" || Array.isArray(record.keys) && record.keys.includes("origin"))) return true;
		if (Array.isArray(record.issues)) for (const issue of record.issues) {
			if (!issue || typeof issue !== "object") continue;
			const item = issue;
			if (item.code === "unrecognized_keys" && Array.isArray(item.keys) && item.keys.includes("origin")) return true;
			if (Array.isArray(item.path) && item.path[item.path.length - 1] === "origin" && (item.code === "invalid_type" || item.code === "invalid_enum_value" || item.code === "invalid_literal" || item.code === "unrecognized_keys")) return true;
		}
	}
	const msg = error instanceof Error ? error.message : String(error);
	return /unrecognized\s+key(?:s)?\b[^.\n]*['"`]?origin['"`]?/i.test(msg) || /unknown\s+(?:meta\s+)?(?:key|field|property|option|parameter)\s*[:=]?\s*['"`]?origin['"`]?/i.test(msg) || /unexpected\s+(?:meta\s+)?(?:key|field|property|option)\s*[:=]?\s*['"`]?origin['"`]?/i.test(msg) || /unsupported\s+(?:session\s+|meta\s+)?(?:key|field|property|option)?\s*['"`]?(?:meta\.)?origin['"`]?/i.test(msg) || /['"`](?:meta\.)?origin['"`]\s+(?:is\s+)?(?:not\s+(?:supported|allowed|recognized|valid)|unsupported|unknown|unexpected)/i.test(msg) || /invalid\s+(?:meta\.)?origin\b/i.test(msg);
}
/**
* Best-effort check for whether `sessionId` was already created in memory or
* persistence before a failed `ctx.agents.create` threw, so a compatibility
* retry never creates a duplicate session.
*/
async function sessionAlreadyExists(ctx, sessionId) {
	try {
		if (ctx.agents?.get?.(sessionId)) return true;
	} catch {}
	try {
		if (ctx.sessions?.get?.(sessionId)) return true;
	} catch {}
	const persistence = ctx.sessionPersistence;
	if (!persistence) return false;
	if (typeof persistence.stat === "function") try {
		return Boolean(await persistence.stat(sessionId));
	} catch {
		return false;
	}
	if (typeof persistence.open === "function") try {
		const h = await persistence.open(sessionId, "read");
		try {
			await h.close();
		} catch {}
		return true;
	} catch {
		return false;
	}
	return false;
}
/**
* Call `ctx.agents.create` with `meta.origin = 'side'`, retrying ONCE without
* `origin` ONLY when the host specifically rejects the `origin` meta field AND
* the session was not already partially created.
*/
async function createAgentWithSideOrigin(ctx, createOptions, logger, kind) {
	try {
		return await ctx.agents.create(createOptions);
	} catch (error) {
		const meta = createOptions.meta;
		const sessionId = String(createOptions.sessionId ?? "");
		if (!meta || !("origin" in meta) || !isUnsupportedOriginError(error)) throw error;
		if (sessionId && await sessionAlreadyExists(ctx, sessionId)) {
			logger.warn(`supermemory: ${kind} ${sessionId} already exists after origin error; skipping duplicate create retry`);
			throw error;
		}
		logger.warn(`supermemory: host rejected meta.origin for ${kind} ${sessionId || "(new)"}; retrying without origin (${String(error).slice(0, 160)})`);
		const { origin: _dropped, ...restMeta } = meta;
		return await ctx.agents.create({
			...createOptions,
			meta: restMeta
		});
	}
}
/** Fork a seeded child from the parent's last completed-turn prefix (§1.3). */
async function forkFromParent(ctx, store, parentSessionId, cwd, route, composition, capabilities, logger) {
	try {
		const parent = ctx.agents.get(parentSessionId);
		if (!parent) return void 0;
		const boundary = ctx.agents.turnBoundaryOf(parent.session);
		if (boundary.openTurnStartSeq === null || boundary.openTurnStartSeq === void 0) {
			logger.warn(`supermemory: fork skipped — parent ${parentSessionId} has no closed-turn boundary`);
			return;
		}
		const cut = boundary.openTurnStartSeq;
		const handle = await ctx.sessionPersistence.open(parentSessionId, "read");
		const { events } = await handle.read(0, cut);
		await handle.close();
		const sessionId = newId("fork");
		const created = await createAgentWithSideOrigin(ctx, {
			sessionId,
			seed: events,
			inheritedEventCount: cut,
			meta: {
				cwd,
				origin: "side",
				isSeeded: true,
				parentSession: parentSessionId,
				...composition.presetId ? { agentPreset: composition.presetId } : {}
			},
			setup: compositionSetup(ctx, composition, logger, capabilities),
			...route ? { agentOptions: { ...route } } : {}
		}, logger, "fork");
		const ensured = ensureAgentModel({
			ctx,
			store
		}, {
			agent: created.agent,
			kind: "branch",
			cwd,
			...route ? { explicit: route } : {}
		});
		if (!ensured.ok) {
			logger.warn("supermemory: fork " + sessionId + " has no usable model: " + String(ensured.message));
			return;
		}
		const branch = {
			agent: created.agent,
			dispose: () => created.dispose()
		};
		branchHandles.set(sessionId, branch);
		return {
			sessionId,
			handle: branch
		};
	} catch (error) {
		logger.warn(`supermemory: fork from ${parentSessionId} failed (non-compatibility error; degrading to fresh branch): ${String(error).slice(0, 200)}`);
		return;
	}
}
/** Release idle branch handles (decision D5: never before outbox is empty). */
function releasableBranches(store, now, idleReleaseMs) {
	const out = [];
	const dispatchBranch = /* @__PURE__ */ new Map();
	for (const [dispatchId, record] of store.dispatches.entries()) if (record.branchSessionId) dispatchBranch.set(dispatchId, record.branchSessionId);
	const blocked = /* @__PURE__ */ new Set();
	for (const [deliveryId, item] of store.outbox.entries()) {
		if (item.status !== "pending" && item.status !== "relayed") continue;
		const branch = item.dispatchId ? dispatchBranch.get(item.dispatchId) : void 0;
		if (branch) blocked.add(branch);
	}
	for (const [sessionId] of branchHandles) {
		if (blocked.has(sessionId)) continue;
		const member = findMember(store, sessionId);
		if (!member) continue;
		if (now - member.lastActiveAt < idleReleaseMs) continue;
		out.push(sessionId);
	}
	return out;
}
/**
* E: 保留分支会话——空闲分支只释放插件侧 handle（从 branchHandles 摘除），
* 绝不调用 handle.dispose()：宿主语义是停 loop、关闭写句柄、注销 agent，而分支
* 会话的持久日志与可恢复性必须留下（acquireBranch 的 live→resume 路径随时续接，
* memory_resume 也依赖它继续被中断的任务）。判定沿用 releasableBranches
* （D5：有未交付 outbox 的分支不释放）。
*/
function detachIdleBranches(store, now, idleReleaseMs, logger) {
	const detached = [];
	for (const sessionId of releasableBranches(store, now, idleReleaseMs)) if (branchHandles.delete(sessionId)) {
		detached.push(sessionId);
		logger.info(`supermemory: detached idle branch ${sessionId.slice(0, 13)}（会话保留，可续接）`);
	}
	return detached;
}
function findMember(store, sessionId) {
	for (const [, topicSet] of store.topicsets.entries()) {
		const member = topicSet.members.find((m) => m.sessionId === sessionId);
		if (member) return member;
	}
}
// src/resume.ts
/**
* turnEndReason 中「被外力打断」的签名（区别于 max-tokens / dispatch-error 等
* 自主失败）：分支终态 aborted（重载/禁用杀掉在途 turn）、branch-died（重启后
* 分支消失）、中断巡检的 silent/重载/卸载/退出 文案。
*/
const CUT_OFF_REASON = /abort|branch-died|interrupt|silent|重载|卸载|退出/i;
/** True when a dispatch was cut off by an interruption (not an honest failure). */
function isCutOffDispatch(record) {
	if (record.failureIgnoredAt) return false;
	if (record.status === "interrupted") return true;
	if (record.status === "failed") return CUT_OFF_REASON.test(record.turnEndReason ?? "");
	return false;
}
/**
* Whether a resume successor actually replaced the original interruption.
*
* A still-running, delivered, or itself-cut-off successor owns the work now
* (a cut-off successor appears in the list with its own `resumeOf` row). An
* honest failure of the resume itself — `resume-wake-failed`, a dispatch error,
* max-tokens — is NOT a takeover: the original must stay actionable so the user
* can retry it instead of the task silently disappearing from the list.
*/
function successorSupersedes(next) {
	if (!next) return false;
	if (isOpenDispatch(next)) return true;
	if (next.status === "delivered") return true;
	return isCutOffDispatch(next);
}
/** 已完成部分摘要：从中断回执（outbox dlv-<dispatchId>）里摘出。 */
function partialOfOutbox(store, dispatchId) {
	const payload = store.outbox.get("dlv-" + dispatchId)?.payload ?? "";
	const at = payload.indexOf("已完成部分：");
	if (at < 0) return "";
	return (payload.slice(at + 6).split("\n")[0] ?? "").trim();
}
/** 分支视角（成员标题 → 任务摘要）。 */
function viewOf(store, dispatchId, record) {
	const topicSet = record.topicSetId ? store.topicsets.get(record.topicSetId) : void 0;
	const member = topicSet?.members.find((row) => row.sessionId === record.branchSessionId);
	const view = {
		dispatchId,
		task: record.task,
		branchSessionId: record.branchSessionId,
		branchTitle: (member?.title ?? "").trim() || taskExcerpt(record.task, 20),
		hubSessionId: record.hubSessionId,
		status: record.status,
		interruptedAt: record.lastActivityAt ?? record.updatedAt,
		partial: partialOfOutbox(store, dispatchId)
	};
	if (record.topicSetId) view.topicSetId = record.topicSetId;
	if (topicSet) view.topicSetTitle = topicSet.title;
	if (record.groupId) view.groupId = record.groupId;
	if (record.resumeOf) view.resumeOf = record.resumeOf;
	return view;
}
/**
* 扫描台账，列出被中断且未终态完成的派发（需求：恢复后自动检查）。
*
* 收录两类「可证明被打断」的行：status=interrupted（静默巡检/dispose 兜底标记），
* 以及 failed 且终态原因是打断签名（重载杀掉在途 turn → aborted、重启后分支消失
* → branch-died）。已交付、自主失败（max-tokens/派发异常）与已被续跑接替的行
* 都不出现——它们不是待决项。续跑接替的判定不能只看「续跑仍在途」：续跑完成
* （delivered）后原派发必须一直保持隐藏，否则清单和中断提醒会永远重复列出它。
* 同时扫描两个方向（原派发的 resumedBy、后继的 resumeOf），历史数据即使只写了
* 单边关联也能被正确过滤，无需迁移。
*/
function listInterruptedDispatches(store, options = {}) {
	const superseded = /* @__PURE__ */ new Set();
	for (const [, candidate] of store.dispatches.entries()) if (candidate.resumeOf && successorSupersedes(candidate)) superseded.add(candidate.resumeOf);
	const out = [];
	for (const [dispatchId, record] of store.dispatches.entries()) {
		if (!record.branchSessionId) continue;
		if (!isCutOffDispatch(record)) continue;
		const topicSet = record.topicSetId ? store.topicsets.get(record.topicSetId) : void 0;
		if (options.workspaceKey && topicSet?.workspaceKey !== options.workspaceKey) continue;
		if (record.resumedBy && successorSupersedes(store.dispatches.get(record.resumedBy))) continue;
		if (superseded.has(dispatchId)) continue;
		out.push(viewOf(store, dispatchId, record));
	}
	out.sort((a, b) => b.interruptedAt - a.interruptedAt);
	return out;
}
/** 清单的用户可读文本（工具 message / 命令输出共用）。 */
function renderInterruptedList(views, now = Date.now()) {
	if (views.length === 0) return "没有被中断的任务。";
	const lines = ["被中断的任务清单（" + views.length + "，分支会话已保留，可选择继续）："];
	views.forEach((view, index) => {
		lines.push(index + 1 + ". " + view.dispatchId + " · 话题集「" + (view.topicSetTitle ?? "（未命名）") + "」 · 任务：" + taskExcerpt(view.task, 40) + " · 分支 " + view.branchSessionId + "（" + view.branchTitle + "） · 中断于 " + relativeAgo(view.interruptedAt, now) + (view.groupId ? " · 原属并行组 " + view.groupId : "") + (view.resumeOf ? " · 续跑自 " + view.resumeOf : ""));
		if (view.partial) lines.push("   已完成部分：" + clipMarked(view.partial, 160));
	});
	lines.push("用 memory_resume 带 dispatchId 续跑（可多选），或 /memory resume <dispatchId>。");
	return lines.join("\n");
}
/** Process-cached createUserMessage (loaded through the host anchor). */
let sharedFactory;
async function messageFactory$1() {
	if (!sharedFactory) sharedFactory = (await loadHostModule("@deepseek-ai/dsh-llm")).createUserMessage;
	return sharedFactory;
}
/** Read one session's durable log range through the persistence seam. */
async function coldRead(ctx, sessionId, afterSeq) {
	const handle = await ctx.sessionPersistence.open(sessionId, "read");
	try {
		const { events } = await handle.read(afterSeq + 1);
		return events;
	} finally {
		await handle.close();
	}
}
/** Last assistant text of a log range (the branch's freshest work-in-progress). */
function lastAssistantText(events) {
	let text = "";
	for (const event of events) {
		if (event.type !== "assistant/message") continue;
		const block = (event.data.message?.content ?? []).map((part) => part.type === "text" ? String(part.text ?? "") : "").filter(Boolean).join("\n").trim();
		if (block) text = block;
	}
	return text;
}
/**
* 续跑消息里的「已完成部分」：优先冷读分支日志（最新），失败时退回中断回执摘要。
*/
async function partialOfBranch(deps, dispatchId, record) {
	if (deps.ctx.sessionPersistence && record.branchSessionId) try {
		const text = lastAssistantText(await coldRead(deps.ctx, record.branchSessionId, record.startSeq));
		if (text) return text.length > 1500 ? text.slice(0, 1500) + "…" : text;
	} catch {}
	return partialOfOutbox(deps.store, dispatchId);
}
/** The wake message of a same-session continuation. */
function resumeMessage(originalId, record, partial, hubSessionId, extra = {}) {
	const group = record.groupId ? "\n原任务来自并行组 " + record.groupId + "（组汇总已另行交付），本次为单独续跑。" : "";
	const hub = hubSessionId ? "\n中枢会话：" + hubSessionId + "（完成后结果经既有 relay 通道送回该会话）。" : "";
	return "[supermemory-resume " + originalId + "]\n本消息是被中断任务的续跑（原派发 " + originalId + "，原分支 " + record.branchSessionId + "）。" + group + hub + (extra.routeNote ? "\n" + extra.routeNote : "") + "\n原始任务：" + record.task + (extra.failureContext ? "\n" + extra.failureContext : "") + "\n已完成部分：" + (partial || "（无记录）") + "\n请先核对以上已完成部分与分支日志中已有的工作，再继续未完成的事项；不要从头重复已完成的工作。\n遇到分歧按最合理解释执行；需要用户裁决时用 memory_raise_question 上交中枢，不要直接向用户提问。";
}
/** R61: the failed attempt's real error, carried into the continuation. */
function renderFailureContext(record) {
	const lines = [];
	if (record.errorStage) lines.push("- 失败阶段：" + stageLabel(record.errorStage));
	if (record.errorCategory) lines.push("- 错误类别：" + categoryLabel(record.errorCategory));
	if (record.errorCode) lines.push("- 错误码：" + record.errorCode);
	if (record.errorMessage) lines.push("- 错误消息：" + record.errorMessage);
	if (record.errorProvider || record.errorModel) lines.push("- 失败模型：" + (record.errorProvider || "?") + "/" + (record.errorModel || "?") + (record.reasoningEffort ? "（思考强度 " + record.reasoningEffort + "）" : ""));
	if (record.errorRetryable !== void 0) lines.push("- 可重试：" + (record.errorRetryable ? "是" : "否"));
	if (lines.length === 0) return "";
	return ["上次失败上下文（继续前先核对已完成部分与分支日志；不要重复已发生的副作用；若同一错误再次出现，停止并回中枢，不要自行换模型/重试）：", ...lines].join("\n");
}
/** The re-dispatched task text (original task + continuation context). */
function redispatchTask(record, originalId, partial, routeNote = "") {
	const group = record.groupId ? "（原任务来自并行组 " + record.groupId + "，组汇总已另行交付）" : "";
	return record.task + "\n\n【续跑上下文" + group + "】本任务此前未完成（原派发 " + originalId + "，原分支 " + record.branchSessionId + "；分支会话已保留但无法续接）。" + (routeNote ? "\n" + routeNote : "") + (renderFailureContext(record) ? "\n" + renderFailureContext(record) : "") + "\n已完成部分：" + (partial || "（无记录）") + "。请先核对已完成部分再继续未完成的工作，不要从头重复。遇到分歧按最合理解释执行；需要用户裁决时用 memory_raise_question 上交中枢，不要直接向用户提问。";
}
/** 台账双向关联：新派发 resumeOf=原派发，原派发 resumedBy=新派发。 */
async function linkResume(store, originalId, newDispatchId) {
	const now = Date.now();
	if (store.dispatches.get(newDispatchId)) await store.dispatches.update(newDispatchId, (row) => ({
		...row,
		resumeOf: originalId,
		updatedAt: now
	}));
	await store.dispatches.update(originalId, (row) => ({
		...row,
		resumedBy: newDispatchId,
		updatedAt: now
	}));
}
/**
* 续跑一个被中断的派发（需求：由用户决定哪些任务需要继续）。
*
* 顺序：优先续接被保留的分支会话（live handle → agents.get → agents.resume），
* 续投「原始任务 + 已完成部分」；三条路都拿不到会话时才带同样上下文重派发到
* 新分支。任何路径都会产生一个新派发行并通过 resumeOf/resumedBy 关联原派发，
* 续跑完成后由既有 relay 通道把结果送回调用方（中枢）会话。
*/
async function resumeDispatch(deps, dispatchId, options = {}) {
	const { ctx, store, logger } = deps;
	const record = store.dispatches.get(dispatchId);
	if (!record) return {
		status: "error",
		dispatchId,
		message: "派发 " + dispatchId + " 不存在。"
	};
	if (!record.branchSessionId) return {
		status: "error",
		dispatchId,
		message: "派发 " + dispatchId + " 没有分支会话记录（派发即失败），无需续跑。"
	};
	if (record.status === "delivered") return {
		status: "error",
		dispatchId,
		message: "派发 " + dispatchId + " 已交付，无需续跑。"
	};
	if (!isCutOffDispatch(record)) {
		if (isOpenDispatch(record)) return {
			status: "error",
			dispatchId,
			message: "派发 " + dispatchId + " 仍在进行中（" + record.status + "），无需续跑；若确认分支已死，等待中断巡检（默认 15 分钟）标记后再续跑。"
		};
		if (record.status === "failed" && options.acceptFailure === true) {
			if (isDeterministicCategory(record.errorCategory) && !options.model) return {
				status: "error",
				dispatchId,
				message: "该失败是确定性模型/额度错误（" + categoryLabel(record.errorCategory ?? "unknown") + "），不能原模型重试：请先把用户裁决的 provider/model（可选 reasoningEffort）传给 memory_resume 的 model 参数。"
			};
			if (!options.model && options.retrySameModel !== true) return {
				status: "error",
				dispatchId,
				message: "继续一个自主失败的派发需要显式选择：传 model（修改模型后继续）或 retrySameModel=true（仅适合可重试错误）。"
			};
			if (options.model && options.retrySameModel === true) return {
				status: "error",
				dispatchId,
				message: "model 与 retrySameModel 只能二选一。"
			};
			if (!options.model && record.errorRetryable !== true && record.errorCategory) return {
				status: "error",
				dispatchId,
				message: "该错误被判定为不可重试（" + categoryLabel(record.errorCategory ?? "unknown") + "）：请修改模型后继续，或停止。"
			};
		} else return {
			status: "error",
			dispatchId,
			message: "派发 " + dispatchId + "（" + record.status + "）不是被中断的任务。"
		};
	}
	if (record.resumedBy) {
		const next = store.dispatches.get(record.resumedBy);
		if (next && successorSupersedes(next)) return {
			status: "error",
			dispatchId,
			message: "该任务已有续跑" + (isOpenDispatch(next) ? "在进行" : "接替") + "（" + record.resumedBy + "）。"
		};
	}
	const hubSessionId = String(options.exec?.agent?.id ?? record.hubSessionId);
	if (!hubSessionId) return {
		status: "error",
		dispatchId,
		message: "无法确定中枢会话（续跑结果无处回送）。"
	};
	const capabilities = resolveCapabilities(options.capabilities);
	const partial = await partialOfBranch(deps, dispatchId, record);
	if (options.model) {
		const applied = await applyModelSelection({
			ctx,
			store,
			logger
		}, {
			branchSessionId: record.branchSessionId,
			...record.topicSetId ? { topicSetId: record.topicSetId } : {}
		}, options.model);
		if (applied.error) return {
			status: "error",
			dispatchId,
			message: applied.error
		};
		const decided = openModelQuestionIdsOfDispatch(store, dispatchId);
		if (decided.length > 0) await resolveQuestions(store, decided, "已改用 " + options.model.provider + "/" + options.model.model + (options.model.reasoningEffort ? "（思考强度 " + options.model.reasoningEffort + "）" : "") + " 继续原分支。");
	}
	const failureContext = renderFailureContext(record);
	const routeNote = options.model ? "本次已切换到 " + options.model.provider + "/" + options.model.model + (options.model.reasoningEffort ? "（思考强度 " + options.model.reasoningEffort + "）" : "（思考强度：模型默认）") : "";
	let agent = branchHandles.get(record.branchSessionId)?.agent ?? ctx.agents.get(record.branchSessionId);
	if (!agent) try {
		const composition = hubComposition(ctx, options.exec?.agent);
		const resumed = await ctx.agents.resume({
			resumeSessionId: record.branchSessionId,
			...options.model ? { agentOptions: { ...options.model } } : {},
			setup: compositionSetup(ctx, composition, logger, capabilities)
		});
		agent = resumed.agent;
		branchHandles.set(record.branchSessionId, {
			agent: resumed.agent,
			dispose: () => resumed.dispose()
		});
		logger.info("supermemory: resume " + dispatchId + ": reconnected preserved branch " + record.branchSessionId.slice(0, 20));
	} catch (error) {
		logger.warn("supermemory: resume " + dispatchId + ": branch " + record.branchSessionId.slice(0, 13) + " unrecoverable (" + String(error).slice(0, 140) + "); re-dispatching");
	}
	if (agent) {
		if (options.model) try {
			agent.model.select(options.model);
		} catch {}
		const ownerSet = record.topicSetId ? store.topicsets.get(record.topicSetId) : void 0;
		const memberRow = ownerSet?.members.find((row) => row.sessionId === record.branchSessionId);
		const memberModel = memberRow?.model ? parseMemberModel(memberRow.model, memberRow.reasoningEffort) : void 0;
		const guarded = ensureAgentModel({
			ctx,
			store
		}, {
			agent,
			kind: "branch",
			...agentCwdOf(agent) ? { cwd: agentCwdOf(agent) } : {},
			...ownerSet?.defaultModel ? { topicSetDefault: ownerSet.defaultModel } : {},
			...memberModel ? { memberOverride: memberModel } : {},
			...options.model ? { explicit: options.model } : {}
		});
		if (!guarded.ok) return {
			status: "error",
			dispatchId,
			message: guarded.message ?? noModelMessage("branch", "续跑该分支")
		};
		const newDispatchId = newId("dsp");
		const now = Date.now();
		const seqBefore = ctx.sessions.get(record.branchSessionId)?.seq ?? 0;
		await store.dispatches.put(newDispatchId, {
			topicSetId: record.topicSetId,
			branchSessionId: record.branchSessionId,
			task: record.task,
			hubSessionId,
			startSeq: seqBefore,
			status: "dispatched",
			resumeOf: dispatchId,
			capability: record.capability || capabilities.profile,
			...options.model ? { model: options.model.provider + "/" + options.model.model } : {},
			...options.model?.reasoningEffort ? { reasoningEffort: options.model.reasoningEffort } : {},
			title: record.title || branchTitleFor(record.task),
			tags: record.tags && record.tags.length > 0 ? [...record.tags] : branchTagsFor({
				topicTags: record.topicSetId ? store.topicsets.get(record.topicSetId)?.keywords : void 0,
				task: record.task,
				capability: capabilities.profile
			}),
			createdAt: now,
			updatedAt: now
		});
		await store.dispatches.update(dispatchId, (row) => ({
			...row,
			resumedBy: newDispatchId,
			updatedAt: now
		}));
		if (record.topicSetId) try {
			await updateMember(store, record.topicSetId, record.branchSessionId, { status: "live" });
		} catch {}
		try {
			const factory = options.createMessage ?? await messageFactory$1();
			const hubTitle = sessionTitleOf(ctx, store, hubSessionId);
			const topicSetTitle = record.topicSetId ? store.topicsets.get(record.topicSetId)?.title ?? "" : "";
			agent.followup(factory({
				content: [{
					type: "text",
					text: resumeMessage(dispatchId, record, partial, hubSessionId, {
						failureContext,
						routeNote
					})
				}],
				source: dispatchSource({
					fromSessionId: hubSessionId,
					...hubTitle ? { fromTitle: hubTitle } : {},
					task: record.task,
					...topicSetTitle ? { topicSetTitle } : {},
					capability: capabilities.profile,
					dispatchId: newDispatchId,
					status: "dispatched"
				})
			}));
			if ((ctx.sessions.get(record.branchSessionId)?.seq ?? seqBefore) > seqBefore) await store.dispatches.update(newDispatchId, (row) => ({
				...row,
				startSeq: seqBefore,
				updatedAt: Date.now()
			}));
			logger.info("supermemory: resume " + dispatchId + " → " + newDispatchId + " (continued on " + record.branchSessionId.slice(0, 13) + ")");
			return {
				status: "resumed",
				dispatchId,
				mode: "continued",
				newDispatchId,
				branchSessionId: record.branchSessionId,
				message: "已续接被保留的分支 " + record.branchSessionId + " 继续任务（新派发 " + newDispatchId + "）；完成后结果会主动送回本会话。"
			};
		} catch (error) {
			await store.dispatches.update(newDispatchId, (row) => ({
				...row,
				status: "failed",
				turnEndReason: "resume-wake-failed",
				updatedAt: Date.now()
			}));
			logger.warn("supermemory: resume " + dispatchId + " followup threw: " + String(error).slice(0, 200));
			return {
				status: "error",
				dispatchId,
				newDispatchId,
				message: "分支唤醒失败：" + String(error).slice(0, 200)
			};
		}
	}
	const redispatch = options.redispatch ?? ((task, model) => runDispatch({
		ctx,
		store,
		logger
	}, {
		...record.topicSetId ? { topicSetId: record.topicSetId } : {},
		task,
		mode: "new",
		capabilities: options.capabilities,
		...model ? { model } : {},
		bypassModelBlock: true
	}, options.exec ?? {}));
	try {
		const result = await redispatch(redispatchTask(record, dispatchId, partial, routeNote), options.model);
		if (result.status !== "dispatched" || !result.dispatchId) return {
			status: "error",
			dispatchId,
			message: "重派发失败：" + (result.message ?? "未知原因")
		};
		await linkResume(store, dispatchId, result.dispatchId);
		logger.info("supermemory: resume " + dispatchId + " → " + result.dispatchId + " (re-dispatched to a fresh branch)");
		return {
			status: "resumed",
			dispatchId,
			mode: "redispatched",
			newDispatchId: result.dispatchId,
			...result.branchSessionId ? { branchSessionId: result.branchSessionId } : {},
			message: "原分支无法恢复，已带「原始任务 + 已完成部分」上下文重派发到新分支（新派发 " + result.dispatchId + "）；完成后结果会主动送回本会话。"
		};
	} catch (error) {
		logger.warn("supermemory: resume " + dispatchId + " re-dispatch threw: " + String(error).slice(0, 200));
		return {
			status: "error",
			dispatchId,
			message: "重派发异常：" + String(error).slice(0, 200)
		};
	}
}
/**
* 一批中断公告的稳定短键（同一批派发集合 → 同一键）。
*
* 只用确定性字符串散列（FNV-1a，base36）：不引入 crypto 依赖，键长短固定，
* 足够把不同批次（新中断加入）区分开——它们的 outbox 行因此互不覆盖，
* hub 不在线时各自 pending 自愈。
*/
function noticeBatchKey(signature) {
	let hash = 2166136261;
	const text = String(signature ?? "");
	for (let index = 0; index < text.length; index += 1) {
		hash ^= text.charCodeAt(index);
		hash = Math.imul(hash, 16777619) >>> 0;
	}
	return hash.toString(36);
}
/**
* 启动/巡检时的中断清单主动触达（复用 observe 的 at-least-once relay 通道）。
*
* R42（relay 重复投递修复）：公告是**持久增量**——每条派发只在第一次进入清单时
* 被公告一次（`dispatches.interruptNoticedAt` 落库标记），重载后签名表清空、
* 清单刷新（新中断加入）都不会把已公告过的任务重新整批送来。旧的实现只有内存
* 签名去重：插件每次重载后同一批中断任务会被再送达一次（真实 ledger 里同一个
* hub 存在多条 dlv-resume-* 行，多条 pending 从未确认）。
*
* 幂等键按批次稳定：`dlv-resume-<hub>-<签名摘要>`。同一批（相同派发集合）重复
* 触发时键相同 → deliver 的持久守卫直接跳过；不同批（新中断加入）键不同 →
* 各自一行，hub 不在线时都可 pending 自愈，互不覆盖。
*/
async function notifyInterruptedDispatches(deps, options = {}) {
	const { ctx, store, logger } = deps;
	const now = options.now ?? Date.now();
	const pending = listInterruptedDispatches(store, { now }).filter((view) => !store.dispatches.get(view.dispatchId)?.interruptNoticedAt);
	const byHub = /* @__PURE__ */ new Map();
	for (const view of pending) {
		const bucket = byHub.get(view.hubSessionId) ?? [];
		bucket.push(view);
		byHub.set(view.hubSessionId, bucket);
	}
	let notified = 0;
	for (const [hubSessionId, rows] of byHub) {
		const signature = rows.map((row) => row.dispatchId + "@" + row.interruptedAt).join("|");
		if (options.state) {
			if (options.state.signatures.get(hubSessionId) === signature) continue;
			options.state.signatures.set(hubSessionId, signature);
		}
		const text = injectionTitle("notice") + " 检测到 " + rows.length + " 个被中断的任务（插件重载/关闭或 DSH 退出导致；分支会话已保留，可选择继续）：\n" + rows.map((row, index) => index + 1 + ". " + row.dispatchId + " · 话题集「" + (row.topicSetTitle ?? "（未命名）") + "」 · 任务：" + taskExcerpt(row.task, 40) + " · 分支 " + row.branchSessionId + " · 中断于 " + relativeAgo(row.interruptedAt, now) + (row.partial ? "\n   已完成部分：" + clipMarked(row.partial, 120) : "")).join("\n") + "\n\n用 memory_resume 查看并续跑（无参=清单；带 dispatchId=继续指定任务，可多选），或 /memory resume <dispatchId>。";
		try {
			await deliverRelay(deps, {
				deliveryId: "dlv-resume-" + hubSessionId + "-" + noticeBatchKey(signature),
				dispatchId: rows[0].dispatchId,
				hubSessionId,
				text,
				fromKind: "system",
				fromTitle: "SuperMemory 中断巡检"
			});
			notified += 1;
			const stampedAt = Date.now();
			for (const row of rows) try {
				await store.dispatches.update(row.dispatchId, (r) => r.interruptNoticedAt ? r : {
					...r,
					interruptNoticedAt: stampedAt
				});
			} catch {}
			logger.info("supermemory: interrupted notice sent for hub " + hubSessionId.slice(0, 13) + " (" + rows.length + " task(s))");
		} catch (error) {
			logger.warn("supermemory: interrupted notice for " + hubSessionId.slice(0, 13) + " failed: " + String(error).slice(0, 160));
		}
	}
	return notified;
}
/** The meta-table row key of the new migration marker. */
const MARKER_KEY = "session-titles";
/** Bound on scanned candidates (a diagnostics pass, not an archive walk). */
const CANDIDATE_LIMIT = 300;
function serviceOf(ctx, name) {
	if (!ctx) return void 0;
	try {
		return ctx.get?.(name);
	} catch {
		return;
	}
}
/** The persisted marker, or undefined when the pass never ran. */
function sessionTitlesMarker(store) {
	if (!store) return void 0;
	try {
		return store.meta?.get?.(MARKER_KEY);
	} catch {
		return;
	}
}
/**
* Remove one id from the pending set after a successful live write (called by
* the reconcile/first-event path). Content-idempotent; a missing marker is a
* no-op.
*/
async function settleSessionTitlePendingId(store, sessionId) {
	if (!store || !sessionId) return;
	const marker = sessionTitlesMarker(store);
	if (!marker) return;
	if (!(marker.sessionTitlesPendingIds ?? []).includes(sessionId)) return;
	const pending = (marker.sessionTitlesPendingIds ?? []).filter((id) => id !== sessionId);
	const processed = [.../* @__PURE__ */ new Set([...marker.sessionTitlesProcessedIds ?? [], sessionId])].slice(-500);
	try {
		await store.meta.put(MARKER_KEY, {
			...marker,
			sessionTitlesMigratedAt: Date.now(),
			sessionTitlesProcessedIds: processed,
			sessionTitlesPendingIds: pending.slice(-500)
		});
	} catch {}
}
/** All topic-set titles (prefix stripping evidence for durable titles). */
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
/** Strip a known topic-set prefix from one title. */
function stripTopicPrefix(title, topicTitles) {
	const value = String(title ?? "").trim();
	for (const topic of topicTitles) {
		const prefix = String(topic ?? "").trim() + " · ";
		if (prefix.length > 3 && value.startsWith(prefix)) return value.slice(prefix.length).trim();
	}
	return value;
}
/**
* Normalize the DURABLE copies (dispatch rows + fork member titles) to the
* direct-description + 80-byte rule. Content-idempotent; hub mirrors are NOT
* touched here — the hub rules below own that string.
*/
async function normalizeDurableTitles(store, topicTitles) {
	if (!store) return 0;
	let cleaned = 0;
	const cleanOnce = (title) => {
		const raw = String(title ?? "").trim();
		if (!raw) return void 0;
		const next = clipTitleBytes(stripLeadingDescription(cleanTitleText(stripTopicPrefix(raw, topicTitles))));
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
	return cleaned;
}
/** Live workspace key of one session (header cwd), when readable. */
function liveWorkspaceKey(ctx, sessionId) {
	try {
		const cwd = ctx.sessions?.get?.(sessionId)?.header?.cwd;
		return typeof cwd === "string" && cwd ? workspaceKeyOf(cwd) : "";
	} catch {
		return "";
	}
}
/** Every session the plugin ever named, with its durable mirror title. */
function candidatesOf(store) {
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	if (!store) return out;
	try {
		for (const [, row] of store.hubs.entries()) {
			const sessionId = String(row.sessionId ?? "");
			if (!sessionId || seen.has(sessionId) || out.length >= CANDIDATE_LIMIT) continue;
			if (isPluginBranchId(sessionId)) continue;
			seen.add(sessionId);
			out.push({
				sessionId,
				workspaceKey: String(row.workspaceKey ?? ""),
				mirrorTitle: String(row.title ?? "")
			});
		}
	} catch {}
	return out;
}
/**
* Batch host titles (live snapshot preferred, cold titles from the query seam).
* A missing/rejected observation stays UNKNOWN (undefined) — the pass never
* renames a session whose current title cannot be read.
*/
async function readTitles(ctx, sessionIds) {
	const titles = /* @__PURE__ */ new Map();
	const query = serviceOf(ctx, "sessionQuery");
	if (query && typeof query.readTitleSnapshots === "function") try {
		const observations = await query.readTitleSnapshots(sessionIds);
		for (const observation of observations) {
			if (!observation || observation.status !== "fulfilled") continue;
			const id = String(observation.sessionId ?? "");
			const title = observation.value?.title?.title;
			if (!id || typeof title !== "string") continue;
			titles.set(id, title.trim());
		}
	} catch {}
	for (const sessionId of sessionIds) {
		if (titles.has(sessionId)) continue;
		const live = readHostTitle(ctx, sessionId)?.title;
		if (live) titles.set(sessionId, live.trim());
	}
	return titles;
}
/** A mirror title usable as a topic (topic-bearing, non-legacy). */
function usableMirror(title, workspaceKey) {
	const value = String(title ?? "").trim();
	if (!value) return false;
	if (isNeutralTitle(value, workspaceKey) || isLegacyTitle(value)) return false;
	return true;
}
/**
* Run the migration pass.
*
* @param deps - host context + store + logger (the gate owns every host write).
* @param options - dryRun returns the mapping without writing; ignoreMarker
*   forces a full scan (manual re-run / tests).
*/
async function migrateSessionTitles(deps, options = {}) {
	const { store } = deps;
	const empty = {
		status: "applied",
		scanned: 0,
		adopted: 0,
		renamed: 0,
		deferred: 0,
		skipped: 0,
		cleaned: 0,
		processed: 0,
		pending: 0,
		plan: []
	};
	if (!store) return {
		...empty,
		status: "no-store"
	};
	const marker = sessionTitlesMarker(store);
	const known = !options.ignoreMarker && (marker?.sessionTitlesMigrationVersion ?? 0) >= 1;
	const processed = new Set(marker?.sessionTitlesProcessedIds ?? []);
	const pending = new Set(marker?.sessionTitlesPendingIds ?? []);
	const candidates = candidatesOf(store);
	const byId = new Map(candidates.map((candidate) => [candidate.sessionId, candidate]));
	if (known && pending.size === 0) return {
		...empty,
		status: "already-done"
	};
	const scanIds = known ? [...pending].filter((id) => byId.has(id)) : candidates.map((candidate) => candidate.sessionId).filter((id) => options.ignoreMarker || !processed.has(id));
	if (known) {
		for (const id of [...pending]) if (!byId.has(id)) pending.delete(id);
	}
	if (scanIds.length === 0) {
		if (!options.dryRun) await writeMarker(store, marker, {
			processed,
			pending,
			cleaned: 0,
			counts: {
				migrated: 0,
				adopted: 0,
				deferred: 0,
				skipped: 0
			}
		});
		return {
			...empty,
			status: "applied",
			processed: processed.size,
			pending: pending.size
		};
	}
	const titles = await readTitles(deps.ctx, scanIds);
	const topicTitles = topicTitlesOf(store);
	const cleaned = options.dryRun || known ? 0 : await normalizeDurableTitles(store, topicTitles);
	const result = {
		...empty,
		scanned: scanIds.length,
		cleaned
	};
	const plan = result.plan;
	for (const sessionId of scanIds) {
		const candidate = byId.get(sessionId);
		if (!candidate) continue;
		const workspaceKey = candidate.workspaceKey || liveWorkspaceKey(deps.ctx, sessionId);
		const hostTitle = titles.get(sessionId);
		const live = isSessionLive(deps.ctx, sessionId);
		const mirrorTitle = candidate.mirrorTitle;
		const base = {
			sessionId,
			kind: "hub",
			workspaceKey,
			hostTitle: hostTitle ?? "",
			mirrorTitle,
			live
		};
		const row = titleRow(store, sessionId);
		if (row?.state === "user-locked") {
			result.skipped += 1;
			processed.add(sessionId);
			pending.delete(sessionId);
			plan.push({
				...base,
				desiredTitle: row.desiredTitle,
				action: "locked",
				reason: row.lockedReason || "user-locked"
			});
			continue;
		}
		if (hostTitle === void 0) {
			result.skipped += 1;
			processed.add(sessionId);
			pending.delete(sessionId);
			plan.push({
				...base,
				desiredTitle: row?.desiredTitle ?? "",
				action: "unknown",
				reason: "host-title-unreadable"
			});
			continue;
		}
		if (!isNeutralTitle(hostTitle, workspaceKey) && !isLegacyTitle(hostTitle)) {
			result.adopted += 1;
			processed.add(sessionId);
			pending.delete(sessionId);
			plan.push({
				...base,
				desiredTitle: hostTitle,
				action: "adopt",
				reason: "host-title-topic-bearing"
			});
			if (!options.dryRun) {
				await ensureTitleRow(store, {
					sessionId,
					workspaceKey,
					kind: "hub",
					source: "migration"
				});
				await patchTitleRow(store, sessionId, {
					state: "named",
					kind: "hub",
					...workspaceKey ? { workspaceKey } : {},
					desiredTitle: hostTitle,
					autoTitle: hostTitle,
					desiredFull: hostTitle,
					lastWrittenTitle: hostTitle,
					lastTitleSeq: readHostTitle(deps.ctx, sessionId)?.seq,
					source: "migration",
					lockedReason: "",
					attempts: 0,
					lastError: ""
				});
				await mirrorHubTitle(store, sessionId, hostTitle, workspaceKey);
			}
			continue;
		}
		const mirrorTopic = usableMirror(mirrorTitle, workspaceKey);
		const desiredTitle = mirrorTopic ? composeRecordedHubTitle(workspaceKey, mirrorTitle) : composeHubTitle(workspaceKey, "");
		const desiredNeutral = isNeutralTitle(desiredTitle, workspaceKey);
		const action = live ? desiredNeutral ? "provisional" : "rename" : "deferred";
		plan.push({
			...base,
			desiredTitle,
			action,
			reason: mirrorTopic ? "neutral-host-mirror-topic" : "neutral-host-no-topic"
		});
		if (options.dryRun) continue;
		if (!live) {
			await ensureTitleRow(store, {
				sessionId,
				workspaceKey,
				kind: "hub",
				source: "migration"
			});
			await patchTitleRow(store, sessionId, {
				state: "deferred",
				kind: "hub",
				...workspaceKey ? { workspaceKey } : {},
				desiredTitle,
				autoTitle: desiredTitle,
				desiredFull: desiredTitle,
				topic: mirrorTopic ? String(mirrorTitle ?? "").trim() : "",
				source: "migration",
				lastError: "session-not-live"
			});
			if (!desiredNeutral) await mirrorHubTitle(store, sessionId, desiredTitle, workspaceKey);
			pending.add(sessionId);
			processed.add(sessionId);
			result.deferred += 1;
			continue;
		}
		const applied = await applySessionTitle(deps, {
			sessionId,
			kind: "hub",
			workspaceKey,
			explicitTitle: desiredTitle,
			source: "migration",
			force: true,
			defer: true
		});
		if (applied.outcome === "locked") {
			result.skipped += 1;
			processed.add(sessionId);
			pending.delete(sessionId);
			continue;
		}
		if (applied.outcome === "deferred" || applied.outcome === "none" || applied.outcome === "skipped") {
			pending.add(sessionId);
			processed.add(sessionId);
			result.deferred += 1;
			continue;
		}
		result.renamed += 1;
		processed.add(sessionId);
		pending.delete(sessionId);
	}
	if (!options.dryRun) await writeMarker(store, marker, {
		processed,
		pending,
		cleaned,
		counts: {
			migrated: result.renamed,
			adopted: result.adopted,
			deferred: result.deferred,
			skipped: result.skipped
		}
	});
	result.processed = processed.size;
	result.pending = pending.size;
	deps.logger.info("supermemory: session titles migrated — scanned " + result.scanned + ", adopted " + result.adopted + ", renamed " + result.renamed + ", deferred " + result.deferred + ", skipped " + result.skipped + ", cleaned " + result.cleaned + ", pending " + result.pending);
	return result;
}
/** Write the converged marker (always, even while pending is non-empty). */
async function writeMarker(store, previous, input) {
	try {
		await store.meta.put(MARKER_KEY, {
			...previous,
			sessionTitlesMigrationVersion: 1,
			sessionTitlesMigratedAt: Date.now(),
			sessionTitlesMigrated: input.counts.migrated ?? 0,
			sessionTitlesAdopted: input.counts.adopted ?? 0,
			sessionTitlesDeferred: input.counts.deferred ?? 0,
			sessionTitlesSkipped: input.counts.skipped ?? 0,
			sessionTitlesCleaned: input.cleaned,
			sessionTitlesProcessedIds: [...input.processed].slice(-500),
			sessionTitlesPendingIds: [...input.pending].slice(-500)
		});
	} catch {}
}
// src/session-title/reconcile.ts
/** How many rows one reconcile pass looks at (a runaway table must stay bounded). */
const RECONCILE_LIMIT = 300;
/**
* Reconcile ONE session. Returns undefined when there is nothing to do.
* The host write (if any) still goes through the SINGLE gate entry; this module
* only decides what the intent is.
*/
async function reconcileSessionTitle(deps, sessionId, options = {}) {
	const store = deps.store;
	if (!store || !sessionId) return void 0;
	const row = titleRow(store, sessionId);
	if (!row) return void 0;
	const workspace = row.workspaceKey;
	const live = isSessionLive(deps.ctx, sessionId);
	const host = readHostTitle(deps.ctx, sessionId);
	const hostTitle = host?.title ?? "";
	const desired = String(row.desiredTitle ?? "").trim();
	const hostNeutral = !hostTitle || isNeutralTitle(hostTitle, workspace);
	if (row.state === "user-locked") {
		if (host && !hostNeutral && hostTitle !== row.lastWrittenTitle && hostTitle !== row.desiredTitle) {
			await patchTitleRow(store, sessionId, {
				lastWrittenTitle: hostTitle,
				lastTitleSeq: host.seq,
				lockedReason: row.lockedReason || "manual"
			});
			if (row.kind === "hub") await mirrorHubTitle(store, sessionId, hostTitle, workspace);
		}
		return;
	}
	if (!desired) return void 0;
	if (!live) {
		if (row.state !== "deferred") {
			await patchTitleRow(store, sessionId, {
				state: "deferred",
				lastError: row.lastError || "session-not-live"
			});
			return {
				outcome: "deferred",
				title: desired,
				state: "deferred",
				reason: "session-not-live"
			};
		}
		return;
	}
	if (hostTitle === desired) {
		if (row.state !== "named") await patchTitleRow(store, sessionId, {
			state: "named",
			autoTitle: row.autoTitle || desired,
			lastWrittenTitle: desired,
			lastTitleSeq: host?.seq,
			attempts: 0,
			lastError: ""
		});
		await settleSessionTitlePendingId(store, sessionId);
		return {
			outcome: "already",
			title: desired,
			state: "named"
		};
	}
	if (!hostNeutral && hostTitle !== row.lastWrittenTitle) {
		const autoTitle = String(row.autoTitle ?? "").trim() || (row.desiredTitle && row.desiredTitle !== hostTitle ? row.desiredTitle : "");
		await patchTitleRow(store, sessionId, {
			state: "user-locked",
			...autoTitle ? {
				autoTitle,
				desiredTitle: autoTitle
			} : {},
			lastWrittenTitle: hostTitle,
			lastTitleSeq: host?.seq,
			lockedReason: "external-rename"
		});
		if (row.kind === "hub") await mirrorHubTitle(store, sessionId, hostTitle, workspace);
		await settleSessionTitlePendingId(store, sessionId);
		deps.logger.info("supermemory: reconcile locked " + sessionId + " (renamed outside the plugin)");
		return {
			outcome: "locked",
			title: hostTitle,
			state: "user-locked",
			reason: "external-rename"
		};
	}
	const result = await applySessionTitle(deps, {
		sessionId,
		kind: row.kind,
		workspaceKey: workspace,
		explicitTitle: desired,
		source: "reconcile",
		force: true,
		defer: options.defer ?? true
	});
	if (result.outcome === "host" || result.outcome === "fallback" || result.outcome === "already") await settleSessionTitlePendingId(store, sessionId);
	else if (result.outcome === "locked") await settleSessionTitlePendingId(store, sessionId);
	deps.logger.info("supermemory: reconcile " + (options.reason ? "(" + options.reason + ") " : "") + sessionId + " → " + result.outcome);
	return result;
}
/**
* Reconcile every naming row (bounded). Safe on startup/reload and from the
* panel's explicit repair action. Cold sessions are counted but never resumed.
*/
async function reconcileTitles(deps, options = {}) {
	const summary = {
		checked: 0,
		repaired: 0,
		deferred: 0,
		locked: 0,
		failed: 0
	};
	const store = deps.store;
	if (!store) return summary;
	const limit = Math.max(1, Math.min(RECONCILE_LIMIT, options.limit ?? RECONCILE_LIMIT));
	const rows = [];
	try {
		for (const [, row] of store.sessionTitles.entries()) {
			if (rows.length >= limit) break;
			rows.push(row);
		}
	} catch {
		return summary;
	}
	for (const row of rows) {
		if (row.kind === "other") continue;
		if (row.state === "user-locked") continue;
		if (row.state === "provisional") continue;
		if (!isSessionLive(deps.ctx, row.sessionId)) {
			if (row.state === "deferred") summary.deferred += 1;
			continue;
		}
		summary.checked += 1;
		try {
			const result = await reconcileSessionTitle(deps, row.sessionId, { reason: options.reason });
			if (!result) continue;
			if (result.outcome === "locked") summary.locked += 1;
			else if (result.outcome === "deferred") summary.deferred += 1;
			else if (result.outcome === "host" || result.outcome === "fallback" || result.outcome === "already") summary.repaired += 1;
		} catch (error) {
			summary.failed += 1;
			deps.logger.warn("supermemory: reconcile failed for " + row.sessionId + ": " + String(error).slice(0, 160));
		}
	}
	if (summary.checked > 0 || summary.deferred > 0 || summary.locked > 0 || summary.failed > 0) deps.logger.info("supermemory: title reconcile — checked " + summary.checked + ", repaired " + summary.repaired + ", deferred " + summary.deferred + ", locked " + summary.locked + ", failed " + summary.failed);
	return summary;
}
// src/session-title/observe.ts
/** Join one message's text blocks. */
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
/**
* The seq of a session's FIRST user message, or undefined when unreadable.
* Used to avoid naming a session after a LATE message: a legacy hub whose
* first message predates this service must not be renamed by today's prompt.
*/
async function firstUserMessageSeq(ctx, sessionId) {
	if (!ctx) return void 0;
	let query;
	try {
		query = ctx.get?.("sessionQuery");
	} catch {
		return;
	}
	if (!query || typeof query.readSurface !== "function") return void 0;
	try {
		const surface = await query.readSurface(sessionId);
		for (const event of surface?.events ?? []) if (event?.type === "user/message" && typeof event.seq === "number") return event.seq;
	} catch {
		return;
	}
}
/** Adopt a topic-bearing host title we did not write (no rename, just state). */
async function adoptHostTitle(deps, row, sessionId, title, seq) {
	const store = deps.store;
	if (!store) return;
	const base = row ?? await ensureTitleRow(store, { sessionId });
	await patchTitleRow(store, sessionId, {
		state: "named",
		desiredTitle: title,
		autoTitle: title,
		desiredFull: title,
		lastWrittenTitle: title,
		...typeof seq === "number" ? { lastTitleSeq: seq } : {},
		source: base.source || "observer"
	});
	if ((base.kind ?? "other") === "hub") await mirrorHubTitle(store, sessionId, title, base.workspaceKey);
}
/** One `session/title` event (already deferred out of the publication stack). */
async function onHostTitle(deps, sessionId, title, seq) {
	const store = deps.store;
	if (!store) return;
	const row = titleRow(store, sessionId);
	if (!row) {
		const record = hubRecord(store, sessionId);
		if (!record) return;
		if (isNeutralTitle(title, record.workspaceKey)) return;
		await adoptHostTitle(deps, void 0, sessionId, title, seq);
		return;
	}
	if (takeOwnWrite(sessionId, title)) {
		if (row.lastWrittenTitle !== title || typeof seq === "number" && row.lastTitleSeq !== seq) await patchTitleRow(store, sessionId, {
			lastWrittenTitle: title,
			...typeof seq === "number" ? { lastTitleSeq: seq } : {}
		});
		return;
	}
	if (row.lastWrittenTitle === title) {
		if (typeof seq === "number" && row.lastTitleSeq !== seq) await patchTitleRow(store, sessionId, { lastTitleSeq: seq });
		return;
	}
	if (row.state === "user-locked") {
		if (row.lastWrittenTitle !== title) await patchTitleRow(store, sessionId, {
			lastWrittenTitle: title,
			...typeof seq === "number" ? { lastTitleSeq: seq } : {},
			lockedReason: row.lockedReason || "manual"
		});
		if (row.kind === "hub") await mirrorHubTitle(store, sessionId, title, row.workspaceKey);
		return;
	}
	if (isNeutralTitle(title, row.workspaceKey)) {
		if (row.desiredTitle && !isNeutralTitle(row.desiredTitle, row.workspaceKey)) {
			deps.logger.info("supermemory: host title of " + sessionId + " went neutral; re-asserting 「" + row.desiredTitle + "」");
			await applySessionTitle(deps, {
				sessionId,
				kind: row.kind,
				workspaceKey: row.workspaceKey,
				explicitTitle: row.desiredTitle,
				source: "reconcile",
				force: true,
				defer: true
			});
		}
		return;
	}
	const autoTitle = String(row.autoTitle ?? "").trim() || (row.desiredTitle && row.desiredTitle !== title ? row.desiredTitle : "");
	await patchTitleRow(store, sessionId, {
		state: "user-locked",
		...autoTitle ? {
			autoTitle,
			desiredTitle: autoTitle
		} : {},
		lastWrittenTitle: title,
		...typeof seq === "number" ? { lastTitleSeq: seq } : {},
		lockedReason: "external-rename"
	});
	if (row.kind === "hub") await mirrorHubTitle(store, sessionId, title, row.workspaceKey);
	deps.logger.info("supermemory: session " + sessionId + " renamed outside the plugin; auto-naming stops");
}
/** One first-user-message event (already deferred). */
async function onUserMessage(deps, sessionId, seq, text) {
	const store = deps.store;
	if (!store) return;
	const row = titleRow(store, sessionId);
	const record = hubRecord(store, sessionId);
	if (!row && !record) return;
	if (row && (row.state === "user-locked" || row.state === "named")) return;
	if ((row?.kind ?? "hub") !== "hub") return;
	const firstSeq = await firstUserMessageSeq(deps.ctx, sessionId);
	if (!(firstSeq === void 0 ? row?.state === "provisional" : firstSeq === seq)) {
		const mirror = String(record?.title ?? "").trim();
		if (mirror && !isNeutralTitle(mirror, record?.workspaceKey ?? row?.workspaceKey ?? "")) await applySessionTitle(deps, {
			sessionId,
			kind: "hub",
			workspaceKey: record?.workspaceKey ?? row?.workspaceKey,
			explicitTitle: mirror,
			source: "migration",
			defer: true
		});
		return;
	}
	await applySessionTitle(deps, {
		sessionId,
		kind: "hub",
		workspaceKey: row?.workspaceKey || record?.workspaceKey || "",
		topicText: text,
		source: "first-message",
		defer: true
	});
}
/**
* R59 Phase 1b-2: the PANEL's first-message path, extracted so both the panel
* and the tests use the exact same gate call (one deferred write, only while
* the hub title carries no topic; the gate owns every guard).
*
* @returns the gate result; `skipped/no-hub` when the session has no plugin hub record.
*/
async function finalizeHubTitleFromMessage(deps, sessionId, text, source = "panel") {
	const record = hubRecord(deps.store, sessionId);
	if (!record) return {
		outcome: "skipped",
		title: "",
		reason: "no-hub"
	};
	return applySessionTitle(deps, {
		sessionId,
		workspaceKey: record.workspaceKey,
		kind: "hub",
		topicText: text,
		source,
		defer: true
	});
}
/**
* Attach the observer (once per plugin load). Returns the disposer.
*
* The listener only SCHEDULES work: the host forbids writes while it publishes
* an event, so every handler runs after a microtask boundary.
*/
function attachSessionTitleObserver(deps) {
	const ctx = deps.ctx;
	if (!ctx || typeof ctx.on !== "function" || !deps.store) return () => {};
	const retried = /* @__PURE__ */ new Set();
	return ctx.on("session/event", (session, event) => {
		const sessionId = String(session?.id ?? "");
		if (!sessionId) return;
		if (!retried.has(sessionId)) {
			if (titleRow(deps.store, sessionId)?.state === "deferred") {
				retried.add(sessionId);
				deferTitleTask(() => reconcileSessionTitle(deps, sessionId, {
					reason: "first-event",
					defer: true
				})).catch((error) => {
					deps.logger.warn("supermemory: deferred title retry failed for " + sessionId + ": " + String(error).slice(0, 160));
				});
			}
		}
		if (event?.type === "user/message") {
			const data = event.data;
			const kind = data?.source?.kind;
			if (kind && kind !== "user") return;
			const text = contentText(data?.content);
			if (!text.trim()) return;
			deferTitleTask(() => onUserMessage(deps, sessionId, event.seq, text)).catch((error) => {
				deps.logger.warn("supermemory: first-message naming failed for " + sessionId + ": " + String(error).slice(0, 160));
			});
			return;
		}
		if (event?.type === "session/title") {
			const data = event.data;
			const title = typeof data?.title === "string" ? data.title.trim() : "";
			if (!title) return;
			deferTitleTask(() => onHostTitle(deps, sessionId, title, event.seq)).catch((error) => {
				deps.logger.warn("supermemory: title observer failed for " + sessionId + ": " + String(error).slice(0, 160));
			});
		}
	});
}
// src/panel/capabilities.ts
/**
* Panel capability, proposal, and skill RPC handlers.
* @module supermemory/panel/capabilities
*/
function listTools(deps, cwd) {
	const workspaceKey = cwd ? workspaceKeyOf(cwd) : void 0;
	const health = new Map(capabilityHealthOf(deps.store, workspaceKey).map((row) => [row.id, row]));
	const rows = [];
	for (const entry of capabilityRows(deps.store, workspaceKey)) {
		const record = entry.record;
		if (isShellUnit(record)) continue;
		if (record.kind === "proposal" && (record.proposalStatus !== "pending" || entry.row.status === "retired")) continue;
		const h = health.get(entry.id);
		const name = record.kind === "capability" ? capabilityToolName(record.name) : "sm-" + record.name;
		rows.push({
			id: entry.id,
			name,
			logicalName: record.name,
			title: record.title,
			tags: record.tags,
			description: record.description,
			steps: [],
			parameters: [],
			useCount: record.runCount,
			status: entry.row.status,
			live: liveCapabilityToolNames.has(name),
			createdAt: entry.row.createdAt,
			kind: record.kind,
			entry: record.entry,
			doc: record.doc,
			scope: record.scope,
			runnable: record.runnable !== false,
			dryRunArg: record.dryRunArg,
			writeConfirm: record.writeConfirm,
			entryDraft: record.entryDraft,
			entryVerified: record.entryVerified,
			enabled: record.enabled !== false,
			loadCount: record.loadCount,
			runCount: record.runCount,
			loadsToRuns: h?.loadsToRuns ?? (record.loadCount > 0 ? record.runCount / record.loadCount : 0),
			successRate: h?.successRate ?? (record.runCount > 0 ? record.successCount / record.runCount : 0),
			successCount: record.successCount,
			failCount: record.failCount,
			consecutiveFailures: record.consecutiveFailures,
			...record.lastStatus ? { lastStatus: record.lastStatus } : {},
			...record.lastUsedAt !== void 0 ? { lastUsedAt: record.lastUsedAt } : {},
			...record.lastDryRun !== void 0 ? { lastDryRun: record.lastDryRun } : {},
			...record.lastSummary ? { lastSummary: record.lastSummary } : {},
			skillPath: record.skillPath,
			body: capabilityBodyOf(record),
			source: record.source,
			...record.taskKey ? { taskKey: record.taskKey } : {},
			routeNote: record.routeNote,
			builtin: record.builtin,
			...record.builtinVersion !== void 0 ? { builtinVersion: record.builtinVersion } : {},
			scopeMissing: h?.scopeMissing ?? false,
			docMissing: h?.docMissing ?? false,
			notes: h?.notes ?? [],
			version: record.version,
			usage: {
				useCount: record.runCount,
				successCount: record.successCount,
				failCount: record.failCount,
				consecutiveFailures: record.consecutiveFailures,
				...record.lastUsedAt !== void 0 ? { lastUsedAt: record.lastUsedAt } : {},
				...record.lastStatus ? { lastStatus: record.lastStatus } : {},
				...record.lastDryRun !== void 0 ? { lastDryRun: record.lastDryRun } : {},
				...record.lastExitCode !== void 0 ? { lastExitCode: record.lastExitCode } : {},
				...record.lastSummary ? { lastSummary: record.lastSummary } : {}
			},
			...record.kind === "proposal" ? { proposalStatus: record.proposalStatus } : {},
			...record.expiresAt !== void 0 ? { expiresAt: record.expiresAt } : {}
		});
	}
	const rank = (row) => {
		if (row.kind === "proposal") return 0;
		if (row.enabled === false || row.status === "retired") return 3;
		if (row.kind === "capability") return 1;
		return 2;
	};
	rows.sort((left, right) => rank(left) - rank(right) || left.name.localeCompare(right.name));
	return rows;
}
async function acceptProposal(deps, _cwd, id) {
	if (!deps.ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法接受提案。"
	};
	const result = await acceptProposal$1(deps.ctx, deps.store, id);
	return result.status === "ok" ? {
		status: "ok",
		message: result.message,
		...result.id ? { id: result.id } : {}
	} : {
		status: "error",
		message: result.message
	};
}
async function declineProposal(deps, _cwd, id) {
	const result = await declineProposal$1(deps.store, id);
	return result.status === "ok" ? {
		status: "ok",
		message: result.message
	} : {
		status: "error",
		message: result.message
	};
}
async function editTool(deps, id, patch) {
	if (!deps.ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法修改能力。"
	};
	if (!capabilityRows(deps.store).find((entry) => entry.id === id)) return {
		status: "error",
		message: "能力不存在。"
	};
	if (typeof patch.body === "string") {
		const bodyResult = await updateCapabilitySkillBody(deps.store, id, patch.body);
		if (bodyResult.status === "error") return {
			status: "error",
			message: bodyResult.message
		};
		return {
			status: "ok",
			message: bodyResult.message,
			id
		};
	}
	const result = await editCapability(deps.ctx, deps.store, id, patch);
	return result.status === "ok" ? {
		status: "ok",
		message: result.message,
		id
	} : {
		status: "error",
		message: result.message
	};
}
async function deleteTool(deps, id) {
	if (!deps.ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法删除能力。"
	};
	const result = await deleteCapability(deps.ctx, deps.store, id);
	return result.status === "ok" ? {
		status: "ok",
		message: result.message,
		id
	} : {
		status: "error",
		message: result.message
	};
}
function listSkills(deps, cwd) {
	const workspaceKey = workspaceKeyOf(cwd);
	return capabilityRows(deps.store, workspaceKey).filter((entry) => entry.record.kind !== "proposal").map((entry) => {
		const record = entry.record;
		const updatedAt = record.updatedAt;
		try {
			if (record.skillPath) readFileSync(record.skillPath, "utf8");
		} catch {}
		return {
			name: capabilitySkillName(record.name),
			title: record.title,
			description: record.description,
			...record.scope ? { whenToUse: "在 " + record.scope + " 内遇到「" + record.title + "」类任务时加载。" } : {},
			version: record.version,
			useCount: record.loadCount,
			enabled: record.enabled !== false,
			status: entry.row.status === "retired" ? "retired" : "active",
			path: record.skillPath,
			...record.source ? { source: record.source } : {},
			occurrences: 1,
			updatedAt,
			changelog: record.changelog
		};
	}).sort((left, right) => left.name.localeCompare(right.name));
}
async function updateSkill(deps, cwd, name, patch) {
	const workspaceKey = workspaceKeyOf(cwd);
	const trimmed = String(name ?? "").trim();
	if (!trimmed) return {
		status: "error",
		message: "缺少能力名。"
	};
	const logical = trimmed.replace(/^sm-|^sm_cap_/, "").replace(/_/g, "-");
	const entry = capabilityRows(deps.store, workspaceKey).find((candidate) => candidate.record.name === logical || capabilitySkillName(candidate.record.name) === trimmed || capabilityToolName(candidate.record.name) === trimmed);
	if (!entry) return {
		status: "error",
		message: "找不到该能力：" + trimmed
	};
	if (typeof patch?.description === "string") {
		const result = await editCapability(deps.ctx, deps.store, entry.id, {
			description: patch.description,
			changelog: "更新路由描述"
		});
		if (result.status === "error") return {
			status: "error",
			message: result.message
		};
	}
	if (typeof patch?.enabled === "boolean") {
		const result = await setCapabilityEnabled(deps.ctx, deps.store, entry.id, patch.enabled);
		if (result.status === "error") return {
			status: "error",
			message: result.message
		};
	}
	return {
		status: "ok",
		message: "已更新能力（知识面与执行面已同步，事实块已刷新）。"
	};
}
async function runTool(deps, id, options = {}) {
	const parsed = capabilityRows(deps.store).find((entry) => entry.id === id);
	if (!parsed) return {
		status: "failed",
		stdout: "",
		stderr: "",
		durationMs: 0,
		dryRun: Boolean(options.dryRun),
		command: "",
		summary: "能力不存在。"
	};
	const result = runCapability(parsed.record, {
		dryRun: options.dryRun,
		confirm: options.confirm
	});
	if (result.status !== "needs-confirm") await bumpCapabilityRun(deps.store, id, result);
	return result;
}
// src/panel/descriptors.ts
const codec = (symbol) => ({
	mode: "strict",
	typeSymbol: `dsh-supermemory#${symbol}`,
	create: () => ({ parse: (v) => v })
});
const param = (name, symbol, optional = false) => ({
	name,
	wire: name,
	source: "json",
	...optional ? { acceptsUndefined: true } : {},
	codec: codec(symbol)
});
const descriptor = (method, resultSymbol, parameters = []) => ({
	id: `dsh-supermemory#supermemoryPanel/${method}`,
	service: "supermemoryPanel",
	namespace: "supermemoryPanel",
	method,
	invocation: { kind: "direct" },
	result: codec(resultSymbol),
	parameters
});
/** Remote descriptors for the panel service (wire contract). */
const PANEL_DESCRIPTORS = Object.freeze([
	descriptor("listTopicSets", "TopicSetViews", [param("cwd", "Cwd")]),
	descriptor("hubState", "HubState", [param("cwd", "Cwd"), param("sessionId", "SessionId")]),
	descriptor("listMemories", "MemoryViews", [
		param("cwd", "Cwd"),
		param("query", "Query", true),
		param("limit", "Limit", true)
	]),
	descriptor("createMemory", "MutationResult", [
		param("cwd", "Cwd"),
		param("text", "Text"),
		param("key", "Key", true),
		param("title", "Title", true),
		param("tags", "Tags", true)
	]),
	descriptor("updateMemory", "MutationResult", [
		param("cwd", "Cwd"),
		param("id", "Id"),
		param("text", "Text"),
		param("key", "Key", true),
		param("title", "Title", true),
		param("tags", "Tags", true)
	]),
	descriptor("deleteMemory", "MutationResult", [param("cwd", "Cwd"), param("id", "Id")]),
	descriptor("setMemoryStatus", "MutationResult", [
		param("cwd", "Cwd"),
		param("id", "Id"),
		param("status", "Status")
	]),
	descriptor("listMemoryCollections", "MemoryCollectionViews", [param("cwd", "Cwd")]),
	descriptor("listMemoriesByCollection", "MemoryViews", [
		param("cwd", "Cwd"),
		param("collectionId", "CollectionId"),
		param("query", "Query", true),
		param("limit", "Limit", true)
	]),
	descriptor("getMemoryDetail", "MemoryDetail", [param("cwd", "Cwd"), param("id", "Id")]),
	descriptor("getHubPolicy", "HubPolicyView", [param("cwd", "Cwd")]),
	descriptor("setHubPolicy", "MutationResult", [param("cwd", "Cwd"), param("patch", "HubPolicyPatch")]),
	descriptor("cleanupStaleHubPolicy", "MutationResult", [param("cwd", "Cwd")]),
	descriptor("getModelDefaults", "ModelDefaultsView", [param("cwd", "Cwd")]),
	descriptor("setModelDefaults", "MutationResult", [param("cwd", "Cwd"), param("patch", "ModelDefaultsPatch")]),
	descriptor("getModelReasoning", "ModelReasoningView", [param("provider", "Provider"), param("model", "ModelId")]),
	descriptor("listSkills", "SkillViews", [param("cwd", "Cwd")]),
	descriptor("updateSkill", "MutationResult", [
		param("cwd", "Cwd"),
		param("name", "SkillName"),
		param("patch", "SkillPatch")
	]),
	descriptor("createTopicSet", "MutationResult", [
		param("cwd", "Cwd"),
		param("title", "Title"),
		param("tags", "Tags", true),
		param("summary", "Summary", true)
	]),
	descriptor("updateTopicSetSummary", "MutationResult", [
		param("id", "Id"),
		param("summary", "Summary"),
		param("tags", "Tags", true)
	]),
	descriptor("createTopicSetSession", "MutationResult", [
		param("cwd", "Cwd"),
		param("topicSetIds", "TopicSetIds"),
		param("options", "SessionOptions", true),
		param("firstMessage", "FirstMessage", true)
	]),
	descriptor("createHubSession", "MutationResult", [
		param("cwd", "Cwd"),
		param("options", "SessionOptions", true),
		param("firstMessage", "FirstMessage", true)
	]),
	descriptor("listAgentPresets", "AgentPresetViews", []),
	descriptor("listModelCatalog", "ModelCatalogView", []),
	descriptor("listPermissions", "PermissionCatalogView", []),
	descriptor("followupTopicSet", "MutationResult", [
		param("cwd", "Cwd"),
		param("topicSetId", "TopicSetId"),
		param("text", "Text")
	]),
	descriptor("listTools", "ToolViews", [param("cwd", "Cwd", true)]),
	descriptor("editTool", "MutationResult", [param("id", "Id"), param("patch", "ToolPatch")]),
	descriptor("deleteTool", "MutationResult", [param("id", "Id")]),
	descriptor("acceptProposal", "MutationResult", [param("cwd", "Cwd"), param("id", "Id")]),
	descriptor("declineProposal", "MutationResult", [param("cwd", "Cwd"), param("id", "Id")]),
	descriptor("runTool", "CapabilityRunResult", [param("id", "Id"), param("options", "RunOptions", true)]),
	descriptor("listHubSessions", "HubSessionRows", [param("cwd", "Cwd")]),
	descriptor("renameSessionTitle", "MutationResult", [
		param("cwd", "Cwd"),
		param("sessionId", "HubSessionId"),
		param("title", "TitleText")
	]),
	descriptor("resetSessionTitle", "MutationResult", [param("cwd", "Cwd"), param("sessionId", "HubSessionId")]),
	descriptor("repairSessionTitle", "MutationResult", [param("cwd", "Cwd"), param("sessionId", "HubSessionId")]),
	descriptor("listHubBranches", "HubBranchViews", [
		param("cwd", "Cwd"),
		param("hubSessionId", "HubSessionId"),
		param("limit", "Limit", true)
	]),
	descriptor("listAllTopicSets", "TopicSetViews", [param("cwd", "Cwd")]),
	descriptor("listAllBranches", "HubBranchViews", [
		param("cwd", "Cwd"),
		param("topicSetId", "TopicSetId", true),
		param("limit", "Limit", true)
	]),
	descriptor("listRunningBranches", "RunningBranchesSnapshot", [
		param("cwd", "Cwd"),
		param("hubSessionId", "HubSessionId", true),
		param("recentWindowMs", "RecentWindowMs", true)
	]),
	descriptor("getBranchDetail", "BranchDetailView", [param("cwd", "Cwd"), param("branchSessionId", "BranchSessionId")]),
	descriptor("resumeBranch", "MutationResult", [
		param("cwd", "Cwd"),
		param("branchSessionId", "BranchSessionId"),
		param("options", "ResumeBranchOptions", true)
	]),
	descriptor("ignoreBranchFailure", "MutationResult", [param("cwd", "Cwd"), param("branchSessionId", "BranchSessionId")]),
	descriptor("readSessionMessages", "SessionChatView", [param("sessionId", "SessionId"), param("limit", "Limit", true)]),
	descriptor("sendSessionMessage", "MutationResult", [param("sessionId", "SessionId"), param("text", "Text")]),
	descriptor("suggestMemoryShape", "MemoryShape", [param("text", "Text")]),
	descriptor("sessionBadge", "SessionBadge", [param("sessionId", "SessionId")])
]);
function panelEndpoint(item) {
	return `${item.namespace}/${item.method}`;
}
const PANEL_REGISTRATION_RETRY_MS = Object.freeze([
	250,
	750,
	2e3,
	5e3,
	15e3
]);
const PANEL_REGISTRATION_VERIFY_MS = Object.freeze([1e3, 4e3]);
const PANEL_REGISTRATION_WATCHDOG_MS = 3e4;
/**
* Keep the panel descriptors registered for this fiber's lifetime.
*/
function attachPanelRegistration(ctx) {
	let closed = false;
	let failed = 0;
	let verified = 0;
	let healthUnverifiable = false;
	const timers = /* @__PURE__ */ new Set();
	const disposers = [];
	const schedule = (delay) => {
		if (closed) return;
		const timer = setTimeout(() => {
			timers.delete(timer);
			check();
		}, delay);
		timers.add(timer);
		const unrefable = timer;
		if (typeof unrefable.unref === "function") unrefable.unref();
	};
	const registered = (typert) => {
		const local = typert.local;
		if (!local || typeof local.get !== "function") return void 0;
		return PANEL_DESCRIPTORS.every((item) => local.get(panelEndpoint(item)) !== void 0);
	};
	const check = () => {
		if (closed) return;
		const typert = ctx.get("typert");
		if (!typert || typeof typert.register !== "function") {
			if (failed === 0) console.warn("supermemory: typert registry unavailable; panel remote descriptors not registered yet");
			failed += 1;
			schedule(PANEL_REGISTRATION_RETRY_MS[Math.min(failed - 1, PANEL_REGISTRATION_RETRY_MS.length - 1)]);
			return;
		}
		const state = registered(typert);
		if (state === true || state === void 0 && healthUnverifiable) {
			failed = 0;
			verified += 1;
			schedule(verified <= PANEL_REGISTRATION_VERIFY_MS.length ? PANEL_REGISTRATION_VERIFY_MS[verified - 1] : PANEL_REGISTRATION_WATCHDOG_MS);
			return;
		}
		try {
			const disposer = typert.register({
				package: "dsh-supermemory",
				face: "host",
				schemas: [],
				model: {
					services: [],
					events: [],
					objects: []
				},
				invocations: PANEL_DESCRIPTORS
			});
			if (typeof disposer === "function") disposers.push(disposer);
			const after = registered(typert);
			if (after === false) throw new Error("the registry did not keep the panel descriptors");
			if (after === void 0) healthUnverifiable = true;
			failed = 0;
			verified = 0;
		} catch (error) {
			if (failed === 0) console.warn("supermemory: typert register failed for the panel descriptors; retrying", error);
			failed += 1;
		}
		schedule(failed === 0 ? PANEL_REGISTRATION_VERIFY_MS[0] : PANEL_REGISTRATION_RETRY_MS[Math.min(failed - 1, PANEL_REGISTRATION_RETRY_MS.length - 1)]);
	};
	check();
	return () => {
		if (closed) return;
		closed = true;
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
		for (const disposer of disposers) try {
			disposer();
		} catch {}
		disposers.length = 0;
	};
}
/** Below this length a body is treated as one fact without asking the model. */
const MULTI_FACT_MIN_CHARS = 100;
/**
* Zero-cost pre-check: does this body even look like it holds several facts?
* A short single-sentence conclusion (the common case) never burns a token.
*/
function mayHoldMultipleFacts(text) {
	const clean = String(text ?? "").trim();
	if (Array.from(clean).length < MULTI_FACT_MIN_CHARS) return false;
	if (clean.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).length >= 2) return true;
	return clean.split(/[。；;！!？?]/).map((clause) => clause.trim()).filter(Boolean).length >= 3;
}
/**
* Validate the model's answer into atomic drafts. Accepts a bare array or
* `{entries: [...]}`; every entry keeps only what survives the conclusion
* rule, and duplicates inside one answer are dropped. Returns undefined when
* nothing usable remains (caller keeps the single original entry).
*/
function normalizeSplitResult(raw, fallback, max = 5) {
	const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? raw.entries : void 0;
	if (!Array.isArray(list)) return void 0;
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	for (const item of list) {
		if (!item || typeof item !== "object") continue;
		const record = item;
		const text = String(record.text ?? "").trim().slice(0, MEMORY_TEXT_MAX);
		if (text.length < 2) continue;
		if (!assessConclusion(text).ok) continue;
		const key = text.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		const explicitTags = normalizeTags(record.tags);
		const bodyTags = normalizeTags(keywordsOf(text).filter((tag) => isQualityAutoTag(tag)));
		const tags = explicitTags.length > 0 ? explicitTags : bodyTags.length >= 2 ? bodyTags : normalizeTags(fallback.tags);
		const title = String(record.title ?? "").trim().slice(0, 48) || deriveTitle(text);
		out.push({
			title,
			tags,
			text
		});
		if (out.length >= Math.max(1, max)) break;
	}
	return out.length > 0 ? out : void 0;
}
const SPLIT_SYSTEM = [
	"你是 SuperMemory 的记忆整形器。用户给出一段待写入的结论材料，请把它拆成多条【原子记忆】：每条只讲一个可独立复用的事实/决策/约定。",
	"只输出一个 JSON 对象，不要代码围栏、不要解释：",
	"{\"entries\":[{\"title\":\"一句可扫读的结论标题（≤48字）\",\"tags\":[\"3–8个检索短词\"],\"text\":\"自包含的一条结论正文\"}]}",
	"规则：",
	"- 明显是单条事实时只返回 1 条，不要硬拆；最多 5 条。",
	"- 每条必须自包含：脱离原文也读得懂，保留具体命令/路径/端口/版本等关键信息。",
	"- 丢弃派发包装文本、寒暄、命令行片段、版本行、疑问句等非结论内容。",
	"- 标签是检索索引，与正文分离；不要生成「本任/务是」式双字碎片。"
].join("\n");
/**
* Split one body into atomic entries with the model. Returns undefined — the
* caller then keeps exactly one entry — when there is no model, the body does
* not look multi-fact, the call fails, or the answer is unusable.
*/
async function splitMemoryEntries(deps, text, fallback) {
	const body = String(text ?? "").trim();
	if (!body) return void 0;
	if (!mayHoldMultipleFacts(body)) return void 0;
	const answer = await askLlmJson(deps, {
		system: SPLIT_SYSTEM,
		user: `待整形材料：\n\n${body}\n\n只返回 JSON。`,
		maxTokens: 900
	});
	if (answer === void 0) return void 0;
	return normalizeSplitResult(answer, fallback);
}
// src/panel/memories.ts
/**
* Panel memory, collection, and version history RPC handlers.
* @module supermemory/panel/memories
*/
const UNGROUPED_TITLE = "未归集";
function listMemories(deps, cwd, query, limit) {
	const workspaceKey = workspaceKeyOf(cwd);
	const tokens = query ? new Set(tokenize$1(query)) : /* @__PURE__ */ new Set();
	const collections = new Map(listCollections(deps.store, workspaceKey));
	const rows = [];
	for (const [id, record] of deps.store.memories.entries()) {
		if (record.workspaceKey !== workspaceKey) continue;
		const titleBag = new Set(tokenize$1(record.title ?? ""));
		const tagBag = new Set(tokenize$1(record.keywords.join(" ")));
		const bodyBag = new Set(tokenize$1(`${record.text} ${record.key ?? ""}`));
		let score = 0;
		for (const token of tokens) if (titleBag.has(token)) score += 4;
		else if (tagBag.has(token)) score += 3;
		else if (bodyBag.has(token)) score += 1;
		if (tokens.size > 0 && score === 0) continue;
		const collection = record.collectionId ? collections.get(record.collectionId) : void 0;
		rows.push({
			score,
			view: {
				id,
				title: record.title,
				tags: record.keywords,
				text: record.text,
				key: record.key,
				status: record.status,
				sourceSessionId: record.sourceSessionId,
				createdAt: record.createdAt,
				updatedAt: record.updatedAt,
				version: currentVersionOf(record),
				...collection ? {
					collectionId: record.collectionId,
					collectionTitle: collection.title,
					collectionTags: [...collection.keywords]
				} : {}
			}
		});
	}
	rows.sort((a, b) => b.score - a.score || b.view.updatedAt - a.view.updatedAt);
	const cap = Math.max(1, Math.min(200, Number(limit) || 100));
	return rows.slice(0, cap).map((row) => row.view);
}
async function createMemory(deps, cwd, text, key, title, tags) {
	const workspaceKey = workspaceKeyOf(cwd);
	const body = String(text ?? "").trim();
	if (!body) return {
		status: "error",
		message: "记忆文本不能为空。"
	};
	const cleanTitle = String(title ?? "").trim().slice(0, 48) || deriveTitle(body);
	const cleanTags = mergeTags(normalizeTags(tags), tagsOfBody(body));
	const stableKey = key?.trim() || void 0;
	const now = Date.now();
	const sameKey = stableKey ? findMemoryByKey(deps.store, workspaceKey, stableKey) : void 0;
	if (sameKey) {
		const [memoryId, existing] = sameKey;
		if (memoryContentUnchanged(existing, {
			title: cleanTitle,
			text: body,
			tags: cleanTags
		})) return {
			status: "ok",
			id: memoryId,
			message: `该 key 已存相同内容，未重复写入（当前 v${currentVersionOf(existing)}）。`
		};
		const decisionDeps = {
			ctx: deps.ctx,
			logger: { warn: (msg) => console.warn(msg) }
		};
		const assignment = await resolveCollectionForEntry(deps.store, workspaceKey, {
			title: cleanTitle,
			keywords: cleanTags,
			text: body
		}, {
			now,
			deps: decisionDeps,
			...deps.collectionPolicy
		});
		if ("error" in assignment) return {
			status: "error",
			message: assignment.error
		};
		const result = await updateMemoryVersioned(deps.store, workspaceKey, memoryId, {
			title: cleanTitle,
			text: body,
			tags: cleanTags,
			...assignment.collectionId ? { collectionId: assignment.collectionId } : {}
		}, now);
		if (!result) return {
			status: "error",
			message: "key 对应的记忆不存在或不属于当前工作区。"
		};
		if (result.status === "unchanged") return {
			status: "ok",
			message: `该 key 已存相同内容，未重复写入（当前 v${result.version}）。`,
			id: memoryId
		};
		if (assignment.collectionId) await touchCollection(deps.store, assignment.collectionId, now);
		return {
			status: "ok",
			id: memoryId,
			message: `已更新到 v${result.version}（旧版本已归档，可在详情里查看历史）${assignment.title ? `，归入记忆集合「${assignment.title}」` : ""}。`
		};
	}
	for (const [memoryId, record] of deps.store.memories.entries()) {
		if (record.workspaceKey !== workspaceKey || record.status !== "active") continue;
		if (record.text.trim().toLowerCase() === body.toLowerCase()) return {
			status: "ok",
			message: "相同记忆已存在。",
			id: memoryId
		};
	}
	const decisionDeps = {
		ctx: deps.ctx,
		logger: { warn: (msg) => console.warn(msg) }
	};
	const atomic = (await splitMemoryEntries(decisionDeps, body, {
		title: cleanTitle,
		tags: cleanTags
	}) ?? [{
		title: cleanTitle,
		tags: cleanTags,
		text: body
	}]).filter((draft) => draft.text && assessConclusion(draft.text).ok);
	const entries = atomic.length > 0 ? atomic : [{
		title: cleanTitle,
		tags: cleanTags,
		text: body
	}];
	const split = entries.length > 1;
	const created = [];
	const duplicateIds = [];
	for (const entry of entries) {
		if (split) {
			let exists = false;
			for (const [memoryId, record] of deps.store.memories.entries()) {
				if (record.workspaceKey !== workspaceKey || record.status !== "active") continue;
				if (record.text.trim().toLowerCase() === entry.text.toLowerCase()) {
					exists = true;
					duplicateIds.push(memoryId);
					break;
				}
			}
			if (exists) continue;
		}
		const entryTags = mergeTags(entry.tags, cleanTags);
		const assignment = await resolveCollectionForEntry(deps.store, workspaceKey, {
			title: entry.title,
			keywords: entryTags,
			text: entry.text
		}, {
			now,
			deps: decisionDeps,
			...deps.collectionPolicy
		});
		if ("error" in assignment) return {
			status: "error",
			message: assignment.error
		};
		const memoryId = await createMemoryVersioned(deps.store, workspaceKey, {
			title: entry.title,
			text: entry.text,
			tags: entryTags,
			...split ? {} : stableKey ? { key: stableKey } : {},
			...assignment.collectionId ? { collectionId: assignment.collectionId } : {},
			sourceSessionId: "",
			sourceSeq: 0
		}, now);
		if (assignment.collectionId) await touchCollection(deps.store, assignment.collectionId, now);
		created.push({
			id: memoryId,
			collectionTitle: assignment.title,
			note: collectionTierNote(assignment)
		});
	}
	if (created.length === 0) return {
		status: "ok",
		message: "相同记忆已存在，未重复写入。",
		...duplicateIds[0] ? { id: duplicateIds[0] } : {}
	};
	const first = created[0];
	const skipped = duplicateIds.length > 0 ? `其中 ${duplicateIds.length} 条已存在，未重复写入。` : "";
	return {
		status: "ok",
		id: first.id,
		message: split ? `已拆分为 ${created.length} 条记忆，分别归入：${created.map((row) => row.collectionTitle ? `「${row.collectionTitle}」` : "未归集").join("、")}。${skipped}` : `已记住（v1）${first.note ? `（${first.note}）` : ""}。${skipped}`
	};
}
async function updateMemory(deps, cwd, id, text, key, title, tags) {
	const workspaceKey = workspaceKeyOf(cwd);
	const record = deps.store.memories.get(id);
	if (!record || record.workspaceKey !== workspaceKey) return {
		status: "error",
		message: "记忆不存在或不属于当前工作区。"
	};
	const body = String(text ?? "").trim();
	if (!body) return {
		status: "error",
		message: "记忆文本不能为空。"
	};
	const verdict = assessConclusion(body);
	if (!verdict.ok) return {
		status: "error",
		message: verdict.message
	};
	const result = await updateMemoryVersioned(deps.store, workspaceKey, id, {
		text: body,
		...key !== void 0 ? { key: key.trim() || void 0 } : {},
		...title !== void 0 ? { title: String(title).trim().slice(0, 48) || deriveTitle(body) } : {},
		...tags !== void 0 ? { tags: mergeTags(normalizeTags(tags), tagsOfBody(body)) } : {}
	});
	if (!result) return {
		status: "error",
		message: "记忆不存在或不属于当前工作区。"
	};
	if (result.status === "unchanged") return {
		status: "ok",
		message: `内容没有变化，未升版（当前 v${result.version}）。`,
		id
	};
	return {
		status: "ok",
		message: `已更新到 v${result.version}（旧版本已归档）。`,
		id
	};
}
async function deleteMemory(deps, cwd, id) {
	const workspaceKey = workspaceKeyOf(cwd);
	const record = deps.store.memories.get(id);
	if (!record || record.workspaceKey !== workspaceKey) return {
		status: "error",
		message: "记忆不存在或不属于当前工作区。"
	};
	await deps.store.memories.delete(id);
	return {
		status: "ok",
		message: "已删除。",
		id
	};
}
async function setMemoryStatus(deps, cwd, id, status) {
	const workspaceKey = workspaceKeyOf(cwd);
	const record = deps.store.memories.get(id);
	if (!record || record.workspaceKey !== workspaceKey) return {
		status: "error",
		message: "记忆不存在或不属于当前工作区。"
	};
	if (status !== "active" && status !== "superseded") return {
		status: "error",
		message: "status 仅支持 active / superseded。"
	};
	await deps.store.memories.update(id, (r) => ({
		...r,
		status,
		updatedAt: Date.now()
	}));
	return {
		status: "ok",
		message: status === "active" ? "已启用。" : "已停用。",
		id
	};
}
function listMemoryCollections(deps, cwd) {
	const workspaceKey = workspaceKeyOf(cwd);
	const stats = /* @__PURE__ */ new Map();
	for (const [, record] of deps.store.memories.entries()) {
		if (record.workspaceKey !== workspaceKey) continue;
		const id = record.collectionId ?? "";
		const row = stats.get(id) ?? {
			count: 0,
			latest: 0
		};
		row.count += 1;
		if (record.updatedAt > row.latest) row.latest = record.updatedAt;
		stats.set(id, row);
	}
	const rows = [];
	for (const [id, collection] of listCollections(deps.store, workspaceKey)) {
		const row = stats.get(id) ?? {
			count: 0,
			latest: collection.updatedAt
		};
		rows.push({
			id,
			title: collection.title,
			tags: [...collection.keywords],
			summary: collection.summary,
			count: row.count,
			latestUpdatedAt: row.latest,
			status: collection.status,
			createdAt: collection.createdAt,
			updatedAt: collection.updatedAt
		});
	}
	const loose = stats.get("");
	if (loose && loose.count > 0) rows.push({
		id: "",
		title: UNGROUPED_TITLE,
		tags: [],
		summary: "",
		count: loose.count,
		latestUpdatedAt: loose.latest,
		status: "active",
		createdAt: 0,
		updatedAt: loose.latest
	});
	rows.sort((a, b) => b.latestUpdatedAt - a.latestUpdatedAt || a.title.localeCompare(b.title));
	return rows;
}
function listMemoriesByCollection(deps, cwd, collectionId, query, limit) {
	const workspaceKey = workspaceKeyOf(cwd);
	const wanted = collectionId ?? "";
	const tokens = query ? new Set(tokenize$1(query)) : /* @__PURE__ */ new Set();
	const collections = new Map(listCollections(deps.store, workspaceKey));
	const rows = [];
	for (const [id, record] of deps.store.memories.entries()) {
		if (record.workspaceKey !== workspaceKey) continue;
		if ((record.collectionId ?? "") !== wanted) continue;
		const titleBag = new Set(tokenize$1(record.title ?? ""));
		const tagBag = new Set(tokenize$1(record.keywords.join(" ")));
		const bodyBag = new Set(tokenize$1(`${record.text} ${record.key ?? ""}`));
		let score = 0;
		for (const token of tokens) if (titleBag.has(token)) score += 4;
		else if (tagBag.has(token)) score += 3;
		else if (bodyBag.has(token)) score += 1;
		if (tokens.size > 0 && score === 0) continue;
		const collection = record.collectionId ? collections.get(record.collectionId) : void 0;
		rows.push({
			score,
			view: {
				id,
				title: record.title,
				tags: record.keywords,
				text: record.text,
				key: record.key,
				status: record.status,
				sourceSessionId: record.sourceSessionId,
				createdAt: record.createdAt,
				updatedAt: record.updatedAt,
				version: currentVersionOf(record),
				...collection ? {
					collectionId: record.collectionId,
					collectionTitle: collection.title,
					collectionTags: [...collection.keywords]
				} : {}
			}
		});
	}
	rows.sort((a, b) => b.score - a.score || b.view.updatedAt - a.view.updatedAt);
	const cap = Math.max(1, Math.min(200, Number(limit) || 100));
	return rows.slice(0, cap).map((row) => row.view);
}
function getMemoryDetail(deps, cwd, id) {
	const workspaceKey = workspaceKeyOf(cwd);
	const record = deps.store.memories.get(id);
	if (!record || record.workspaceKey !== workspaceKey) return void 0;
	const collections = new Map(listCollections(deps.store, workspaceKey));
	const collection = record.collectionId ? collections.get(record.collectionId) : void 0;
	return {
		view: {
			id,
			title: record.title,
			tags: record.keywords,
			text: record.text,
			key: record.key,
			status: record.status,
			sourceSessionId: record.sourceSessionId,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
			version: currentVersionOf(record),
			...collection ? {
				collectionId: record.collectionId,
				collectionTitle: collection.title,
				collectionTags: [...collection.keywords]
			} : {}
		},
		versions: memoryHistoryOf(deps.store, id).map((row) => ({
			version: row.version,
			updatedAt: row.updatedAt,
			title: row.title ?? "",
			tags: [...row.tags ?? []],
			text: row.text,
			changeType: row.changeType,
			...row.collectionId ? { collectionId: row.collectionId } : {}
		}))
	};
}
function suggestMemoryShape(text) {
	const body = String(text ?? "").trim();
	return {
		title: deriveTitle(body),
		tags: mergeTags([], tagsOfBody(body))
	};
}
// src/failure-suggestions.ts
/**
* A deterministic model/quota/auth/route failure (or an already-classified
* non-retryable one) cannot be resumed on the original model: the recovery UI
* must make a model choice mandatory instead of offering "keep current".
*/
function mustSwitchModelOf(failure) {
	if (!failure) return false;
	if (failure.needsModelChange) return true;
	return Boolean(failure.category) && failure.retryable === false;
}
/**
* Machine keys (`branch.failure.suggestion.*`) for the failure recovery card.
* Derived solely from structured fields so host and client never diverge.
*/
function failureSuggestionKeys(failure, hasBlockingQuestion) {
	const keys = [];
	if (!failure.canResume) keys.push("noResume");
	else if (mustSwitchModelOf(failure)) keys.push("modelChange");
	else if (failure.cutOff || failure.status === "interrupted") keys.push("interrupted");
	else if (failure.retryable) keys.push("retryable");
	else keys.push("generic");
	if (hasBlockingQuestion) keys.push("blocking");
	keys.push("ignore");
	return keys;
}
// src/panel/types.ts
const panelTitleLogger = {
	warn: (msg) => console.warn(msg),
	info: (msg) => console.info(msg)
};
// src/panel/sessions.ts
const resumedChatHandles = /* @__PURE__ */ new Map();
let createMessage;
async function messageFactory() {
	if (!createMessage) createMessage = (await loadHostModule("@deepseek-ai/dsh-llm")).createUserMessage;
	return createMessage;
}
function buildTopicSetOpening(store, topicSetIds, message) {
	const body = String(message ?? "").trim();
	if (!body) return "";
	const sets = topicSetIds.map((id) => store.topicsets.get(id)).filter((record) => !!record);
	const titles = sets.map((record) => record.title).join("、");
	const tags = [...new Set(sets.flatMap((record) => record.keywords))].filter(Boolean);
	const summary = sets.map((record) => record.summary).filter(Boolean).join(" ");
	return [
		`[supermemory-topic-set] 话题集：${titles}${tags.length > 0 ? ` ｜标签: ${tags.join("、")}` : ""}`,
		...summary ? [`话题集梗概：${summary}`] : [],
		"",
		`用户开场：${body}`
	].join("\n");
}
function hostRuntimeState(ctx, sessionId) {
	if (!ctx) return {
		known: false,
		running: false,
		attached: false
	};
	const getter = ctx;
	const agents = (typeof getter.get === "function" ? getter.get("agents") : void 0) ?? getter.agents;
	const sessions = (typeof getter.get === "function" ? getter.get("sessions") : void 0) ?? getter.sessions;
	if (!Boolean(typeof agents?.get === "function" || typeof sessions?.get === "function")) return {
		known: false,
		running: false,
		attached: false
	};
	let agent;
	try {
		agent = agents?.get?.(sessionId);
	} catch {
		agent = void 0;
	}
	let sessionObj;
	try {
		sessionObj = sessions?.get?.(sessionId);
	} catch {
		sessionObj = void 0;
	}
	return {
		known: true,
		running: agent?.status === "running",
		attached: Boolean(agent || sessionObj)
	};
}
function branchDispatchStatusMap(store) {
	const grouped = /* @__PURE__ */ new Map();
	for (const [, row] of store.dispatches.entries()) {
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId) continue;
		const list = grouped.get(branchId);
		if (list) list.push(row);
		else grouped.set(branchId, [row]);
	}
	const out = /* @__PURE__ */ new Map();
	for (const [branchId, rows] of grouped.entries()) {
		if (rows.some((row) => isOpenDispatch(row))) {
			out.set(branchId, "working");
			continue;
		}
		const latest = [...rows].sort(compareDispatchesNewestFirst)[0];
		if (latest && isUnresolvedFailure(latest)) out.set(branchId, "failed");
		else out.set(branchId, "idle");
	}
	return out;
}
function topicSetIndexes(store) {
	return {
		hubCounts: hubsByBranch(store),
		latestTasks: latestTaskByBranch(store),
		branchMeta: latestBranchMeta(store),
		dispatchStatuses: branchDispatchStatusMap(store)
	};
}
function topicSetViewOf(store, id, topicSet, ctx, indexes) {
	if (!topicSet) return {
		id,
		title: id,
		tags: [],
		summary: "",
		sessions: 0,
		live: 0,
		idle: 0,
		failed: 0,
		offline: 0,
		branches: []
	};
	const { hubCounts, latestTasks, branchMeta, dispatchStatuses } = indexes ?? topicSetIndexes(store);
	let liveCount = 0;
	let idleCount = 0;
	let failedCount = 0;
	let offlineCount = 0;
	const branches = topicSet.members.map((m) => {
		const isBranch = m.kind === "fork" || isPluginBranchId(m.sessionId);
		const hubCount = isBranch ? hubCounts.get(m.sessionId)?.length : void 0;
		const meta = branchMeta.get(m.sessionId);
		const runtime = hostRuntimeState(ctx, m.sessionId);
		const dispStatus = isBranch ? dispatchStatuses.get(m.sessionId) : void 0;
		let status;
		if (isBranch) {
			if (dispStatus === "working" || runtime.running) status = "working";
			else if (dispStatus === "failed") status = "failed";
			else if (dispStatus === "idle") status = "idle";
			else if (runtime.known) status = runtime.attached ? "idle" : "offline";
			else status = "unknown";
		} else if (runtime.running) status = "live";
		else if (runtime.known) status = runtime.attached ? "idle" : "offline";
		else status = m.status === "live" ? "unknown" : "offline";
		if (status === "working" || status === "live") liveCount += 1;
		else if (status === "failed") failedCount += 1;
		else if (status === "idle") idleCount += 1;
		else if (status === "offline") offlineCount += 1;
		return {
			sessionId: m.sessionId,
			kind: isBranch ? "fork" : "root",
			title: (isBranch ? meta?.title : "") || m.title,
			status,
			...m.model ? { model: m.model } : {},
			...isBranch ? {
				topicSetId: id,
				topicSetTitle: topicSet.title
			} : {},
			...hubCount ? { hubs: hubCount } : {},
			...isBranch && latestTasks.get(m.sessionId) ? { task: taskExcerpt(latestTasks.get(m.sessionId), 48) } : {},
			...isBranch && meta && meta.tags.length > 0 ? { tags: [...meta.tags] } : {}
		};
	});
	return {
		id,
		title: topicSet.title,
		tags: topicSet.keywords,
		summary: topicSet.summary,
		sessions: topicSet.members.length,
		live: liveCount,
		idle: idleCount,
		failed: failedCount,
		offline: offlineCount,
		status: topicSet.status,
		branches,
		...topicSet.defaultModel ? { model: `${topicSet.defaultModel.provider}/${topicSet.defaultModel.model}` } : {}
	};
}
function listTopicSets(deps, cwd) {
	const workspaceKey = workspaceKeyOf(cwd);
	const indexes = topicSetIndexes(deps.store);
	return listTopicSets$1(deps.store, workspaceKey).map(([id, topicSet]) => topicSetViewOf(deps.store, id, topicSet, deps.ctx, indexes));
}
function hubState(deps, cwd, sessionId) {
	const workspaceKey = workspaceKeyOf(cwd);
	const topicSetIndexesForHub = topicSetIndexes(deps.store);
	const topicSets = listTopicSets$1(deps.store, workspaceKey).map(([id, topicSet]) => topicSetViewOf(deps.store, id, topicSet, deps.ctx, topicSetIndexesForHub));
	const collections = new Map(listCollections(deps.store, workspaceKey));
	const memories = [];
	for (const [id, record] of deps.store.memories.entries()) {
		if (record.workspaceKey !== workspaceKey) continue;
		const collection = record.collectionId ? collections.get(record.collectionId) : void 0;
		memories.push({
			id,
			title: record.title,
			tags: record.keywords,
			text: record.text,
			key: record.key,
			status: record.status,
			sourceSessionId: record.sourceSessionId,
			createdAt: record.createdAt,
			updatedAt: record.updatedAt,
			version: currentVersionOf(record),
			...collection ? {
				collectionId: record.collectionId,
				collectionTitle: collection.title,
				collectionTags: [...collection.keywords]
			} : {}
		});
	}
	memories.sort((a, b) => b.updatedAt - a.updatedAt);
	let requirements = 0;
	for (const [, record] of deps.store.requirements.entries()) if (record.workspaceKey === workspaceKey && record.status === "open") requirements++;
	const ownSetIds = topicSetIdsOf(deps.store, workspaceKey);
	let episodes = 0;
	for (const [, episode] of deps.store.episodes.entries()) if (episode.topicSetId && ownSetIds.has(episode.topicSetId)) episodes++;
	let dispatches = 0;
	for (const [, record] of deps.store.dispatches.entries()) {
		if (record.status === "delivered" || record.status === "failed" || record.status === "interrupted") continue;
		if (record.topicSetId && !ownSetIds.has(record.topicSetId)) continue;
		dispatches++;
	}
	let tools = 0;
	for (const entry of capabilityRows(deps.store, workspaceKey)) {
		const record = entry.record;
		if (isShellUnit(record)) continue;
		if (record.kind === "proposal" && (record.proposalStatus !== "pending" || entry.row.status === "retired")) continue;
		tools++;
	}
	return {
		sessionId,
		workspaceKey,
		topicSets,
		memories,
		counts: {
			memories: memories.length,
			requirements,
			episodes,
			dispatches,
			tools
		}
	};
}
function listHubSessions(deps, cwd) {
	return listHubSessions$1(deps.ctx, deps.store, cwd);
}
function listHubBranches(deps, cwd, hubSessionId, limit = 20) {
	const id = String(hubSessionId ?? "").trim();
	if (!id) return [];
	const workspaceKey = workspaceKeyOf(cwd);
	return listHubBranches$1(deps.store, id, limit).filter((row) => {
		if (!row.topicSetId) return true;
		const topicSet = deps.store.topicsets.get(row.topicSetId);
		return !topicSet || topicSet.workspaceKey === workspaceKey;
	});
}
async function renameSessionTitle(deps, cwd, sessionId, title) {
	const id = String(sessionId ?? "").trim();
	if (!id) return {
		status: "error",
		message: "缺少会话 id。"
	};
	const ctx = deps.ctx;
	if (!ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法改名。"
	};
	const validated = validateManualTitle(String(title ?? ""));
	if (!validated.ok) return {
		status: "error",
		message: validated.error
	};
	const row = titleRow(deps.store, id);
	const kind = titleKindOf(deps.store, id, row?.kind);
	const result = await renameSessionWithDurables({
		ctx,
		store: deps.store,
		logger: panelTitleLogger
	}, {
		sessionId: id,
		title: validated.title,
		workspaceKey: row?.workspaceKey || workspaceKeyOf(cwd),
		kind,
		defer: true
	});
	if (result.outcome === "skipped" && result.reason === "session-not-live") return {
		status: "error",
		message: "会话未运行：打开该会话后再重命名（不会在后台恢复会话）。",
		id,
		needsOpen: true
	};
	if (result.outcome === "host" || result.outcome === "fallback" || result.outcome === "already") return {
		status: "ok",
		message: "已重命名为「" + result.title + "」。",
		id
	};
	return {
		status: "error",
		message: "重命名失败：" + (result.reason ?? "宿主未接受该标题"),
		id
	};
}
async function resetSessionTitle(deps, cwd, sessionId) {
	const id = String(sessionId ?? "").trim();
	if (!id) return {
		status: "error",
		message: "缺少会话 id。"
	};
	const ctx = deps.ctx;
	if (!ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法恢复自动命名。"
	};
	const row = titleRow(deps.store, id);
	const kind = titleKindOf(deps.store, id, row?.kind);
	const result = await resetSessionWithDurables({
		ctx,
		store: deps.store,
		logger: panelTitleLogger
	}, {
		sessionId: id,
		workspaceKey: row?.workspaceKey || workspaceKeyOf(cwd),
		kind,
		defer: true
	});
	if (result.outcome === "skipped") {
		if (result.reason === "no-auto-title") return {
			status: "error",
			message: "没有可恢复的自动标题（该会话尚未记录自动命名）；请直接重命名。",
			id
		};
		if (result.reason === "session-not-live") return {
			status: "error",
			message: "会话未运行：打开会话后再恢复自动命名（不会在后台恢复会话）。",
			id,
			needsOpen: true
		};
		if (result.reason === "no-row") return {
			status: "error",
			message: "该会话没有命名记录，无法恢复自动命名。",
			id
		};
	}
	if (result.outcome === "host" || result.outcome === "fallback" || result.outcome === "already") return {
		status: "ok",
		message: "已恢复自动命名：「" + result.title + "」。",
		id
	};
	return {
		status: "error",
		message: "恢复自动命名失败：" + (result.reason ?? "宿主未接受该标题"),
		id
	};
}
async function repairSessionTitle(deps, cwd, sessionId) {
	const id = String(sessionId ?? "").trim();
	if (!id) return {
		status: "error",
		message: "缺少会话 id。"
	};
	const ctx = deps.ctx;
	if (!ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法修复标题。"
	};
	if (!isSessionLive(ctx, id)) return {
		status: "ok",
		message: "会话未运行：打开该会话后会自动修复标题（不会在后台恢复会话）。",
		id,
		needsOpen: true
	};
	const row = titleRow(deps.store, id);
	if (row?.state === "user-locked") return {
		status: "error",
		message: "标题已被人工锁定；请使用「恢复自动命名」。",
		id
	};
	const workspace = row?.workspaceKey || workspaceKeyOf(cwd);
	const kind = titleKindOf(deps.store, id, row?.kind);
	const host = readHostTitle(ctx, id)?.title ?? "";
	if (!row && host && !isNeutralTitle(host, workspace) && !isLegacyHubTitle(host)) return {
		status: "ok",
		message: "当前标题已包含主题，无需修复。",
		id
	};
	let result = await reconcileSessionTitle({
		ctx,
		store: deps.store,
		logger: panelTitleLogger
	}, id, {
		reason: "panel-repair",
		defer: true
	});
	if (!result) {
		const mirror = hubRecord(deps.store, id)?.title ?? "";
		const target = mirror && !isNeutralTitle(mirror, workspace) ? clipTitleBytes(mirror) : row?.autoTitle || row?.desiredTitle || (kind === "hub" ? composeHubTitle(workspace, "") : memberTitleOf(deps.store, id));
		if (!target) return {
			status: "error",
			message: "没有可修复的标题（没有镜像或自动标题）。",
			id
		};
		result = await applySessionTitle({
			ctx,
			store: deps.store,
			logger: panelTitleLogger
		}, {
			sessionId: id,
			workspaceKey: workspace,
			kind,
			explicitTitle: target,
			source: "reconcile",
			force: true,
			defer: true
		});
	}
	if (result.outcome === "host" || result.outcome === "fallback" || result.outcome === "already") return {
		status: "ok",
		message: "已修复标题：「" + result.title + "」。",
		id
	};
	if (result.outcome === "locked") return {
		status: "error",
		message: "宿主标题已被外部改名，已标记为用户锁定；可用「恢复自动命名」。",
		id
	};
	return {
		status: "error",
		message: "修复失败：" + (result.reason ?? result.outcome),
		id
	};
}
function listAllTopicSets(deps, cwd) {
	const workspaceKey = workspaceKeyOf(cwd);
	const rows = [];
	const ordered = [];
	for (const [id, topicSet] of deps.store.topicsets.entries()) {
		if (topicSet.workspaceKey !== workspaceKey) continue;
		ordered.push([id, topicSet]);
	}
	ordered.sort((a, b) => (a[1].status === "archived" ? 1 : 0) - (b[1].status === "archived" ? 1 : 0) || b[1].lastActiveAt - a[1].lastActiveAt);
	const indexes = topicSetIndexes(deps.store);
	for (const [id, topicSet] of ordered) rows.push(topicSetViewOf(deps.store, id, topicSet, deps.ctx, indexes));
	return rows;
}
function listAllBranches(deps, cwd, topicSetId, limit = 100) {
	const workspaceKey = workspaceKeyOf(cwd);
	const setId = String(topicSetId ?? "").trim();
	const rows = listWorkspaceBranches(deps.store, workspaceKey, limit);
	return setId ? rows.filter((row) => row.topicSetId === setId) : rows;
}
const DEFAULT_RECENT_BRANCH_WINDOW_MS = 6e5;
const RECENT_BRANCH_LIMIT = 12;
const COMPLETED_BRANCH_LIMIT = 50;
/**
* Live snapshot for the DSH right-sidebar branch overview.
*
* Returns BOTH hub-scoped (`hubSessionId`) and workspace-scoped lists in one
* lightweight call, partitioned cleanly into running / failed / completed (all
* branches dispatched by the hub or workspace) plus the recent window.
*/
function listRunningBranches(deps, cwd, hubSessionId, recentWindowMs = DEFAULT_RECENT_BRANCH_WINDOW_MS) {
	const now = Date.now();
	const workspaceKey = workspaceKeyOf(cwd);
	const hubId = String(hubSessionId ?? "").trim();
	const windowMs = Number.isFinite(Number(recentWindowMs)) && Number(recentWindowMs) >= 0 ? Number(recentWindowMs) : DEFAULT_RECENT_BRANCH_WINDOW_MS;
	if (!workspaceKey) return {
		hubRunning: [],
		hubFailed: [],
		hubCompleted: [],
		hubRecent: [],
		workspaceRunning: [],
		workspaceFailed: [],
		workspaceCompleted: [],
		workspaceRecent: [],
		now
	};
	const allRows = listWorkspaceBranches(deps.store, workspaceKey, 200);
	const branchIds = new Set(allRows.map((row) => row.branchSessionId));
	const openStart = /* @__PURE__ */ new Map();
	const latestRow = /* @__PURE__ */ new Map();
	for (const [, row] of deps.store.dispatches.entries()) {
		const branchId = String(row.branchSessionId ?? "");
		if (!branchId || !branchIds.has(branchId)) continue;
		if (isOpenDispatch(row)) {
			const prev = openStart.get(branchId);
			const created = Number(row.createdAt) || Number(row.updatedAt) || now;
			if (prev === void 0 || created < prev) openStart.set(branchId, created);
		}
		const prevLatest = latestRow.get(branchId);
		if (!prevLatest || compareDispatchesNewestFirst(row, prevLatest) < 0) latestRow.set(branchId, row);
	}
	const workspaceRunning = [];
	const workspaceFailed = [];
	const workspaceCompleted = [];
	const workspaceRecent = [];
	for (const row of allRows) {
		const liveRunning = hostRuntimeState(deps.ctx, row.branchSessionId).running;
		const status = row.status === "working" || liveRunning ? "working" : row.status;
		const latest = latestRow.get(row.branchSessionId);
		const startedAt = openStart.get(row.branchSessionId) ?? (Number(latest?.createdAt) || Number(row.lastActivityAt) || now);
		let failureReason;
		let failureReasonKey;
		let failureReasonParams;
		let canQuickResume;
		if (status === "failed" && latest && isUnresolvedFailure(latest)) {
			const explained = explainFailureReason(latest);
			failureReason = explained.reason;
			failureReasonKey = explained.reasonKey;
			failureReasonParams = explained.reasonParams;
			const category = latest.errorCategory;
			const deterministic = isDeterministicCategory(category);
			const cutOff = isCutOffDispatch(latest);
			const retryable = typeof latest.errorRetryable === "boolean" ? latest.errorRetryable : cutOff;
			canQuickResume = (!latest.resumedBy || Boolean(deps.store.dispatches.get(latest.resumedBy)?.status === "failed")) && !mustSwitchModelOf({
				...category ? { category } : {},
				retryable,
				needsModelChange: deterministic
			});
		}
		let openQuestions = 0;
		let latestQuestionAt = 0;
		for (const qid of questionIdsForBranch(deps.store, row.branchSessionId)) {
			const q = deps.store.questions.get(qid);
			if (!q || q.branchSessionId !== row.branchSessionId || q.status !== "open") continue;
			const qOwner = questionWorkspaceKey(deps.store, q);
			if (qOwner && qOwner !== workspaceKey) continue;
			openQuestions += 1;
			const qAt = Number(q.createdAt) || 0;
			if (qAt > latestQuestionAt) latestQuestionAt = qAt;
		}
		const item = {
			branchSessionId: row.branchSessionId,
			title: row.title,
			tags: [...row.tags],
			task: row.task,
			status,
			liveRunning,
			openDispatches: row.openDispatches,
			dispatches: row.dispatches,
			startedAt,
			lastActivityAt: row.lastActivityAt,
			hubSessionId: row.hubSessionId,
			hubs: [...row.hubs],
			shared: row.shared,
			...row.topicSetId ? { topicSetId: row.topicSetId } : {},
			...row.topicSetTitle ? { topicSetTitle: row.topicSetTitle } : {},
			...row.groupId ? { groupId: row.groupId } : {},
			...latest?.model ? { model: latest.model } : {},
			...latest?.capability ? { capability: latest.capability } : {},
			...failureReason ? { failureReason } : {},
			...failureReasonKey ? { failureReasonKey } : {},
			...failureReasonParams ? { failureReasonParams } : {},
			...canQuickResume !== void 0 ? { canQuickResume } : {},
			...openQuestions > 0 ? {
				openQuestions,
				latestQuestionAt
			} : {}
		};
		if (status === "working") workspaceRunning.push(item);
		else if (status === "failed") {
			workspaceFailed.push(item);
			if (windowMs > 0 && row.lastActivityAt >= now - windowMs) workspaceRecent.push(item);
		} else {
			workspaceCompleted.push(item);
			if (windowMs > 0 && row.lastActivityAt >= now - windowMs) workspaceRecent.push(item);
		}
	}
	workspaceRunning.sort((a, b) => b.startedAt - a.startedAt || b.lastActivityAt - a.lastActivityAt);
	workspaceFailed.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
	workspaceCompleted.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
	workspaceRecent.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
	if (workspaceCompleted.length > COMPLETED_BRANCH_LIMIT) workspaceCompleted.length = COMPLETED_BRANCH_LIMIT;
	if (workspaceRecent.length > RECENT_BRANCH_LIMIT) workspaceRecent.length = RECENT_BRANCH_LIMIT;
	const belongsToHub = (item) => Boolean(hubId && (item.hubSessionId === hubId || item.hubs.includes(hubId)));
	return {
		hubRunning: hubId ? workspaceRunning.filter(belongsToHub) : [],
		hubFailed: hubId ? workspaceFailed.filter(belongsToHub) : [],
		hubCompleted: hubId ? workspaceCompleted.filter(belongsToHub) : [],
		hubRecent: hubId ? workspaceRecent.filter(belongsToHub) : [],
		workspaceRunning,
		workspaceFailed,
		workspaceCompleted,
		workspaceRecent,
		now
	};
}
/**
* Resolve the workspace a dispatch/question row belongs to.
*
* A dispatch row carries no workspace field of its own (the durable schema keys
* the topic set, not the dispatch), so ownership is derived in priority order:
* the row's own `workspaceKey` when present (fixtures / newer media), the owning
* topic set, the hub that dispatched it, and finally the branch naming row.
* `undefined` means "no provable owner" and keeps legacy behaviour (visible), so
* an old row without any workspace evidence never disappears from its own region.
*/
function rowWorkspaceKey(store, row) {
	const direct = String(row.workspaceKey ?? "").trim();
	if (direct) return direct;
	if (row.topicSetId) {
		const topicSet = store.topicsets.get(row.topicSetId);
		if (topicSet?.workspaceKey) return topicSet.workspaceKey;
	}
	if (row.hubSessionId) {
		const hub = store.hubs?.get?.(row.hubSessionId);
		if (hub?.workspaceKey) return hub.workspaceKey;
	}
	const branchId = String(row.branchSessionId ?? "").trim();
	if (branchId) {
		const naming = store.sessionTitles?.get?.(branchId);
		if (naming?.workspaceKey) return naming.workspaceKey;
	}
}
/** True unless the row provably belongs to ANOTHER workspace. */
function rowVisibleToWorkspace(store, workspaceKey, row) {
	const owner = rowWorkspaceKey(store, row);
	return !owner || owner === workspaceKey;
}
/** A question's workspace: the dispatch it hangs off first, then its own fields. */
function questionWorkspaceKey(store, question) {
	if (question.dispatchId) {
		const dispatchRow = store.dispatches.get(question.dispatchId);
		if (dispatchRow) {
			const owner = rowWorkspaceKey(store, dispatchRow);
			if (owner) return owner;
		}
	}
	return rowWorkspaceKey(store, question);
}
function partialFromOutbox(store, dispatchId) {
	const payload = store.outbox.get("dlv-" + dispatchId)?.payload ?? "";
	const at = payload.indexOf("已完成部分：");
	if (at < 0) return "";
	return (payload.slice(at + 6).split("\n")[0] ?? "").trim();
}
/**
* Explain a failed dispatch's reason without inventing provider evidence.
*
* A real `errorMessage` (the provider's own words) is returned untouched and
* never gets a `reasonKey`. Only the fallback branches below are synthesized:
* they carry a stable machine key so the panel can localize them, while `reason`
* stays as the host-side fallback for an unknown key / an old client.
*/
function explainFailureReason(row) {
	const msg = String(row.errorMessage ?? "").trim();
	if (msg) return { reason: msg };
	const reason = String(row.turnEndReason ?? "").trim();
	if (/resume-wake-failed/i.test(reason)) return {
		reason: "续跑唤醒分支失败：原分支可能未就绪、缺少模型配置或唤醒超时。",
		reasonKey: "resumeWakeFailed"
	};
	if (/aborted/i.test(reason)) return {
		reason: "分支执行被中止（可能由手动停止、插件重载或宿主关闭触发）。",
		reasonKey: "aborted"
	};
	if (/silent/i.test(reason)) return {
		reason: "分支长时间无活动输出，超时后被判定为中断。",
		reasonKey: "silent"
	};
	if (/branch-died/i.test(reason)) return {
		reason: "重启后原分支进程已退出，未完成当前任务。",
		reasonKey: "branchDied"
	};
	if (/max-tokens/i.test(reason)) return {
		reason: "模型单次回复达到最大 token 上限而被截断。",
		reasonKey: "maxTokens"
	};
	if (/error/i.test(reason)) return {
		reason: "分支执行过程中发生错误（具体输出请点击「浏览完整内容」查看）。",
		reasonKey: "branchError"
	};
	if (row.status === "interrupted") return reason ? {
		reason: `任务执行中断（${reason}）。`,
		reasonKey: "interrupted",
		reasonParams: { reason }
	} : {
		reason: "任务执行过程中被中断，会话日志已保留。",
		reasonKey: "interruptedNoReason"
	};
	return reason ? {
		reason: `分支以失败状态结束（${reason}）。`,
		reasonKey: "failed",
		reasonParams: { reason }
	} : {
		reason: "分支执行失败，请点击「浏览完整内容」查看最后一条错误日志。",
		reasonKey: "failedNoReason"
	};
}
function createBranchTableIndex(extractBranchIds) {
	const indexes = /* @__PURE__ */ new WeakMap();
	const hooked = /* @__PURE__ */ new WeakSet();
	const signatureOf = (row) => {
		if (!row) return "";
		return extractBranchIds(row).join("\0");
	};
	const hookTable = (table) => {
		const target = table;
		if (!target || typeof target !== "object" || hooked.has(target)) return;
		hooked.add(target);
		const markDirty = () => {
			const cached = indexes.get(target);
			if (cached) cached.dirty = true;
		};
		for (const method of [
			"put",
			"delete",
			"deleteMany"
		]) {
			const orig = target[method];
			if (typeof orig !== "function") continue;
			try {
				target[method] = function wrappedTableMutation(...args) {
					markDirty();
					return orig.apply(this, args);
				};
			} catch {}
		}
		const origUpdate = target.update;
		if (typeof origUpdate === "function") try {
			target.update = function wrappedTableUpdate(...args) {
				const key = typeof args[0] === "string" ? args[0] : "";
				const getter = typeof target.get === "function" ? target.get : void 0;
				const beforeSig = key && getter ? signatureOf(getter.call(this, key)) : null;
				const result = origUpdate.apply(this, args);
				const checkAfter = () => {
					if (!key || !getter || beforeSig === null) {
						markDirty();
						return;
					}
					const afterSig = signatureOf(getter.call(this, key));
					if (beforeSig !== afterSig) markDirty();
				};
				if (result && typeof result.then === "function") return result.then((val) => {
					checkAfter();
					return val;
				});
				checkAfter();
				return result;
			};
		} catch {}
	};
	return { idsFor(table, branchSessionId) {
		const tableObj = table;
		hookTable(tableObj);
		const size = typeof table.size === "number" ? table.size : -1;
		let entry = indexes.get(tableObj);
		if (!entry || entry.dirty || size >= 0 && entry.size !== size) {
			const byBranch = /* @__PURE__ */ new Map();
			for (const [rowId, row] of table.entries()) for (const branchId of extractBranchIds(row)) {
				if (!branchId) continue;
				const bucket = byBranch.get(branchId);
				if (bucket) bucket.push(rowId);
				else byBranch.set(branchId, [rowId]);
			}
			entry = {
				byBranch,
				size: size >= 0 ? size : byBranch.size,
				dirty: false
			};
			indexes.set(tableObj, entry);
		}
		return entry.byBranch.get(branchSessionId) ?? [];
	} };
}
const dispatchBranchIndex = createBranchTableIndex((row) => {
	const id = String(row.branchSessionId ?? "");
	return id ? [id] : [];
});
const topicSetBranchIndex = createBranchTableIndex((row) => (row.members ?? []).map((member) => String(member.sessionId ?? "")).filter(Boolean));
const questionBranchIndex = createBranchTableIndex((row) => {
	const id = String(row.branchSessionId ?? "");
	return id ? [id] : [];
});
function dispatchIdsForBranch(store, branchSessionId) {
	return dispatchBranchIndex.idsFor(store.dispatches, branchSessionId);
}
function topicSetIdsForBranch(store, branchSessionId) {
	return topicSetBranchIndex.idsFor(store.topicsets, branchSessionId);
}
function questionIdsForBranch(store, branchSessionId) {
	return questionBranchIndex.idsFor(store.questions, branchSessionId);
}
function getBranchDetail(deps, cwd, branchSessionId) {
	const id = String(branchSessionId ?? "").trim();
	if (!id) return void 0;
	const workspaceKey = workspaceKeyOf(cwd);
	const dispatchEntries = [];
	for (const dispatchId of dispatchIdsForBranch(deps.store, id)) {
		const row = deps.store.dispatches.get(dispatchId);
		if (!row || String(row.branchSessionId ?? "") !== id) continue;
		if (!rowVisibleToWorkspace(deps.store, workspaceKey, row)) continue;
		dispatchEntries.push([dispatchId, row]);
	}
	dispatchEntries.sort((a, b) => compareDispatchesNewestFirst(a[1], b[1]));
	let memberRow;
	let memberSetId;
	let memberSetTitle;
	let memberSetRecord;
	for (const setId of topicSetIdsForBranch(deps.store, id)) {
		const topicSet = deps.store.topicsets.get(setId);
		if (!topicSet || topicSet.workspaceKey !== workspaceKey) continue;
		const found = topicSet.members.find((m) => m.sessionId === id);
		if (found) {
			memberRow = found;
			memberSetId = setId;
			memberSetTitle = topicSet.title;
			memberSetRecord = topicSet;
			break;
		}
	}
	const projected = dispatchEntries.length > 0 ? projectBranch(deps.store, id, dispatchEntries.map(([, row]) => row), memberRow && memberSetId && memberSetRecord ? {
		topicSetId: memberSetId,
		topicSet: memberSetRecord,
		member: memberRow
	} : null) : void 0;
	if (!projected && dispatchEntries.length === 0 && !memberRow) return void 0;
	const openQuestions = [];
	for (const qid of questionIdsForBranch(deps.store, id)) {
		const q = deps.store.questions.get(qid);
		if (!q || q.branchSessionId !== id || q.status !== "open") continue;
		const questionOwner = questionWorkspaceKey(deps.store, q);
		if (questionOwner && questionOwner !== workspaceKey) continue;
		openQuestions.push({
			id: qid,
			title: q.title,
			question: q.question,
			options: [...q.options ?? []],
			severity: q.severity,
			blocking: Boolean(q.blocking),
			...q.progress ? { progress: q.progress } : {},
			...q.defaultPlan ? { defaultPlan: q.defaultPlan } : {},
			createdAt: q.createdAt
		});
	}
	openQuestions.sort((a, b) => (b.blocking ? 1 : 0) - (a.blocking ? 1 : 0) || b.createdAt - a.createdAt);
	const latestDispatch = dispatchEntries[0]?.[1];
	const status = projected?.status ?? (dispatchEntries.some(([, row]) => isOpenDispatch(row)) ? "working" : latestDispatch && isUnresolvedFailure(latestDispatch) ? "failed" : "idle");
	const latestFailedEntry = dispatchEntries.find(([, row]) => isUnresolvedFailure(row));
	let failure;
	if (status === "failed" && latestFailedEntry) {
		const [failDispatchId, failRow] = latestFailedEntry;
		const category = failRow.errorCategory;
		const deterministic = isDeterministicCategory(category);
		const cutOff = isCutOffDispatch(failRow);
		const retryable = typeof failRow.errorRetryable === "boolean" ? failRow.errorRetryable : cutOff;
		const needsModelChange = deterministic;
		let partial = partialFromOutbox(deps.store, failDispatchId);
		if (!partial) {
			let bestEnd = -1;
			for (const [, ep] of deps.store.episodes.entries()) {
				if (ep.branchSessionId !== id && ep.sourceSessionId !== id) continue;
				if (!rowVisibleToWorkspace(deps.store, workspaceKey, {
					topicSetId: ep.topicSetId,
					branchSessionId: id
				})) continue;
				const end = Number(ep.timeEnd) || 0;
				if (end >= bestEnd && ep.summary) {
					bestEnd = end;
					partial = ep.summary;
				}
			}
		}
		const explainedReason = explainFailureReason(failRow);
		const canResume = !failRow.resumedBy || Boolean(deps.store.dispatches.get(failRow.resumedBy)?.status === "failed");
		failure = {
			dispatchId: failDispatchId,
			status: failRow.status,
			...failRow.errorStage ? {
				stage: failRow.errorStage,
				stageLabel: stageLabel(failRow.errorStage)
			} : {},
			...category ? {
				category,
				categoryLabel: categoryLabel(category)
			} : {},
			...failRow.errorCode ? { code: failRow.errorCode } : {},
			...failRow.turnEndReason ? { turnEndReason: failRow.turnEndReason } : {},
			reason: explainedReason.reason,
			...explainedReason.reasonKey ? { reasonKey: explainedReason.reasonKey } : {},
			...explainedReason.reasonParams ? { reasonParams: explainedReason.reasonParams } : {},
			...failRow.errorMessage ? { message: failRow.errorMessage } : {},
			...failRow.errorProvider ? { provider: failRow.errorProvider } : {},
			...failRow.errorModel ? { model: failRow.errorModel } : {},
			retryable,
			deterministic,
			occurredAt: failRow.errorAt ?? failRow.updatedAt ?? failRow.createdAt,
			...partial ? { partial } : {},
			canResume,
			needsModelChange,
			...cutOff ? { cutOff: true } : {},
			suggestions: failureSuggestionKeys({
				status: failRow.status,
				...category ? { category } : {},
				cutOff,
				retryable,
				needsModelChange,
				canResume
			}, openQuestions.some((q) => q.blocking))
		};
	}
	const runtime = hostRuntimeState(deps.ctx, id);
	const model = latestDispatch?.model || memberRow?.model || void 0;
	const capability = latestDispatch?.capability || memberRow?.capability || void 0;
	const createdAt = dispatchEntries.length > 0 ? dispatchEntries[dispatchEntries.length - 1][1].createdAt : memberRow?.lastActiveAt;
	const recentDispatches = dispatchEntries.slice(0, 30).map(([dispatchId, row]) => ({
		dispatchId,
		status: row.status,
		...row.title ? { title: row.title } : {},
		task: row.task,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
		...row.turnEndReason ? { turnEndReason: row.turnEndReason } : {},
		...row.errorCategory ? { errorCategory: row.errorCategory } : {},
		...row.errorMessage ? { errorMessage: row.errorMessage } : {},
		...row.model ? { model: row.model } : {},
		...row.capability ? { capability: row.capability } : {},
		...row.failureIgnoredAt ? { ignored: true } : {}
	}));
	const memberTags = Array.isArray(memberRow?.tags) ? memberRow.tags ?? [] : [];
	const mergedTags = [...new Set([...projected?.tags ?? [], ...memberTags].filter(Boolean))];
	return {
		branchSessionId: id,
		title: projected?.title || memberRow?.title || id,
		titleState: projected?.titleState ?? titleRow(deps.store, id)?.state ?? "",
		autoTitleAvailable: projected?.autoTitleAvailable ?? false,
		tags: mergedTags,
		status,
		online: runtime.attached,
		...projected?.topicSetId ?? memberSetId ? { topicSetId: projected?.topicSetId ?? memberSetId } : {},
		...projected?.topicSetTitle ?? memberSetTitle ? { topicSetTitle: projected?.topicSetTitle ?? memberSetTitle } : {},
		hubSessionId: projected?.hubSessionId ?? latestDispatch?.hubSessionId ?? "",
		hubs: projected?.hubs ?? (latestDispatch?.hubSessionId ? [latestDispatch.hubSessionId] : []),
		shared: projected?.shared ?? false,
		...projected?.groupId ? { groupId: projected.groupId } : {},
		...model ? { model } : {},
		...capability ? { capability } : {},
		...projected?.purpose || memberRow?.purpose ? { purpose: projected?.purpose || memberRow?.purpose } : {},
		...projected?.sealed || memberRow?.sealed ? { sealed: true } : {},
		...projected?.reuseCount ? { reuseCount: projected.reuseCount } : {},
		dispatches: projected?.dispatches ?? dispatchEntries.length,
		openDispatches: projected?.openDispatches ?? dispatchEntries.filter(([, row]) => isOpenDispatch(row)).length,
		lastActivityAt: projected?.lastActivityAt ?? latestDispatch?.updatedAt ?? memberRow?.lastActiveAt ?? 0,
		...createdAt ? { createdAt } : {},
		...failure ? { failure } : {},
		openQuestions,
		recentDispatches
	};
}
async function resumeBranch(deps, cwd, branchSessionId, options = {}) {
	if (!deps.ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法续跑分支。"
	};
	const id = String(branchSessionId ?? "").trim();
	if (!id) return {
		status: "error",
		message: "缺少分支会话 id。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	const candidates = [];
	for (const [dispatchId, row] of deps.store.dispatches.entries()) {
		if (String(row.branchSessionId ?? "") !== id) continue;
		if (!rowVisibleToWorkspace(deps.store, workspaceKey, row)) continue;
		if (row.status === "failed" || row.status === "interrupted") candidates.push([dispatchId, row]);
	}
	candidates.sort((a, b) => compareDispatchesNewestFirst(a[1], b[1]));
	const target = candidates[0];
	if (!target) return {
		status: "error",
		message: "该分支没有失败或中断的派发记录需要续跑。"
	};
	const [dispatchId, row] = target;
	const provider = String(options?.provider ?? "").trim();
	const modelId = String(options?.model ?? "").trim();
	const reasoningEffort = String(options?.reasoningEffort ?? "").trim();
	const model = provider && modelId ? {
		provider,
		model: modelId,
		...reasoningEffort ? { reasoningEffort } : {}
	} : void 0;
	const isDet = isDeterministicCategory(row.errorCategory);
	const result = await resumeDispatch({
		ctx: deps.ctx,
		store: deps.store,
		logger: panelTitleLogger
	}, dispatchId, {
		acceptFailure: true,
		...model ? { model } : { retrySameModel: options?.retrySameModel !== false && !isDet }
	});
	return result.status === "resumed" ? {
		status: "ok",
		message: result.message,
		...result.newDispatchId ? { id: result.newDispatchId } : {}
	} : {
		status: "error",
		message: result.message
	};
}
/**
* Dismiss/ignore unresolved failure records on a branch so it returns to `idle`
* and remains healthy/eligible for future hub dispatches (auto reuse, continue,
* fork) without deleting its dispatch history.
*
* R63 scope: only the *blocking* questions that belong to the failures being
* ignored are resolved (Question.dispatchId ∈ ignored dispatches). A branch's
* unrelated open questions keep their answers intact — the old code closed
* every open question of the branch, which silently threw away questions about
* other dispatches.
*
* `failureIgnoredAt` is only written on terminal failure rows
* (`isUnresolvedFailure`), so a running/queued dispatch is never touched: the
* operating state cannot be "ignored" through this path.
*/
async function ignoreBranchFailure(deps, cwd, branchSessionId) {
	const id = String(branchSessionId ?? "").trim();
	if (!id) return {
		status: "error",
		message: "缺少分支会话 id。"
	};
	const workspaceKey = workspaceKeyOf(cwd);
	const now = Date.now();
	const targetIds = [];
	for (const [dispatchId, row] of deps.store.dispatches.entries()) {
		if (String(row.branchSessionId ?? "") !== id) continue;
		if (!rowVisibleToWorkspace(deps.store, workspaceKey, row)) continue;
		if (isUnresolvedFailure(row)) targetIds.push(dispatchId);
	}
	for (const dispatchId of targetIds) await deps.store.dispatches.update(dispatchId, (record) => ({
		...record,
		failureIgnoredAt: now
	}));
	const ignoredDispatches = new Set(targetIds);
	const openQuestionIds = [];
	for (const [qid, question] of deps.store.questions.entries()) {
		if (question.branchSessionId !== id || question.status !== "open") continue;
		if (!question.blocking) continue;
		if (!question.dispatchId || !ignoredDispatches.has(question.dispatchId)) continue;
		const owner = questionWorkspaceKey(deps.store, question);
		if (owner && owner !== workspaceKey) continue;
		openQuestionIds.push(qid);
	}
	const resolvedCount = openQuestionIds.length > 0 ? await resolveQuestions(deps.store, openQuestionIds, "用户已在面板忽略该分支的失败问题") : 0;
	if (targetIds.length === 0 && resolvedCount === 0) return {
		status: "ok",
		message: "该分支当前没有待处理的失败问题。",
		id
	};
	const extra = resolvedCount > 0 ? `，并结清了 ${resolvedCount} 条与这次失败关联的阻塞提问` : "";
	return {
		status: "ok",
		message: `已忽略该分支的 ${targetIds.length} 条失败记录${extra}；分支已恢复空闲，后续中枢会话可正常调起。`,
		id
	};
}
async function readSessionMessages(deps, sessionId, projectEvents, limit = 80) {
	const id = String(sessionId ?? "").trim();
	if (!id) return {
		sessionId: "",
		title: "",
		live: false,
		messages: [],
		truncated: false,
		note: "缺少会话 id。"
	};
	const ctx = deps.ctx;
	let live = false;
	let agents;
	try {
		agents = ctx?.get?.("agents");
		live = !!agents?.get?.(id);
	} catch {
		live = false;
	}
	let query;
	try {
		query = ctx?.get?.("sessionQuery");
	} catch {
		query = void 0;
	}
	let observedTitle = "";
	try {
		if (query?.readTitleSnapshots) {
			const value = (await query.readTitleSnapshots([id])).find((row) => row.status === "fulfilled" && row.sessionId === id)?.value?.title?.title;
			if (typeof value === "string" && value.trim()) observedTitle = value.trim();
		}
	} catch {}
	const title = resolveSessionTitle(ctx, deps.store, id) || observedTitle || id.slice(-4);
	if (!query?.readSurface) return {
		sessionId: id,
		title,
		live,
		messages: [],
		truncated: false,
		note: "宿主未提供 sessionQuery，无法读取会话消息；可在 DSH 中打开该会话查看。"
	};
	try {
		const projected = projectEvents((await query.readSurface(id))?.events ?? [], limit);
		return {
			sessionId: id,
			title,
			live,
			messages: projected.messages,
			truncated: projected.truncated
		};
	} catch (error) {
		return {
			sessionId: id,
			title,
			live,
			messages: [],
			truncated: false,
			note: `读取会话失败：${String(error).slice(0, 160)}`
		};
	}
}
function memberModelFacts(store, sessionId) {
	try {
		for (const [, topicSet] of store.topicsets.entries()) {
			const member = topicSet.members.find((row) => row.sessionId === sessionId);
			if (!member) continue;
			return {
				...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
				...member.model ? { memberOverride: parseMemberModel(member.model, member.reasoningEffort) } : {}
			};
		}
	} catch {}
	return {};
}
async function sendSessionMessage(deps, sessionId, text) {
	const id = String(sessionId ?? "").trim();
	const body = String(text ?? "").trim();
	if (!id) return {
		status: "error",
		message: "缺少会话 id。"
	};
	if (!body) return {
		status: "error",
		message: "消息不能为空。"
	};
	if (Array.from(body).length > 8e3) return {
		status: "error",
		message: "消息过长（上限 8000 字）。"
	};
	const ctx = deps.ctx;
	if (!ctx) return {
		status: "error",
		message: "宿主上下文不可用。"
	};
	let agents;
	try {
		agents = ctx.get?.("agents");
	} catch {
		agents = void 0;
	}
	if (!agents) return {
		status: "error",
		message: "宿主未提供 agents 服务，无法发送消息。"
	};
	let agent = agents.get?.(id);
	let resumed = false;
	if (!agent) {
		if (typeof agents.resume !== "function") return {
			status: "error",
			message: "该会话未运行，且宿主不支持恢复；请点「打开会话」在 DSH 中打开后再发送。"
		};
		try {
			const handle = await agents.resume({
				resumeSessionId: id,
				setup: compositionSetup(ctx, {}, { warn: (msg) => console.warn(msg) })
			});
			resumedChatHandles.set(id, handle);
			agent = handle.agent;
			resumed = true;
		} catch (error) {
			return {
				status: "error",
				message: `会话未运行且恢复失败：${String(error).slice(0, 160)}。请点「打开会话」在 DSH 中打开后再发送。`
			};
		}
	}
	try {
		if (typeof agent?.followup !== "function") return {
			status: "error",
			message: "该会话的 agent 不可写（followup 不可用）。"
		};
		const kind = (() => {
			try {
				return resolveRole(deps.store, { id }).role;
			} catch {
				return "other";
			}
		})() === "branch" ? "branch" : "hub";
		const facts = memberModelFacts(deps.store, id);
		const sessionCwd = agentCwdOf(agent);
		const guarded = ensureAgentModel({
			ctx,
			store: deps.store
		}, {
			agent,
			kind,
			...sessionCwd ? { cwd: sessionCwd } : {},
			...facts.topicSetDefault ? { topicSetDefault: facts.topicSetDefault } : {},
			...kind === "branch" && facts.memberOverride ? { memberOverride: facts.memberOverride } : {}
		});
		if (!guarded.ok) return {
			status: "error",
			id,
			message: guarded.message ?? noModelMessage(kind)
		};
		let message;
		try {
			message = (await messageFactory())({
				content: [{
					type: "text",
					text: body
				}],
				source: { kind: "user" }
			});
		} catch (error) {
			return {
				status: "error",
				id,
				message: `宿主消息工厂不可用：${String(error).slice(0, 160)}`
			};
		}
		agent.followup(message);
		finalizeHubTitleFromMessage({
			ctx,
			store: deps.store,
			logger: panelTitleLogger
		}, id, body, "panel").catch(() => {});
		return {
			status: "ok",
			message: resumed ? "会话已恢复，消息已发送。" : "消息已发送。",
			id
		};
	} catch (error) {
		return {
			status: "error",
			message: `发送失败：${String(error).slice(0, 160)}`
		};
	}
}
async function createTopicSet(deps, cwd, title, tags, summary) {
	const workspaceKey = workspaceKeyOf(cwd);
	const name = String(title ?? "").trim();
	if (!name) return {
		status: "error",
		message: "标题不能为空。"
	};
	const body = String(summary ?? "").slice(0, 500);
	const explicitTags = normalizeTags(tags);
	const keywords = mergeTags(explicitTags, tagsOfBody(`${name} ${body}`, { shortFactGuard: false }));
	const id = await createTopicSet$1(deps.store, {
		workspaceKey,
		title: clipEllipsis(name, 60),
		summary: body,
		keywords
	});
	let shapeNote = "";
	try {
		if (await fillTopicShapeOnCreate({
			ctx: deps.ctx,
			store: deps.store,
			logger: { warn: (msg) => console.warn(msg) }
		}, id, body, {
			tags: explicitTags.length === 0,
			summary: body.trim().length === 0
		})) shapeNote = "（已由模型补全索引）";
	} catch (error) {
		console.warn("supermemory: topic-set shape generation skipped: " + String(error).slice(0, 160));
	}
	const stored = deps.store.topicsets.get(id);
	const finalTags = stored?.keywords ?? keywords;
	const tagText = finalTags.length > 0 ? `（标签：${finalTags.join("、")}）` : "";
	return {
		status: "ok",
		message: `已创建话题集『${stored?.title ?? clipEllipsis(name, 60)}』${tagText}${shapeNote}。`,
		id
	};
}
async function updateTopicSetSummary(deps, id, summary, tags) {
	const record = deps.store.topicsets.get(id);
	if (!record) return {
		status: "error",
		message: "话题集不存在。"
	};
	const nextKeywords = tags !== void 0 ? normalizeTags(tags) : record.keywords;
	await updateTopicSetSummary$1(deps.store, id, String(summary ?? "").slice(0, 500), nextKeywords);
	return {
		status: "ok",
		message: "标签与正文已更新。",
		id
	};
}
function applyPermission(ctx, sessionId, preset) {
	if (!preset || !ctx) return;
	try {
		const service = ctx.get("permissionPresets");
		const agent = ctx.agents.get(sessionId);
		if (!service || typeof service.set !== "function" || !agent?.session) return;
		service.set(agent.session, preset);
	} catch (error) {
		console.warn("supermemory: permission preset apply failed: " + String(error).slice(0, 160));
	}
}
async function createSessionWithOptions(ctx, cwd, options) {
	if (!ctx) return { error: "宿主上下文不可用，无法创建会话。" };
	if (!cwd) return { error: "无法确定工作区。" };
	const sessionId = newId("session");
	const meta = { cwd };
	if (options.agentPreset) meta.agentPreset = options.agentPreset;
	const agentOptions = {};
	if (options.model?.provider && options.model?.model) {
		agentOptions.provider = options.model.provider;
		agentOptions.model = options.model.model;
		if (options.model.reasoningEffort) agentOptions.reasoningEffort = options.model.reasoningEffort;
	}
	let handle;
	try {
		handle = await ctx.agents.create({
			sessionId,
			meta,
			...Object.keys(agentOptions).length > 0 ? { agentOptions } : {}
		});
	} catch (error) {
		return { error: `创建会话失败：${String(error).slice(0, 200)}` };
	}
	applyPermission(ctx, sessionId, options.permission);
	return {
		sessionId,
		handle
	};
}
function guardCreatedModel(deps, sessionId, handle, kind, workspaceKey, selection) {
	const result = ensureAgentModel({
		ctx: deps.ctx,
		store: deps.store
	}, {
		agent: handle?.agent,
		kind,
		workspaceKey,
		...selection ? { explicit: selection } : {}
	});
	if (!result.ok) console.warn("supermemory: " + sessionId + " has no usable model: " + String(result.message));
	else if (result.action === "applied" && result.selection) console.info("supermemory: " + sessionId + " model ← " + result.selection.provider + "/" + result.selection.model + "（来源：" + String(result.source) + "）");
	return result;
}
async function deliverFirstMessage(handle, text) {
	const body = String(text ?? "").trim();
	if (!body) return false;
	try {
		const message = (await messageFactory())({
			content: [{
				type: "text",
				text: body
			}],
			source: { kind: "user" }
		});
		handle.agent.followup(message);
		return true;
	} catch (error) {
		return String(error).slice(0, 200);
	}
}
async function createTopicSetSession(deps, cwd, topicSetIds, options = {}, firstMessage = "") {
	const ctx = deps.ctx;
	if (!ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法创建会话。"
	};
	const ids = (topicSetIds ?? []).filter((id) => deps.store.topicsets.get(id));
	if (ids.length === 0) return {
		status: "error",
		message: "请至少选择一个有效话题集。"
	};
	if (!cwd) return {
		status: "error",
		message: "无法确定工作区。"
	};
	const titles = ids.map((id) => deps.store.topicsets.get(id)?.title ?? id);
	const workspaceKey = workspaceKeyOf(cwd);
	const topicSetDefault = ids.map((id) => deps.store.topicsets.get(id)?.defaultModel).find((value) => Boolean(value?.provider && value?.model));
	const resolved = resolveModelForSession({
		ctx,
		store: deps.store
	}, {
		explicit: options.model,
		...topicSetDefault ? { topicSetDefault } : {},
		kind: "hub",
		workspaceKey
	});
	if (!resolved.selection) return {
		status: "error",
		message: noModelMessage("hub", "创建话题集会话")
	};
	const created = await createSessionWithOptions(ctx, cwd, {
		...options,
		model: resolved.selection
	});
	if ("error" in created) return {
		status: "error",
		message: created.error
	};
	const sessionId = created.sessionId;
	const guarded = guardCreatedModel(deps, created.sessionId, created.handle, "hub", workspaceKey, resolved.selection);
	try {
		const named = await ensureMemberTitle(deps.store, ids[0], {
			sessionId,
			kind: "root"
		}, titles.join("、"), "");
		for (const id of ids.slice(1)) {
			await addMember(deps.store, id, {
				sessionId,
				kind: "root",
				title: named
			});
			await touchTopicSet(deps.store, id);
		}
		await touchTopicSet(deps.store, ids[0]);
		const applied = await applySessionTitle({
			ctx,
			store: deps.store,
			logger: panelTitleLogger
		}, {
			sessionId,
			workspaceKey,
			kind: "hub",
			explicitTitle: named,
			source: "topicset-root"
		});
		await recordHubSession(deps.store, {
			sessionId,
			workspaceKey,
			title: applied.title || named,
			source: "topicset-root"
		});
		try {
			await attachBranchToWorkspace(ctx, sessionId, cwd, {
				warn: () => {},
				info: () => {}
			});
		} catch {}
		if (!guarded.ok) return {
			status: "error",
			id: sessionId,
			message: `已创建话题集会话（${titles.join("、")}），但没有可用模型，首条消息未发送：` + (guarded.message ?? noModelMessage("hub"))
		};
		const delivered = await deliverFirstMessage(created.handle, buildTopicSetOpening(deps.store, ids, firstMessage));
		const base = `已创建话题集会话（${titles.join("、")}）`;
		if (delivered === true) return {
			status: "ok",
			message: `${base}并发送首条消息。`,
			id: sessionId
		};
		if (typeof delivered === "string") return {
			status: "ok",
			message: `${base}，但首条消息发送失败：${delivered}`,
			id: sessionId
		};
		return {
			status: "ok",
			message: `${base}。`,
			id: sessionId
		};
	} catch (error) {
		return {
			status: "error",
			message: `创建会话失败：${String(error).slice(0, 200)}`
		};
	}
}
async function createHubSession(deps, cwd, options = {}, firstMessage = "") {
	const workspaceKey = workspaceKeyOf(cwd);
	const resolved = resolveModelForSession({
		ctx: deps.ctx,
		store: deps.store
	}, {
		explicit: options.model,
		kind: "hub",
		workspaceKey
	});
	if (!resolved.selection) return {
		status: "error",
		message: noModelMessage("hub", "创建中枢会话")
	};
	const created = await createSessionWithOptions(deps.ctx, cwd, {
		...options,
		model: resolved.selection
	});
	if ("error" in created) return {
		status: "error",
		message: created.error
	};
	const guarded = guardCreatedModel(deps, created.sessionId, created.handle, "hub", workspaceKey, resolved.selection);
	let title = "";
	if (deps.ctx) {
		const result = await applySessionTitle({
			ctx: deps.ctx,
			store: deps.store,
			logger: panelTitleLogger
		}, {
			sessionId: created.sessionId,
			workspaceKey,
			kind: "hub",
			topicText: firstMessage,
			source: "panel"
		});
		try {
			await attachBranchToWorkspace(deps.ctx, created.sessionId, cwd, {
				warn: () => {},
				info: () => {}
			});
		} catch {}
		title = result.title;
	}
	await recordHubSession(deps.store, {
		sessionId: created.sessionId,
		workspaceKey,
		title,
		source: "panel"
	});
	if (!guarded.ok) return {
		status: "error",
		id: created.sessionId,
		message: "已创建中枢会话，但没有可用模型，首条消息未发送：" + (guarded.message ?? noModelMessage("hub"))
	};
	const delivered = await deliverFirstMessage(created.handle, firstMessage);
	if (delivered === true) return {
		status: "ok",
		message: "已创建中枢会话并发送首条消息。",
		id: created.sessionId
	};
	if (typeof delivered === "string") return {
		status: "ok",
		message: `中枢会话已创建，但首条消息发送失败：${delivered}`,
		id: created.sessionId
	};
	return {
		status: "ok",
		message: "已创建中枢会话。",
		id: created.sessionId
	};
}
async function followupTopicSet(deps, cwd, topicSetId, text) {
	const ctx = deps.ctx;
	if (!ctx) return {
		status: "error",
		message: "宿主上下文不可用，无法回复。"
	};
	const topicSet = getTopicSet(deps.store, topicSetId);
	if (!topicSet) return {
		status: "error",
		message: "话题集不存在。"
	};
	const body = String(text ?? "").trim();
	if (!body) return {
		status: "error",
		message: "回复内容不能为空。"
	};
	if (!cwd) return {
		status: "error",
		message: "无法确定工作区。"
	};
	let sessionId;
	for (const member of [...topicSet.members].sort((a, b) => b.lastActiveAt - a.lastActiveAt)) if (branchHandles.has(member.sessionId)) {
		sessionId = member.sessionId;
		break;
	}
	if (!sessionId) {
		for (const member of [...topicSet.members].sort((a, b) => b.lastActiveAt - a.lastActiveAt)) if (ctx.agents.get(member.sessionId)) {
			sessionId = member.sessionId;
			break;
		}
	}
	const route = resolveModelForSession({
		ctx,
		store: deps.store
	}, {
		kind: "branch",
		workspaceKey: workspaceKeyOf(cwd),
		...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {}
	});
	if (!sessionId && topicSet.members.length > 0) {
		const target = [...topicSet.members].sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
		const resumeRoute = (target.model ? parseMemberModel(target.model, target.reasoningEffort) : void 0) ?? route.selection;
		try {
			const handle = await ctx.agents.resume({
				resumeSessionId: target.sessionId,
				...resumeRoute ? { agentOptions: { ...resumeRoute } } : {}
			});
			branchHandles.set(target.sessionId, {
				agent: handle.agent,
				dispose: () => handle.dispose()
			});
			sessionId = target.sessionId;
		} catch {}
	}
	if (!sessionId) {
		if (!route.selection) return {
			status: "error",
			message: noModelMessage("branch", "创建分支会话")
		};
		sessionId = newId("branch");
		try {
			const handle = await ctx.agents.create({
				sessionId,
				meta: { cwd },
				agentOptions: { ...route.selection }
			});
			branchHandles.set(sessionId, {
				agent: handle.agent,
				dispose: () => handle.dispose()
			});
		} catch (error) {
			return {
				status: "error",
				message: `创建分支失败：${String(error).slice(0, 200)}`
			};
		}
		const named = await ensureMemberTitle(deps.store, topicSetId, {
			sessionId,
			kind: "root"
		}, topicSet.title, body);
		await applySessionTitle({
			ctx,
			store: deps.store,
			logger: panelTitleLogger
		}, {
			sessionId,
			kind: "branch",
			explicitTitle: named,
			source: "panel"
		});
		try {
			await attachBranchToWorkspace(ctx, sessionId, cwd, {
				warn: () => {},
				info: () => {}
			});
		} catch {}
	}
	try {
		const message = (await messageFactory())({
			content: [{
				type: "text",
				text: `[supermemory-panel-reply]\n话题集：${topicSet.title}\n用户回复：${body}\n\n你是该话题集的工作分支：按用户回复继续执行并汇报结果。遇到分歧按最合理解释执行，不要停下来等确认；需要用户裁决时用 memory_raise_question 上交中枢汇总（不要在本分支里直接向用户提问）。`
			}],
			source: { kind: "user" }
		});
		const agent = branchHandles.get(sessionId)?.agent ?? ctx.agents.get(sessionId);
		if (!agent) return {
			status: "error",
			message: "分支会话不在线，回复未送达。",
			id: sessionId
		};
		const memberRow = topicSet.members.find((row) => row.sessionId === sessionId);
		const memberOverride = memberRow?.model ? parseMemberModel(memberRow.model, memberRow.reasoningEffort) : void 0;
		const guarded = ensureAgentModel({
			ctx,
			store: deps.store
		}, {
			agent,
			kind: "branch",
			cwd,
			...topicSet.defaultModel ? { topicSetDefault: topicSet.defaultModel } : {},
			...memberOverride ? { memberOverride } : {}
		});
		if (!guarded.ok) return {
			status: "error",
			id: sessionId,
			message: guarded.message ?? noModelMessage("branch")
		};
		agent.followup(message);
		await touchTopicSet(deps.store, topicSetId);
		return {
			status: "ok",
			message: "已送入话题集分支。",
			id: sessionId
		};
	} catch (error) {
		return {
			status: "error",
			message: `回复失败：${String(error).slice(0, 200)}`,
			id: sessionId
		};
	}
}
function hubRecordOf(store, sessionId) {
	const hubs = store?.hubs;
	if (!hubs || typeof hubs.get !== "function") return void 0;
	try {
		return Boolean(hubs.get(sessionId));
	} catch {
		return;
	}
}
function sessionBadge(deps, sessionId) {
	const pluginBranch = isPluginBranchId(sessionId);
	let bestFork;
	let bestRoot;
	let scanFailed = false;
	try {
		for (const [topicSetId, topicSet] of deps.store.topicsets.entries()) {
			if (topicSet.status !== "active") continue;
			for (const member of topicSet.members) {
				if (member.sessionId !== sessionId) continue;
				if (pluginBranch || member.kind === "fork") {
					if (!bestFork || member.lastActiveAt > bestFork.lastActiveAt) bestFork = {
						topicSetId,
						title: topicSet.title,
						status: member.status,
						lastActiveAt: member.lastActiveAt
					};
				} else if (!bestRoot || member.lastActiveAt > bestRoot.lastActiveAt) bestRoot = {
					topicSetId,
					title: topicSet.title,
					lastActiveAt: member.lastActiveAt
				};
			}
		}
	} catch {
		scanFailed = true;
	}
	if (bestFork) return {
		kind: "branch",
		topicSetId: bestFork.topicSetId,
		topicSetTitle: bestFork.title,
		status: bestFork.status
	};
	if (bestRoot) return {
		kind: "hub-set",
		topicSetId: bestRoot.topicSetId,
		topicSetTitle: bestRoot.title
	};
	if (isPluginBranchId(sessionId)) return { kind: "none" };
	const record = hubRecordOf(deps.store, sessionId);
	if (record === void 0) return { kind: "unknown" };
	if (record) return { kind: "hub" };
	if (scanFailed) return { kind: "unknown" };
	return { kind: "none" };
}
// src/hub-policy.ts
/**
* R55: the READ-ONLY knowledge-face tool. A hub may load a capability's body to
* judge whether it applies, but never runs it: execution is dispatched to a
* branch (role-guard code `HUB_CAPABILITY_EXEC_DENIED`).
*/
const CAPABILITY_DOC_TOOL = "sm_cap_doc";
/**
* Core locked entries — always allowed, and the panel cannot uncheck them.
* These are the dispatch/relay spine, the two ways a hub talks to the user and
* to its branches, and (R55) the read-only capability knowledge face; without
* them a hub cannot do its job at all.
*/
const LOCKED_HUB_TOOLS = Object.freeze([
	"memory_dispatch",
	"memory_questions",
	"memory_recall",
	"ask_user_question",
	"send_message",
	"run_code",
	"sm_cap_doc"
]);
/**
* R60: the read-only session-history family — the five tools of the host
* package `@deepseek-ai/dsh-tool-session-query` (globally registered, every
* result authorized from the calling agent's workspace, NO write surface).
*
* Why a list, not just the prefix rule: the prefix decides the GROUP, this
* list decides the READ-ONLY BADGE and the default whitelist membership. Each
* name is backed by the package source (apply() registers exactly these five
* through ctx.tools.register); a future session_* tool would still group here
* but carry no verified read-only badge until it is added.
*/
const SESSION_HISTORY_TOOLS = Object.freeze([
	"session_search",
	"session_event_search",
	"session_trace",
	"session_event_trace",
	"session_event_read"
]);
/** R60: whether a name is one of the verified read-only session-history tools. */
function isSessionHistoryTool(toolName) {
	return SESSION_HISTORY_TOOLS.includes(String(toolName ?? "").trim());
}
/**
* The built-in default whitelist (R33's allowed set, unchanged in membership):
* the memory tools, the dispatch/collect line, the communication tools, the
* read-only inspection tools, the schedule family (prefix), and the PTC
* transport. `plugin_manager` is here on purpose (a hub may reload the plugin)
* but the panel lets the user switch it OFF, with the consequence spelled out.
*/
const DEFAULT_HUB_TOOLS = Object.freeze([
	"memory_dispatch",
	"memory_questions",
	"memory_resume",
	"memory_recall",
	"memory_remember",
	"memory_history",
	"memory_topicsets",
	"memory_new_topicset",
	"memory_export",
	"memory_scan",
	"memory_set_model",
	"memory_toolize",
	"sm_cap_doc",
	"ask_user_question",
	"send_message",
	"wait_agent",
	"list_agents",
	"read",
	"glob",
	"grep",
	...SESSION_HISTORY_TOOLS,
	"skill",
	"todo_write",
	"present",
	"run_code",
	"plugin_manager"
]);
/** Prefix entries of the built-in default whitelist (the schedule family). */
const DEFAULT_HUB_PREFIXES = Object.freeze(["schedule_"]);
/**
* Hands-on execution tools (the R33 blacklist, kept as KNOWLEDGE, not as a
* rule): they appear in the panel catalog with a risk note so a user can see
* what a hub would be able to do if they deliberately enabled one.
*/
const HUB_EXECUTION_TOOLS = Object.freeze([
	"bash",
	"gitbash_native",
	"write",
	"edit",
	"apply_patch",
	"multi_edit",
	"create_file",
	"delete_file",
	"move_file",
	"terminal_open",
	"terminal_read",
	"terminal_close",
	"terminal_signal",
	"job_kill",
	"office_render",
	"office_convert",
	"office_recalculate",
	"subagent",
	"subagent_fork",
	"workflow"
]);
/**
* Whitelist test. Locked entries pass even when a stored list omits them —
* the stored row is user data and must not be able to break the dispatch link.
*/
function isHubAllowedTool(toolName, policy) {
	const name = String(toolName ?? "");
	if (!name) return false;
	if (LOCKED_HUB_TOOLS.includes(name)) return true;
	if (policy.tools.includes(name)) return true;
	return policy.prefixes.some((prefix) => prefix.length > 0 && name.startsWith(prefix));
}
/** True for an entry the panel must render as locked (cannot be unchecked). */
function isLockedHubTool(toolName) {
	return LOCKED_HUB_TOOLS.includes(toolName);
}
/**
* R55: is this name the capability EXECUTION surface (a concrete `sm_cap_*`
* tool, legacy `sm_composite_*` read the same way)? `sm_cap_doc` is the
* knowledge face, never execution.
*/
function isCapabilityExecutionTool(toolName) {
	const name = String(toolName ?? "").trim();
	if (!name || name === "sm_cap_doc") return false;
	return name.startsWith("sm_cap_") || name.startsWith("sm_composite_");
}
/**
* The panel badge a catalog row carries:
*   - `capabilityDoc` = read-only routing locked on (R55);
*   - `capabilityExecDenied` = a hub must dispatch the execution (R55);
*   - `sessionReadonly` = the verified read-only session-history family (R60).
* Undefined keeps the plain rendering.
*/
function hubCatalogNoteKey(toolName) {
	const name = String(toolName ?? "").trim();
	if (name === "sm_cap_doc") return "capabilityDoc";
	if (isCapabilityExecutionTool(name)) return "capabilityExecDenied";
	if (isSessionHistoryTool(name)) return "sessionReadonly";
}
/** De-duplicate, trim and drop empties; keeps the stored list canonical. */
function normalizePolicyList(values) {
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	for (const value of values ?? []) {
		const name = String(value ?? "").trim();
		if (!name || seen.has(name)) continue;
		seen.add(name);
		out.push(name);
	}
	return out;
}
/**
* Read the policy of one workspace. NEVER throws: an unreadable table, a
* malformed row or a missing workspace key degrades to the built-in default and
* reports through `warn` — the guard must keep deciding, and the default keeps
* the dispatch link alive.
*/
function readHubPolicy(store, workspaceKey, warn) {
	const fallback = () => ({
		tools: [...DEFAULT_HUB_TOOLS],
		prefixes: [...DEFAULT_HUB_PREFIXES],
		source: "default"
	});
	if (!store || !workspaceKey) return fallback();
	try {
		const table = store.hubPolicies;
		if (!table || typeof table.entries !== "function") return fallback();
		for (const [, row] of table.entries()) {
			if (!row || row.workspaceKey !== workspaceKey) continue;
			const tools = normalizePolicyList(row.tools ?? []);
			const prefixes = normalizePolicyList(row.prefixes ?? []);
			if (tools.length === 0 && prefixes.length === 0) {
				warn?.("supermemory: hub policy row for this workspace is empty; using the built-in default whitelist");
				return fallback();
			}
			return {
				tools,
				prefixes,
				source: "stored"
			};
		}
		return fallback();
	} catch (error) {
		warn?.("supermemory: hub policy read failed; using the built-in default whitelist: " + String(error).slice(0, 160));
		return fallback();
	}
}
/** Persist one workspace's policy (full replace; the panel always sends both lists). */
async function writeHubPolicy(store, workspaceKey, tools, prefixes, now = Date.now()) {
	const table = store.hubPolicies;
	if (!table) throw new Error("hub_policies 表不可用（存储域缺少该表）");
	const cleanTools = normalizePolicyList(tools);
	const cleanPrefixes = normalizePolicyList(prefixes);
	const merged = normalizePolicyList([...cleanTools, ...LOCKED_HUB_TOOLS]);
	let rowId;
	for (const [id, row] of table.entries()) if (row?.workspaceKey === workspaceKey) {
		rowId = id;
		break;
	}
	const record = {
		workspaceKey,
		tools: merged,
		prefixes: cleanPrefixes,
		updatedAt: now
	};
	if (rowId) await table.update(rowId, () => record);
	else await table.put(`hub-policy-${workspaceKey}`, record);
}
/** Drop the stored row so the workspace falls back to the built-in default. */
async function resetHubPolicy(store, workspaceKey) {
	const table = store.hubPolicies;
	if (!table) return false;
	let rowId;
	for (const [id, row] of table.entries()) if (row?.workspaceKey === workspaceKey) {
		rowId = id;
		break;
	}
	if (!rowId) return false;
	await table.delete(rowId);
	return true;
}
/** The meta-table row key of the one-time locked-entry merge marker. */
const LOCKED_MERGE_MARKER = "hub-policy-locked";
/**
* R55 one-time migration: merge {@link LOCKED_HUB_TOOLS} into every STORED
* workspace policy row. The guard already allows locked entries regardless of
* the row ({@link isHubAllowedTool}), so this is not a permission change — it
* makes the durable row tell the truth (the panel reads it back as checked),
* and it is the documented upgrade step for rows written before R55.
*
* Idempotent: after the first pass no row is missing a locked entry, so a
* second call reports `already-done` and writes nothing. A marker row records
* the check; `ignoreMarker` forces a re-scan (tests / restored backups).
*/
async function mergeLockedHubPolicies(store, options = {}) {
	const empty = (status) => ({
		status,
		rows: 0,
		updated: 0,
		added: []
	});
	if (!store) return empty("no-store");
	const table = store.hubPolicies;
	if (!table || typeof table.entries !== "function") return empty("no-store");
	const now = Number.isFinite(Number(options.now)) && Number(options.now) > 0 ? Number(options.now) : Date.now();
	try {
		if (!options.ignoreMarker) {
			const marker = await store.meta?.get?.(LOCKED_MERGE_MARKER);
			if (Number(marker?.hubPolicyLockedVersion ?? 0) >= 1) return {
				...empty("already-done"),
				status: "already-done"
			};
		}
		let rows = 0;
		let updated = 0;
		const added = /* @__PURE__ */ new Set();
		for (const [id, row] of table.entries()) {
			rows += 1;
			const tools = normalizePolicyList(row?.tools ?? []);
			const missing = LOCKED_HUB_TOOLS.filter((name) => !tools.includes(name));
			if (missing.length === 0) continue;
			const nextTools = normalizePolicyList([...tools, ...missing]);
			await table.update(id, (current) => ({
				...current,
				tools: nextTools,
				updatedAt: now
			}));
			updated += 1;
			for (const name of missing) added.add(name);
		}
		try {
			await store.meta?.put?.(LOCKED_MERGE_MARKER, {
				hubPolicyLockedVersion: 1,
				hubPolicyLockedMergedAt: now,
				hubPolicyLockedRows: rows,
				hubPolicyLockedUpdated: updated
			});
		} catch {}
		return {
			status: updated > 0 ? "merged" : "already-done",
			rows,
			updated,
			added: [...added]
		};
	} catch {
		return empty("no-store");
	}
}
/** Group ids the client maps to localized labels; any unknown id renders `label`. */
const HUB_CATALOG_GROUPS = Object.freeze({
	supermemory: "source:supermemory",
	composite: "source:composite",
	schedule: "source:schedule",
	session: "source:session",
	hostSession: "source:host-session",
	host: "source:host",
	mcpPrefix: "source:mcp:",
	declaredPrefix: "source:declared:",
	stale: "stale"
});
/**
* R40: 宿主会话工具合成清单 — tools a hub session can call even though the
* GLOBAL `ctx.tools.definitions()` view cannot see them.
*
* Why a list, not a rule: the Web surface disables the ordinary tool rows in
* the host layer and mounts them per agent/preset (`dsh-web-app/cordis.patch.yml`
* disables tool-fs/tool-fs-search/tool-jobs/tool-skill/tool-todo/tool-web/
* tool-subagent-control…, and the preset files mount them under the agent
* scope), so a scope-less `definitions()` never lists them. The panel service
* has no agent scope to ask, and the tool contract has no "per-session" flag.
* Every name below is therefore backed by a checked DSH registration fact; a
* fabricated name would claim availability the host never verified.
*
* Evidence classes:
*   - `reserved`: the runtime provides the name outside the registry and
*     rejects registration under it (`run_code`);
*   - `agent-scope`: the tool is registered by a shipped preset row through
*     `agent.ctx.tools.register` (verified in the DSH checkout's
*     `dsh-web-app/presets/*.patch.yml` and the tool package sources);
*   - `session-control`: the subagent/job/schedule families a hub needs to
*     talk to its branches and collect asynchronous results.
*
* Deliberately NOT synthesized: hands-on execution and third-party shell tools
* (`bash`, `gitbash_native`, `write`, `edit`, `office_*`, …). Their presence
* depends on the selected preset and installed bundles, so a workspace-level
* panel cannot truthfully claim `available: true` for them. They remain
* addable by name, and this list can be extended when the host exposes a
* per-scope enumeration.
*/
const HOST_SESSION_TOOLS = Object.freeze([
	"run_code",
	"plugin_manager",
	"ask_user_question",
	"send_message",
	"wait_agent",
	"list_agents",
	"todo_write",
	"present",
	"read",
	"read_image",
	"glob",
	"grep",
	"skill",
	"job_output",
	"job_list",
	"job_kill",
	"schedule_create",
	"schedule_list",
	"schedule_view",
	"schedule_edit"
]);
/**
* Per-name evidence, also the item description in the panel. Keep each line
* short: the client renders it as one muted paragraph under the name.
*/
const HOST_SESSION_TOOL_EVIDENCE = Object.freeze({
	run_code: "宿主保留名：PTC 程序传输由运行时直接提供，ToolsService.register 拒绝注册同名工具，全局 definitions() 永远不含它。",
	plugin_manager: "agent 级注册：@deepseek-ai/dsh-plugin-manager/tools 在会话的 agent.ctx 注册；标准预设启用，ptc 预设默认关闭。",
	ask_user_question: "agent 级注册：@deepseek-ai/dsh-tool-ask-user 由各 agent preset 挂载（标准/ptc 均启用）。",
	send_message: "agent 级注册：@deepseek-ai/dsh-tool-subagent-control 由 preset 挂载，负责分支消息。",
	wait_agent: "agent 级注册：@deepseek-ai/dsh-tool-subagent-control 由 preset 挂载，负责等待子代理输入。",
	list_agents: "agent 级注册：@deepseek-ai/dsh-tool-subagent-control 由 preset 挂载，负责子代理目录。",
	todo_write: "agent 级注册：@deepseek-ai/dsh-tool-todo 由 preset 挂载。",
	present: "agent 级注册：@deepseek-ai/dsh-tool-present 由 preset 挂载，负责交付文件卡片。",
	read: "agent 级注册：@deepseek-ai/dsh-tool-fs 由 preset 挂载（Web 面禁用了宿主全局行，改为每会话注册）。",
	read_image: "agent 级注册：@deepseek-ai/dsh-tool-fs 由 preset 挂载，负责图片读取。",
	glob: "agent 级注册：@deepseek-ai/dsh-tool-fs-search 由 preset 挂载。",
	grep: "agent 级注册：@deepseek-ai/dsh-tool-fs-search 由 preset 挂载。",
	skill: "agent 级注册：@deepseek-ai/dsh-tool-skill 由 preset 挂载。",
	job_output: "agent 级注册：@deepseek-ai/dsh-tool-jobs 由 preset 挂载，负责后台任务输出。",
	job_list: "agent 级注册：@deepseek-ai/dsh-tool-jobs 由 preset 挂载，负责后台任务列表。",
	job_kill: "agent 级注册：@deepseek-ai/dsh-tool-jobs 由 preset 挂载，负责取消后台任务（实操类）。",
	schedule_create: "agent 级注册：@deepseek-ai/dsh-tool-schedule 由 preset 挂载（默认前缀 schedule_ 的匹配项）。",
	schedule_list: "agent 级注册：@deepseek-ai/dsh-tool-schedule 由 preset 挂载（默认前缀 schedule_ 的匹配项）。",
	schedule_view: "agent 级注册：@deepseek-ai/dsh-tool-schedule 由 preset 挂载（默认前缀 schedule_ 的匹配项）。",
	schedule_edit: "agent 级注册：@deepseek-ai/dsh-tool-schedule 由 preset 挂载（默认前缀 schedule_ 的匹配项）。"
});
/** The synthetic source every {@link HOST_SESSION_TOOLS} entry belongs to. */
const HOST_SESSION_SOURCE = Object.freeze({
	id: HUB_CATALOG_GROUPS.hostSession,
	label: "宿主会话工具",
	kind: "host-session",
	inferred: false,
	hint: "不在全局注册面（宿主保留名 / agent 级注册 / 会话级 API），但中枢会话实际可用；合成项永不判失效，清理不会移除。"
});
/** Introspection keys a future host definition may use to declare its owner. */
const DECLARED_SOURCE_FIELDS = Object.freeze([
	"source",
	"sourceName",
	"owner",
	"ownerName",
	"plugin",
	"pluginName",
	"pluginId",
	"packageName",
	"serverName",
	"mcpServer"
]);
/**
* Read an optional host-declared source from a raw ToolDefinition. The current
* DSH contract has NO owner field (ToolSchema = name/description/parameters),
* so this normally returns undefined; it exists so a host that starts exposing
* one upgrades the catalog from "inferred" to "declared" without a release.
*/
function declaredHubToolSource(definition) {
	if (!definition || typeof definition !== "object") return void 0;
	const record = definition;
	for (const field of DECLARED_SOURCE_FIELDS) {
		const value = record[field];
		if (typeof value !== "string") continue;
		const clean = value.trim();
		if (clean.length > 0 && clean.length <= 120) return clean;
	}
}
const sourceSlug = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "source";
/**
* Attribute one tool to a source. Rules, in order:
*   1. a declared field on the definition (never inferred);
*   2. `mcp__<server>__<tool>` → that MCP server;
*   3. `memory_*` → this plugin;
*   4. `sm_cap_*` → the capability family (legacy `sm_composite_*` is read the same way; R50 never registers those names);
*   5. `schedule_*` → the host scheduling plugin;
*   6. `session_*` → the read-only session-history family (R60);
*   7. everything else (including names nobody reviewed) → host/未归属.
* Every rule except (1) is an inference and is reported as one.
*/
function inferHubToolSource(name, declared) {
	const toolName = String(name ?? "").trim();
	const declaredSource = String(declared ?? "").trim();
	if (declaredSource) return {
		id: HUB_CATALOG_GROUPS.declaredPrefix + sourceSlug(declaredSource),
		label: declaredSource,
		kind: "declared",
		inferred: false,
		hint: "按工具定义自带的来源字段分组（宿主声明，非推断）"
	};
	if (toolName.startsWith("mcp__")) {
		const server = /^mcp__(.+?)__/.exec(toolName)?.[1] ?? "";
		return {
			id: HUB_CATALOG_GROUPS.mcpPrefix + (server || "unknown"),
			label: server ? `MCP · ${server}` : "MCP · 未知服务器",
			kind: "mcp",
			inferred: true,
			hint: "按 mcp__<server>__<tool> 命名前缀推断（服务器名含 __ 时可能解析不准）"
		};
	}
	if (toolName.startsWith("memory_")) return {
		id: HUB_CATALOG_GROUPS.supermemory,
		label: "SuperMemory 插件",
		kind: "supermemory",
		inferred: true,
		hint: "按 memory_* 前缀推断（本插件注册）"
	};
	if (toolName.startsWith("sm_cap_")) return {
		id: HUB_CATALOG_GROUPS.composite,
		label: "固化能力（SuperMemory）",
		kind: "composite",
		inferred: true,
		hint: "按 sm_cap_* 前缀推断（统一能力：知识面 + 执行面）"
	};
	if (toolName.startsWith("sm_composite_")) return {
		id: HUB_CATALOG_GROUPS.composite,
		label: "固化能力（SuperMemory，旧名）",
		kind: "composite",
		inferred: true,
		hint: "历史记录中的 sm_composite_* 前缀：只做读侧映射，不再注册"
	};
	if (toolName.startsWith("schedule_")) return {
		id: HUB_CATALOG_GROUPS.schedule,
		label: "调度",
		kind: "schedule",
		inferred: true,
		hint: "按 schedule_* 前缀推断（宿主调度插件）"
	};
	if (toolName.startsWith("session_")) return {
		id: HUB_CATALOG_GROUPS.session,
		label: "会话历史（只读）",
		kind: "session",
		inferred: true,
		hint: "按 session_* 前缀推断（宿主 dsh-tool-session-query：只读，按调用 agent 做工作区授权）"
	};
	return {
		id: HUB_CATALOG_GROUPS.host,
		label: "宿主内置 / 未归属",
		kind: "host",
		inferred: true,
		hint: "未命中已知来源规则：归入宿主内置或未归属（未知名同样默认拒绝）"
	};
}
/** First meaningful line of a tool description, stripped and clipped. */
function summarizeHubToolDescription(value, max = 140) {
	const clean = (String(value ?? "").replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim()).find((line) => line.length > 0) ?? "").replace(/^[#>*+\-\s]+/, "").replace(/\s+/g, " ").trim();
	if (clean.length <= max) return clean;
	return `${clean.slice(0, Math.max(1, max - 1))}…`;
}
/** Render order of source kinds: this plugin first, unattributed last. */
function hubSourceRank(source) {
	switch (source.kind) {
		case "supermemory": return 0;
		case "composite": return 1;
		case "mcp": return 2;
		case "schedule": return 3;
		case "session": return 4;
		case "declared": return 5;
		case "host-session": return 6;
		default: return 7;
	}
}
function sortHubItems(items) {
	return items.sort((left, right) => (left.prefix === right.prefix ? 0 : left.prefix ? -1 : 1) || (left.locked === right.locked ? 0 : left.locked ? -1 : 1) || left.name.localeCompare(right.name));
}
const groupBuckets = () => /* @__PURE__ */ new Map();
function bucketOf(buckets, source) {
	const existing = buckets.get(source.id);
	if (existing) return existing;
	const created = {
		source,
		items: []
	};
	buckets.set(source.id, created);
	return created;
}
/** Turn the buckets + stale rows into the final snapshot (stable ordering). */
function finalizeHubCatalog(buckets, stale, now, info) {
	const ordered = [...buckets.values()].sort((left, right) => hubSourceRank(left.source) - hubSourceRank(right.source) || left.source.label.localeCompare(right.source.label));
	const groups = ordered.map((bucket) => {
		const items = sortHubItems(bucket.items);
		return {
			id: bucket.source.id,
			label: bucket.source.label,
			kind: "source",
			inferred: bucket.source.inferred,
			...bucket.source.hint ? { hint: bucket.source.hint } : {},
			...bucket.source.kind === "host-session" ? { synthetic: true } : {},
			items,
			total: items.length,
			enabledCount: items.filter((entry) => entry.enabled).length
		};
	});
	const staleItems = [...stale].sort((left, right) => left.name.localeCompare(right.name));
	if (staleItems.length > 0) groups.push({
		id: HUB_CATALOG_GROUPS.stale,
		label: "已失效条目",
		kind: "stale",
		inferred: false,
		hint: "白名单里存在、当前运行时已不存在（工具被卸载/改名）；锁定项不可清理",
		items: staleItems,
		total: staleItems.length,
		enabledCount: staleItems.filter((entry) => entry.enabled).length
	});
	return {
		groups,
		stale: staleItems,
		meta: {
			generatedAt: now,
			mode: info.mode,
			toolCount: info.toolCount,
			syntheticCount: Math.max(0, Number(info.syntheticCount ?? 0)),
			groupCount: groups.length,
			anyDeclaredSource: ordered.some((bucket) => bucket.source.kind === "declared"),
			...info.warning ? { warning: info.warning } : {}
		}
	};
}
/**
* Build the catalog from the RUNTIME tool list. Every tool appears exactly
* once; unknown names land in the host bucket and stay default-denied. The
* explicit {@link HOST_SESSION_TOOLS} list fills the names the GLOBAL view
* cannot see (R40) and is never stale. Any other whitelisted name absent from
* the runtime list is moved to the stale bucket — never dropped.
*/
function buildHubCatalog(input) {
	const allowTools = normalizePolicyList(input.allowTools ?? []);
	const prefixes = normalizePolicyList(input.prefixes ?? []);
	const now = Number.isFinite(Number(input.now)) && Number(input.now) > 0 ? Number(input.now) : Date.now();
	const policy = {
		tools: allowTools,
		prefixes
	};
	const buckets = groupBuckets();
	const runtime = /* @__PURE__ */ new Map();
	const sources = /* @__PURE__ */ new Map();
	for (const raw of input.tools ?? []) {
		const name = String(raw?.name ?? "").trim();
		if (!name || runtime.has(name)) continue;
		const source = inferHubToolSource(name, typeof raw?.source === "string" ? raw.source : declaredHubToolSource(raw));
		sources.set(name, source);
		const description = summarizeHubToolDescription(raw?.description);
		const noteKey = hubCatalogNoteKey(name);
		runtime.set(name, {
			name,
			...description ? { description } : {},
			enabled: isHubAllowedTool(name, policy),
			available: true,
			source: source.id,
			...isLockedHubTool(name) ? { locked: true } : {},
			...HUB_EXECUTION_TOOLS.includes(name) ? { risk: true } : {},
			...noteKey ? { noteKey } : {}
		});
	}
	let syntheticCount = 0;
	for (const name of HOST_SESSION_TOOLS) {
		if (runtime.has(name)) continue;
		sources.set(name, HOST_SESSION_SOURCE);
		runtime.set(name, {
			name,
			description: HOST_SESSION_TOOL_EVIDENCE[name],
			enabled: isHubAllowedTool(name, policy),
			available: true,
			synthetic: true,
			source: HOST_SESSION_SOURCE.id,
			...name === "plugin_manager" ? { noteKey: "pluginManager" } : {},
			...hubCatalogNoteKey(name) ? { noteKey: hubCatalogNoteKey(name) } : {},
			...isLockedHubTool(name) ? { locked: true } : {},
			...HUB_EXECUTION_TOOLS.includes(name) ? { risk: true } : {}
		});
		syntheticCount += 1;
	}
	for (const entry of runtime.values()) bucketOf(buckets, sources.get(entry.name)).items.push(entry);
	for (const prefix of prefixes) {
		const matches = [...runtime.values()].filter((entry) => entry.name.startsWith(prefix));
		if (matches.length === 0) continue;
		const source = new Set(matches.map((entry) => entry.source)).size === 1 ? sources.get(matches[0].name) : inferHubToolSource(prefix);
		bucketOf(buckets, source).items.push({
			name: prefix,
			prefix: true,
			description: `前缀规则：放行所有 ${prefix}* 工具（当前匹配 ${matches.length} 个）`,
			enabled: true,
			available: true,
			source: source.id
		});
	}
	const stale = [];
	for (const name of allowTools) {
		if (runtime.has(name)) continue;
		const source = inferHubToolSource(name);
		stale.push({
			name,
			enabled: true,
			available: false,
			stale: true,
			source: source.id,
			...isLockedHubTool(name) ? { locked: true } : {},
			...HUB_EXECUTION_TOOLS.includes(name) ? { risk: true } : {},
			...hubCatalogNoteKey(name) ? { noteKey: hubCatalogNoteKey(name) } : {}
		});
	}
	for (const prefix of prefixes) {
		if ([...runtime.values()].some((entry) => entry.name.startsWith(prefix))) continue;
		const source = inferHubToolSource(prefix);
		stale.push({
			name: prefix,
			prefix: true,
			enabled: true,
			available: false,
			stale: true,
			source: source.id
		});
	}
	return finalizeHubCatalog(buckets, stale, now, {
		mode: "dynamic",
		toolCount: runtime.size,
		syntheticCount
	});
}
/**
* FALLBACK catalog: the built-in knowledge list, still grouped by the same
* source rules, and still carrying EVERY whitelisted entry (an entry the list
* does not know is added to the host group rather than dropped). `available`
* stays undefined because this path cannot verify runtime presence, and no
* stale group is fabricated from an unverifiable comparison.
*/
function buildFallbackHubCatalog(input) {
	const allowTools = normalizePolicyList(input.allowTools ?? []);
	const prefixes = normalizePolicyList(input.prefixes ?? []);
	const now = Number.isFinite(Number(input.now)) && Number(input.now) > 0 ? Number(input.now) : Date.now();
	const policy = {
		tools: allowTools,
		prefixes
	};
	const buckets = groupBuckets();
	const seen = /* @__PURE__ */ new Set();
	let listed = 0;
	const push = (item, source) => {
		bucketOf(buckets, source).items.push(item);
		if (item.prefix !== true) listed += 1;
	};
	for (const group of BUILTIN_HUB_CATALOG) for (const entry of group.items) {
		if (seen.has(entry.name)) continue;
		seen.add(entry.name);
		const hostSession = entry.prefix !== true && HOST_SESSION_TOOLS.includes(entry.name);
		const source = hostSession ? HOST_SESSION_SOURCE : inferHubToolSource(entry.name);
		push({
			name: entry.name,
			...entry.prefix ? { description: `前缀规则：放行所有 ${entry.name}* 工具（内置清单，运行时未核验）` } : {},
			...hostSession ? { description: HOST_SESSION_TOOL_EVIDENCE[entry.name] } : {},
			...entry.prefix ? { prefix: true } : {},
			...hostSession ? {
				available: true,
				synthetic: true
			} : {},
			...entry.locked || isLockedHubTool(entry.name) ? { locked: true } : {},
			...entry.risk || HUB_EXECUTION_TOOLS.includes(entry.name) ? { risk: true } : {},
			...entry.noteKey ? { noteKey: entry.noteKey } : hostSession && entry.name === "plugin_manager" ? { noteKey: "pluginManager" } : hubCatalogNoteKey(entry.name) ? { noteKey: hubCatalogNoteKey(entry.name) } : {},
			enabled: entry.prefix ? prefixes.includes(entry.name) : isHubAllowedTool(entry.name, policy),
			source: source.id
		}, source);
	}
	for (const name of [...allowTools, ...prefixes]) {
		if (seen.has(name)) continue;
		seen.add(name);
		const isPrefix = prefixes.includes(name);
		const hostSession = !isPrefix && HOST_SESSION_TOOLS.includes(name);
		const source = hostSession ? HOST_SESSION_SOURCE : inferHubToolSource(name);
		push({
			name,
			...isPrefix ? { prefix: true } : {},
			description: hostSession ? HOST_SESSION_TOOL_EVIDENCE[name] : "白名单条目（内置回退：运行时是否存在未核验）",
			...hostSession ? {
				available: true,
				synthetic: true
			} : {},
			...isLockedHubTool(name) ? { locked: true } : {},
			...hostSession && name === "plugin_manager" ? { noteKey: "pluginManager" } : hubCatalogNoteKey(name) ? { noteKey: hubCatalogNoteKey(name) } : {},
			enabled: true,
			source: source.id
		}, source);
	}
	return finalizeHubCatalog(buckets, [], now, {
		mode: "fallback",
		toolCount: listed,
		warning: input.warning ?? "动态目录不可用，已回退内置清单"
	});
}
/**
* Drop whitelist entries the runtime no longer has. Locked entries are kept
* even when absent (the guard always allows them, so writing them out would
* only be relabelled next read); a prefix is kept while any runtime tool
* matches it.
*/
function cleanStaleHubPolicy(input) {
	const runtime = new Set((input.runtimeNames ?? []).map((name) => String(name ?? "").trim()).filter(Boolean));
	for (const name of HOST_SESSION_TOOLS) runtime.add(name);
	const tools = normalizePolicyList(input.allowTools ?? []);
	const prefixes = normalizePolicyList(input.prefixes ?? []);
	const removedNames = [];
	return {
		tools: tools.filter((name) => {
			const keep = runtime.has(name) || isLockedHubTool(name);
			if (!keep) removedNames.push(name);
			return keep;
		}),
		prefixes: prefixes.filter((prefix) => {
			const keep = [...runtime].some((name) => name.startsWith(prefix));
			if (!keep) removedNames.push(prefix);
			return keep;
		}),
		removed: removedNames.length,
		removedNames
	};
}
const item = (name, extra = {}) => ({
	name,
	...extra
});
/**
* The built-in catalog — the FALLBACK path only (R39). It still lists every
* tool the plugin knows about (so a host without `ctx.tools.definitions()` has
* a truthful, default-denied screen instead of a blank one), but the normal
* path is the runtime list grouped by source.
*/
const BUILTIN_HUB_CATALOG = Object.freeze([
	{
		id: "memory",
		items: [
			item("memory_remember"),
			item("memory_recall", { locked: true }),
			item("memory_history"),
			item("memory_topicsets"),
			item("memory_new_topicset"),
			item("memory_export"),
			item("memory_scan"),
			item("memory_set_model"),
			item("memory_toolize"),
			item("memory_ui"),
			item("memory_raise_question"),
			item("sm_cap_doc", {
				locked: true,
				noteKey: "capabilityDoc"
			})
		]
	},
	{
		id: "dispatch",
		items: [
			item("memory_dispatch", { locked: true }),
			item("memory_resume"),
			item("memory_questions", { locked: true })
		]
	},
	{
		id: "comm",
		items: [
			item("ask_user_question", { locked: true }),
			item("send_message", { locked: true }),
			item("wait_agent"),
			item("list_agents"),
			item("interrupt_agent", { risk: true }),
			item("propose_action")
		]
	},
	{
		id: "readonly",
		items: [
			item("read"),
			item("read_image"),
			item("glob"),
			item("grep"),
			item("lsp"),
			item("session_search"),
			item("session_trace"),
			item("session_event_search"),
			item("session_event_trace"),
			item("session_event_read"),
			item("list_subagent_models"),
			item("job_list"),
			item("job_output")
		]
	},
	{
		id: "schedule",
		items: [item("schedule_", { prefix: true })]
	},
	{
		id: "other",
		items: [
			item("run_code", { locked: true }),
			item("plugin_manager", { noteKey: "pluginManager" }),
			item("skill"),
			item("todo_write"),
			item("present"),
			item("update_goal"),
			item("create_goal"),
			item("get_goal"),
			item("cordis_inspect_list"),
			item("cordis_inspect_query"),
			item("web_search"),
			item("web_fetch"),
			...HUB_EXECUTION_TOOLS.map((name) => item(name, { risk: true })),
			item("terminal_list", { risk: true }),
			item("terminal_open", { risk: true }),
			item("terminal_read", { risk: true }),
			item("terminal_close", { risk: true }),
			item("terminal_signal", { risk: true }),
			item("job_kill", { risk: true }),
			item("ralph", { risk: true }),
			item("spawn_teammate", { risk: true })
		]
	}
]);
// src/panel/settings.ts
/**
* Panel settings RPC handlers: hub policy whitelist, model defaults/reasoning,
* and host preset/model/permission catalogs.
* @module supermemory/panel/settings
*/
function runtimeHubTools(deps) {
	const ctx = deps.ctx;
	const tools = ctx?.tools ?? (typeof ctx?.get === "function" ? ctx.get("tools") : void 0);
	const readList = typeof tools?.getAll === "function" ? {
		fn: () => tools.getAll(),
		label: "ctx.tools.getAll()"
	} : typeof tools?.definitions === "function" ? {
		fn: () => tools.definitions(),
		label: "ctx.tools.definitions()"
	} : void 0;
	if (!readList) throw new Error("宿主未暴露 ctx.tools.getAll() / ctx.tools.definitions()");
	const definitions = readList.fn();
	if (!Array.isArray(definitions)) throw new Error(`${readList.label} 未返回数组`);
	const descriptors = [];
	for (const definition of definitions) {
		const record = definition;
		const name = String(record?.name ?? "").trim();
		if (!name) continue;
		const declared = declaredHubToolSource(definition);
		const description = typeof record?.description === "string" ? record.description : void 0;
		descriptors.push({
			name,
			...description ? { description } : {},
			...declared ? { source: declared } : {}
		});
	}
	if (descriptors.length === 0) throw new Error(`${readList.label} 返回空清单`);
	return descriptors;
}
function hubPolicyCatalogSnapshot(deps, allowTools, prefixes) {
	const now = Date.now();
	try {
		return buildHubCatalog({
			tools: runtimeHubTools(deps),
			allowTools,
			prefixes,
			now
		});
	} catch (error) {
		const warning = `动态工具目录生成失败，已回退内置清单：${String(error instanceof Error ? error.message : error).slice(0, 200)}`;
		console.warn("supermemory: " + warning);
		return buildFallbackHubCatalog({
			allowTools,
			prefixes,
			now,
			warning
		});
	}
}
function getHubPolicy(deps, cwd) {
	const workspaceKey = workspaceKeyOf(cwd);
	const resolved = readHubPolicy(deps.store, workspaceKey, (message) => console.warn(message));
	const snapshot = hubPolicyCatalogSnapshot(deps, resolved.tools, resolved.prefixes);
	return {
		workspaceKey,
		tools: [...resolved.tools],
		prefixes: [...resolved.prefixes],
		source: resolved.source,
		locked: [...LOCKED_HUB_TOOLS],
		defaults: {
			tools: [...DEFAULT_HUB_TOOLS],
			prefixes: [...DEFAULT_HUB_PREFIXES]
		},
		catalog: snapshot.groups,
		catalogMeta: snapshot.meta,
		stale: snapshot.stale
	};
}
async function cleanupStaleHubPolicy(deps, cwd) {
	const workspaceKey = workspaceKeyOf(cwd);
	const resolved = readHubPolicy(deps.store, workspaceKey, (message) => console.warn(message));
	let runtimeNames;
	try {
		runtimeNames = runtimeHubTools(deps).map((tool) => tool.name);
	} catch (error) {
		return {
			status: "error",
			message: `动态目录不可用，无法判断失效条目：${String(error instanceof Error ? error.message : error).slice(0, 160)}`
		};
	}
	const cleaned = cleanStaleHubPolicy({
		allowTools: resolved.tools,
		prefixes: resolved.prefixes,
		runtimeNames
	});
	if (cleaned.removed === 0) return {
		status: "ok",
		message: "没有失效条目需要清理。"
	};
	try {
		await writeHubPolicy(deps.store, workspaceKey, cleaned.tools, cleaned.prefixes);
	} catch (error) {
		return {
			status: "error",
			message: `清理失效条目失败：${String(error).slice(0, 160)}`
		};
	}
	const preview = cleaned.removedNames.slice(0, 5).join("、") + (cleaned.removedNames.length > 5 ? "…" : "");
	return {
		status: "ok",
		message: `已清理 ${cleaned.removed} 个失效条目（${preview}）并保存。` + (resolved.source === "default" ? "原为内置默认，本次已写入工作区自定义白名单。" : "")
	};
}
async function setHubPolicy(deps, cwd, patch) {
	const workspaceKey = workspaceKeyOf(cwd);
	if (patch.reset) {
		try {
			await resetHubPolicy(deps.store, workspaceKey);
		} catch (error) {
			return {
				status: "error",
				message: `恢复默认失败：${String(error).slice(0, 160)}`
			};
		}
		return {
			status: "ok",
			message: "已恢复内置默认白名单（下一个工具调用即生效）。"
		};
	}
	const tools = Array.isArray(patch.tools) ? patch.tools : void 0;
	const prefixes = Array.isArray(patch.prefixes) ? patch.prefixes : void 0;
	if (!tools || !prefixes) return {
		status: "error",
		message: "保存白名单需要同时提供 tools 与 prefixes 两个列表。"
	};
	try {
		await writeHubPolicy(deps.store, workspaceKey, tools, prefixes);
	} catch (error) {
		return {
			status: "error",
			message: `保存失败：${String(error).slice(0, 160)}`
		};
	}
	return {
		status: "ok",
		message: "白名单已保存（下一个工具调用即生效）。"
	};
}
function getModelDefaults(deps, cwd) {
	return readModelDefaults(deps.store, workspaceKeyOf(cwd));
}
async function setModelDefaults(deps, cwd, patch) {
	const workspaceKey = workspaceKeyOf(cwd);
	const hub = patch?.hub === null ? null : patch?.hub ?? void 0;
	const branch = patch?.branch === null ? null : patch?.branch ?? void 0;
	if (!patch?.reset && hub === void 0 && branch === void 0) return {
		status: "error",
		message: "没有要保存的默认模型。"
	};
	if (deps.ctx) {
		if (hub) {
			const validated = await validateReasoningEffort(deps.ctx, hub);
			if (!validated.ok) return {
				status: "error",
				message: "中枢默认模型：" + validated.message
			};
		}
		if (branch) {
			const validated = await validateReasoningEffort(deps.ctx, branch);
			if (!validated.ok) return {
				status: "error",
				message: "分支默认模型：" + validated.message
			};
		}
	}
	try {
		const saved = await writeModelDefaults(deps.store, workspaceKey, { ...patch?.reset ? { reset: true } : {
			hub,
			branch
		} });
		const hubName = saved.hub ? `${saved.hub.provider}/${saved.hub.model}` : "跟随宿主默认";
		const branchName = saved.branch ? `${saved.branch.provider}/${saved.branch.model}` : "跟随话题集/中枢/宿主默认";
		return {
			status: "ok",
			message: patch?.reset ? "已恢复默认设置（中枢/分支会话跟随既有链路）。" : `默认模型已保存：中枢会话 ${hubName}；分支会话 ${branchName}。`
		};
	} catch (error) {
		return {
			status: "error",
			message: `保存默认模型失败：${String(error).slice(0, 160)}`
		};
	}
}
async function getModelReasoning(deps, provider, model) {
	const known = deps.ctx ? await resolveModelReasoning(deps.ctx, provider, model) : void 0;
	return {
		provider,
		model,
		known: known !== void 0,
		efforts: known?.efforts ?? [],
		...known?.defaultEffort ? { defaultEffort: known.defaultEffort } : {}
	};
}
async function listAgentPresets(deps) {
	const ctx = deps.ctx;
	if (!ctx) return [];
	try {
		const service = ctx.get("agentPresets");
		if (!service || typeof service.list !== "function") return [];
		const rows = await service.list();
		const defaultId = service.defaultId;
		return rows.map((row) => ({
			id: row.id,
			...row.name ? { name: row.name } : {},
			...row.description ? { description: row.description } : {},
			isDefault: row.id === defaultId
		}));
	} catch (error) {
		console.warn("supermemory: agent preset roster unavailable: " + String(error).slice(0, 160));
		return [];
	}
}
async function listModelCatalog(deps) {
	const ctx = deps.ctx;
	if (!ctx) return {
		providers: [],
		models: []
	};
	try {
		return await enumerateModels(ctx);
	} catch (error) {
		console.warn("supermemory: model catalog unavailable: " + String(error).slice(0, 160));
		return {
			providers: [],
			models: []
		};
	}
}
async function listPermissions(deps) {
	const ctx = deps.ctx;
	if (!ctx) return {
		options: [],
		defaultPreset: ""
	};
	try {
		const service = ctx.get("permissionPresets");
		if (!service || typeof service.catalog !== "function") return {
			options: [],
			defaultPreset: ""
		};
		return service.catalog();
	} catch (error) {
		console.warn("supermemory: permission catalog unavailable: " + String(error).slice(0, 160));
		return {
			options: [],
			defaultPreset: ""
		};
	}
}
// src/panel.ts
var panel_exports = /* @__PURE__ */ __exportAll({ SupermemoryPanelService: () => SupermemoryPanelService });
/** Plain text of one model content block; tool calls stay visible as a marker. */
function chatBlockText(block) {
	if (!block || typeof block !== "object") return "";
	const record = block;
	switch (record.type) {
		case "text": return String(record.text ?? "");
		case "tool-call": return `（调用 ${String(record.name ?? "工具")}）`;
		case "image": return "（图片）";
		case "file": return "（文件）";
		default: return "";
	}
}
/** Join one message's content blocks into chat text. */
function chatMessageText(content, maxChars = 1200) {
	if (!Array.isArray(content)) return "";
	const text = content.map(chatBlockText).filter(Boolean).join("\n").trim();
	return clipMarked(text, maxChars);
}
/**
* R19 需求⑤: project a `sessionQuery.readSurface()` event list onto chat rows.
*/
function projectChatEvents(events, limit = 80) {
	const rows = [];
	for (const event of events) {
		const type = String(event?.type ?? "");
		const data = event?.data;
		if (!data || !data.message) continue;
		if (type === "user/message") {
			const text = chatMessageText(data.message.content);
			if (text) rows.push({
				seq: Number(event.seq ?? 0),
				role: "user",
				text,
				at: Number(event.time ?? 0)
			});
		} else if (type === "assistant/message") {
			const text = chatMessageText(data.message.content);
			if (text) rows.push({
				seq: Number(event.seq ?? 0),
				role: "assistant",
				text,
				at: Number(event.time ?? 0)
			});
		} else if (type === "tool/result") {
			const body = chatMessageText(data.message.content, 600);
			if (body) rows.push({
				seq: Number(event.seq ?? 0),
				role: "tool",
				text: data.isError ? `（工具失败）${body}` : body,
				at: Number(event.time ?? 0)
			});
		}
	}
	const cap = Math.max(1, Math.min(400, Math.floor(limit) || 80));
	const truncated = rows.length > cap;
	return {
		messages: truncated ? rows.slice(-cap) : rows,
		truncated
	};
}
var SupermemoryPanelService = class {
	deps;
	collectionPolicy;
	constructor(store, ctx, options = {}) {
		this.collectionPolicy = collectionWritePolicy(options.collectionProfile);
		this.deps = {
			store,
			...ctx ? { ctx } : {},
			collectionPolicy: this.collectionPolicy
		};
	}
	listTopicSets(cwd) {
		return listTopicSets(this.deps, cwd);
	}
	hubState(cwd, sessionId) {
		return hubState(this.deps, cwd, sessionId);
	}
	listHubSessions(cwd) {
		return listHubSessions(this.deps, cwd);
	}
	listHubBranches(cwd, hubSessionId, limit = 20) {
		return listHubBranches(this.deps, cwd, hubSessionId, limit);
	}
	renameSessionTitle(cwd, sessionId, title) {
		return renameSessionTitle(this.deps, cwd, sessionId, title);
	}
	resetSessionTitle(cwd, sessionId) {
		return resetSessionTitle(this.deps, cwd, sessionId);
	}
	repairSessionTitle(cwd, sessionId) {
		return repairSessionTitle(this.deps, cwd, sessionId);
	}
	listAllTopicSets(cwd) {
		return listAllTopicSets(this.deps, cwd);
	}
	listAllBranches(cwd, topicSetId, limit = 100) {
		return listAllBranches(this.deps, cwd, topicSetId, limit);
	}
	listRunningBranches(cwd, hubSessionId, recentWindowMs) {
		return listRunningBranches(this.deps, cwd, hubSessionId, recentWindowMs);
	}
	getBranchDetail(cwd, branchSessionId) {
		return getBranchDetail(this.deps, cwd, branchSessionId);
	}
	resumeBranch(cwd, branchSessionId, options = {}) {
		return resumeBranch(this.deps, cwd, branchSessionId, options);
	}
	ignoreBranchFailure(cwd, branchSessionId) {
		return ignoreBranchFailure(this.deps, cwd, branchSessionId);
	}
	readSessionMessages(sessionId, limit = 80) {
		return readSessionMessages(this.deps, sessionId, projectChatEvents, limit);
	}
	sendSessionMessage(sessionId, text) {
		return sendSessionMessage(this.deps, sessionId, text);
	}
	createTopicSet(cwd, title, tags, summary) {
		return createTopicSet(this.deps, cwd, title, tags, summary);
	}
	updateTopicSetSummary(id, summary, tags) {
		return updateTopicSetSummary(this.deps, id, summary, tags);
	}
	createTopicSetSession(cwd, topicSetIds, options = {}, firstMessage = "") {
		return createTopicSetSession(this.deps, cwd, topicSetIds, options, firstMessage);
	}
	createHubSession(cwd, options = {}, firstMessage = "") {
		return createHubSession(this.deps, cwd, options, firstMessage);
	}
	followupTopicSet(cwd, topicSetId, text) {
		return followupTopicSet(this.deps, cwd, topicSetId, text);
	}
	sessionBadge(sessionId) {
		return sessionBadge(this.deps, sessionId);
	}
	listMemories(cwd, query, limit) {
		return listMemories(this.deps, cwd, query, limit);
	}
	createMemory(cwd, text, key, title, tags) {
		return createMemory(this.deps, cwd, text, key, title, tags);
	}
	updateMemory(cwd, id, text, key, title, tags) {
		return updateMemory(this.deps, cwd, id, text, key, title, tags);
	}
	deleteMemory(cwd, id) {
		return deleteMemory(this.deps, cwd, id);
	}
	setMemoryStatus(cwd, id, status) {
		return setMemoryStatus(this.deps, cwd, id, status);
	}
	listMemoryCollections(cwd) {
		return listMemoryCollections(this.deps, cwd);
	}
	listMemoriesByCollection(cwd, collectionId, query, limit) {
		return listMemoriesByCollection(this.deps, cwd, collectionId, query, limit);
	}
	getMemoryDetail(cwd, id) {
		return getMemoryDetail(this.deps, cwd, id);
	}
	suggestMemoryShape(text) {
		return suggestMemoryShape(text);
	}
	getHubPolicy(cwd) {
		return getHubPolicy(this.deps, cwd);
	}
	cleanupStaleHubPolicy(cwd) {
		return cleanupStaleHubPolicy(this.deps, cwd);
	}
	setHubPolicy(cwd, patch) {
		return setHubPolicy(this.deps, cwd, patch);
	}
	getModelDefaults(cwd) {
		return getModelDefaults(this.deps, cwd);
	}
	setModelDefaults(cwd, patch) {
		return setModelDefaults(this.deps, cwd, patch);
	}
	getModelReasoning(provider, model) {
		return getModelReasoning(this.deps, provider, model);
	}
	listAgentPresets() {
		return listAgentPresets(this.deps);
	}
	listModelCatalog() {
		return listModelCatalog(this.deps);
	}
	listPermissions() {
		return listPermissions(this.deps);
	}
	listTools(cwd) {
		return listTools(this.deps, cwd);
	}
	acceptProposal(cwd, id) {
		return acceptProposal(this.deps, cwd, id);
	}
	declineProposal(cwd, id) {
		return declineProposal(this.deps, cwd, id);
	}
	editTool(id, patch) {
		return editTool(this.deps, id, patch);
	}
	deleteTool(id) {
		return deleteTool(this.deps, id);
	}
	listSkills(cwd) {
		return listSkills(this.deps, cwd);
	}
	updateSkill(cwd, name, patch) {
		return updateSkill(this.deps, cwd, name, patch);
	}
	runTool(id, options = {}) {
		return runTool(this.deps, id, options);
	}
};
/** Mount the panel service and register its remote descriptors. */
function attachPanel(ctx, store, options = {}) {
	if (!store) return () => {};
	const service = new SupermemoryPanelService(store, ctx, options);
	Object.defineProperty(service, "typertRemote", {
		value: Object.freeze({
			service,
			serviceKey: "supermemoryPanel",
			namespace: "supermemoryPanel"
		}),
		enumerable: false
	});
	ctx.provide("supermemoryPanel", service);
	return attachPanelRegistration(ctx);
}
export { attachBranchToWorkspace as A, relaySource as B, flushObserve as C, settleInterruptedDispatches as D, reportBranchFailure as E, noModelMessage as F, verifyTopicSetTitle as G, ensureMemberTitle as H, readAgentSelection as I, resolveModelForSession as L, agentCwdOf as M, describeSelection as N, settleOpenDispatches as O, ensureAgentModel as P, sourceLabel as R, attachObserve as S, relayCardFields as T, findVerifyTopicSet as U, applySessionTitle as V, topicSetPairScore as W, compositionSetup as _, isHubAllowedTool as a, parseMemberModel as b, splitMemoryEntries as c, migrateSessionTitles as d, listInterruptedDispatches as f, branchHandles as g, resumeDispatch as h, isCapabilityExecutionTool as i, unarchiveAllKnownLegacyBranches as j, RESUME_NEXT_ACTION as k, attachSessionTitleObserver as l, renderInterruptedList as m, panel_exports as n, mergeLockedHubPolicies as o, notifyInterruptedDispatches as p, CAPABILITY_DOC_TOOL as r, readHubPolicy as s, attachPanel as t, reconcileTitles as u, detachIdleBranches as v, isDispatchInput as w, runDispatch as x, hubComposition as y, dispatchSource as z };
