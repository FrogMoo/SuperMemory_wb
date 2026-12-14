import { t as __exportAll } from "./rolldown-runtime-BJohB4LM.js";
import { i as loadHostModule, r as workspaceKeyOf, t as newId } from "./store-B-_UY2pi.js";
import { C as isShellIdentity, _ as splitFactsBlock, a as archiveShellSkills, c as readSkillVersionAt, d as upsertCapabilitySkill, f as bodyHashOf, i as archiveCapabilitySkill, l as resolveCapabilityRoot, m as parseSkillMarkdown, n as adoptCapabilityDocVersion, o as archivedCapabilityDocFiles, r as archiveCapabilityDoc, s as capabilityDocPath, u as resolveSkillRoot, x as capabilitySkillNames } from "./skill-forge-8aqVebJf.js";
import { A as INJECTION_TITLES, C as normalizeSpace, D as recallMemories, E as queryWeights, H as collapseWhitespace, I as normalizeTags, J as titleSignalWeight, S as isGenericTerm, V as clipCodepoints, W as isQualityAutoTag, b as hashText, c as recallEntriesWithCollections, h as hubSelection, j as injectionTitle, k as tokenize, m as enumerateModels, o as listCollections, v as estimateTokens, w as stripEnvelope, x as isFlowToken, y as extractToolEvidence } from "./memory-collections-eHnoVX5D.js";
import { C as touchTopicSet, T as updateTopicSetShape, f as listTopicSets, n as clipAtBoundary, p as noteRoutingDrift, t as charCount, u as getRouting, v as sameWorkspaceKey, y as setRouting } from "./clip-CH86XEr9.js";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
// src/retrieval-plan.ts
/**
* Layered retrieval plan (R63 / Q01, Q06-Q11, Q18).
*
* 一条共享流水线，自动注入（prestep）与显式工具（memory_recall）只在入参和
* 输出形态上不同，排序逻辑相同：
*
*   L0 normalize  剥注入信封 / 流程令牌 / 通用词 / 工具噪声（纯函数）
*   L1 rules      BM25+IDF 候选 + 三道门（词数/索引/分数；legacy 可回滚）
*   L2 rerank     仅 topK 白名单；shadow；失败保持 L1；只否决/重排不新增
*   L3 dedupe     跨轮 id + 近重复 + 同集合限流
*   L4 budget     token 估算；共享预算；优先高相关记忆
*   L5 observe    结构化诊断只落 id/hash，不落正文
*
* Host-free：本模块不依赖 DSH 宿主，smoke 可直接跑。
* @module supermemory/retrieval-plan
*/
/** L0: strip envelopes, flow ids, generic words; separate intent from tool evidence. */
function normalizeRetrievalQuery(text, options = {}) {
	const maxChars = Math.max(64, options.maxChars ?? 2e3);
	const maxTokens = Math.max(8, options.maxTokens ?? 200);
	const rawText = String(text ?? "");
	const stripped = stripEnvelope(rawText).slice(0, maxChars);
	const normalized = normalizeSpace(stripped);
	const allTokens = tokenize(normalized);
	const flow = [];
	const generic = [];
	const intentTerms = [];
	for (const token of allTokens) {
		if (isFlowToken(token)) {
			flow.push(token);
			continue;
		}
		if (isGenericTerm(token)) {
			generic.push(token);
			continue;
		}
		if (!intentTerms.includes(token)) intentTerms.push(token);
		if (intentTerms.length >= maxTokens) break;
	}
	const fallbackTerms = [...new Set(allTokens.filter((token) => !isFlowToken(token)))].slice(0, maxTokens);
	const evidenceText = options.evidence ? extractToolEvidence(options.evidence, 600) : "";
	const evidenceTokens = tokenize(evidenceText);
	const evidenceTerms = [];
	for (const token of evidenceTokens) {
		if (isFlowToken(token) || isGenericTerm(token)) continue;
		if (!evidenceTerms.includes(token)) evidenceTerms.push(token);
		if (evidenceTerms.length >= Math.min(40, maxTokens)) break;
	}
	const terms = intentTerms.map((term) => ({
		term,
		weight: 1,
		source: "intent"
	}));
	const evidenceWeight = Math.max(.05, Math.min(.6, options.evidenceWeight ?? .35));
	for (const term of evidenceTerms) {
		if (terms.find((candidate) => candidate.term === term)) continue;
		terms.push({
			term,
			weight: evidenceWeight,
			source: "evidence"
		});
	}
	return {
		raw: rawText,
		normalized,
		tokens: allTokens,
		intentTerms,
		evidenceTerms,
		terms,
		fallbackTerms,
		quality: intentTerms.length >= 2 ? "ok" : intentTerms.length === 1 ? "short" : allTokens.length === 0 || flow.length > 0 && generic.length === 0 ? "empty" : "generic-only",
		removed: {
			envelope: stripped !== rawText.trim(),
			flow,
			generic
		}
	};
}
/** Build per-workspace corpus statistics. Callers pass only this workspace's memories. */
function buildCorpusStats(memories) {
	const df = /* @__PURE__ */ new Map();
	const lengths = /* @__PURE__ */ new Map();
	let total = 0;
	for (const [id, memory] of memories) {
		const tokens = [
			...tokenize(memory.title ?? ""),
			...tokenize((memory.keywords ?? []).join(" ")),
			...tokenize(memory.text ?? "")
		];
		lengths.set(id, tokens.length);
		total += tokens.length;
		for (const term of new Set(tokens)) df.set(term, (df.get(term) ?? 0) + 1);
	}
	return {
		n: memories.length,
		avgdl: memories.length > 0 ? total / memories.length : 0,
		df,
		lengths
	};
}
function idfOf(term, stats) {
	const n = stats.n;
	const df = stats.df.get(term) ?? 0;
	if (n <= 0 || df <= 0) return 0;
	return Math.log(1 + (n - df + .5) / (df + .5));
}
function bagOf$1(text) {
	const bag = /* @__PURE__ */ new Map();
	for (const token of tokenize(text)) bag.set(token, (bag.get(token) ?? 0) + 1);
	return bag;
}
const BM25_K1 = 1.2;
const BM25_B = .75;
/** L1 rule score: field-weighted BM25 over title/tags/body (title ×4 / tags ×3 / body ×1). */
function scoreEntryBm25(memory, query, stats) {
	const titleBag = bagOf$1(memory.title ?? "");
	const tagBag = bagOf$1((memory.keywords ?? []).join(" "));
	const bodyBag = bagOf$1(memory.text ?? "");
	const docLength = [...titleBag.values()].reduce((sum, value) => sum + value, 0) + [...tagBag.values()].reduce((sum, value) => sum + value, 0) + [...bodyBag.values()].reduce((sum, value) => sum + value, 0);
	const avgdl = stats.avgdl > 0 ? stats.avgdl : Math.max(1, docLength);
	const titleIsBody = titleSignalWeight(memory.title, memory.text) === 0;
	let raw = 0;
	let maxRaw = 0;
	let distinctTerms = 0;
	let intentDistinctTerms = 0;
	let titleHits = 0;
	let tagHits = 0;
	let bodyHits = 0;
	let bodyDeep = false;
	for (const term of query.terms) {
		const titleTf = titleBag.get(term.term) ?? 0;
		const tagTf = tagBag.get(term.term) ?? 0;
		const bodyTf = bodyBag.get(term.term) ?? 0;
		const idf = idfOf(term.term, stats);
		maxRaw += term.weight * 4 * idf;
		if (titleTf === 0 && tagTf === 0 && bodyTf === 0) continue;
		distinctTerms += 1;
		if (term.source === "intent") intentDistinctTerms += 1;
		if (titleTf > 0) titleHits += 1;
		if (tagTf > 0) tagHits += 1;
		if (bodyTf > 0) bodyHits += 1;
		if (bodyTf >= 2) bodyDeep = true;
		let tf = 0;
		let weight = 0;
		if (titleTf > 0 && !titleIsBody) {
			tf = titleTf;
			weight = 4;
		} else if (tagTf > 0) {
			tf = tagTf;
			weight = 3;
		} else if (bodyTf > 0) {
			tf = bodyTf;
			weight = 1;
		}
		if (tf === 0) continue;
		const saturation = tf * 2.2 / (tf + BM25_K1 * (.25 + BM25_B * (docLength / Math.max(1, avgdl))));
		raw += term.weight * weight * idf * saturation;
	}
	const normalized = maxRaw > 0 ? raw / maxRaw : 0;
	const reasons = [];
	if (titleHits > 0) reasons.push("title");
	if (tagHits > 0) reasons.push("tags");
	if (bodyHits > 0) reasons.push("body");
	if (titleIsBody) reasons.push("title=body-no-double-count");
	return {
		raw,
		normalized,
		direct: raw,
		distinctTerms,
		intentDistinctTerms,
		titleHits,
		tagHits,
		bodyHits,
		bodyDeep,
		titleIsBody,
		reasons
	};
}
function decay(createdAt, now, halfLifeDays) {
	const ageDays = Math.max(0, (now - createdAt) / 864e5);
	return Math.pow(.5, ageDays / Math.max(1, halfLifeDays));
}
/** Stage 1 (balanced): only collections sharing >=2 non-generic terms / >=2 dimensions. */
function rankCollectionsForQuery(collections, query, profile = "balanced", limit = 3) {
	const terms = query.intentTerms.length > 0 ? query.intentTerms : query.fallbackTerms;
	if (terms.length === 0) return [];
	const matches = [];
	for (const [collectionId, row] of collections) {
		if (row.status === "archived") continue;
		const titleBag = bagOf$1(row.title ?? "");
		const tagBag = bagOf$1((row.keywords ?? []).join(" "));
		const bodyBag = bagOf$1(row.summary ?? "");
		const sharedTerms = [];
		let score = 0;
		let dimensions = 0;
		let titleHit = 0;
		let tagHit = 0;
		let bodyHit = 0;
		for (const term of terms) {
			const inTitle = titleBag.has(term);
			const inTags = tagBag.has(term);
			const inBody = bodyBag.has(term);
			if (!inTitle && !inTags && !inBody) continue;
			sharedTerms.push(term);
			if (inTitle) {
				titleHit += 1;
				score += 4;
			}
			if (inTags) {
				tagHit += 1;
				score += 3;
			}
			if (inBody) {
				bodyHit += 1;
				score += 1;
			}
		}
		if (titleHit > 0) dimensions += 1;
		if (tagHit > 0) dimensions += 1;
		if (bodyHit > 0) dimensions += 1;
		const strict = profile === "strict";
		const minShared = strict ? 2 : 2;
		if (sharedTerms.length < minShared || dimensions < 2) continue;
		const tier = score >= (strict ? 3.2 : 2.4) && dimensions >= 2 ? "high" : score >= 1 ? "medium" : "low";
		if (tier === "low") continue;
		matches.push({
			collectionId,
			title: row.title,
			keywords: [...row.keywords ?? []],
			score,
			tier,
			sharedTerms,
			dimensions
		});
	}
	matches.sort((left, right) => right.score - left.score || right.sharedTerms.length - left.sharedTerms.length);
	return matches.slice(0, Math.max(1, Math.min(limit, 8)));
}
function tokensFor(item) {
	return estimateTokens(item.text) + estimateTokens(item.title ?? "") + estimateTokens((item.keywords ?? []).join(" ")) + 2;
}
function shingles(text) {
	const normalized = normalizeSpace(text).toLowerCase();
	const out = /* @__PURE__ */ new Set();
	for (let index = 0; index + 2 < normalized.length; index += 1) out.add(normalized.slice(index, index + 3));
	return out;
}
/** Near-duplicate: >=0.85 3-gram Jaccard, or a near-identical normalized body. */
function isNearDuplicate(left, right) {
	const a = normalizeSpace(left).toLowerCase();
	const b = normalizeSpace(right).toLowerCase();
	if (!a || !b) return false;
	if (a === b) return true;
	const shorter = a.length <= b.length ? a : b;
	const longer = a.length <= b.length ? b : a;
	if (shorter.length >= 24 && longer.includes(shorter) && shorter.length / longer.length >= .85) return true;
	const sa = shingles(a);
	const sb = shingles(b);
	if (sa.size === 0 || sb.size === 0) return false;
	let intersection = 0;
	for (const shingle of sa) if (sb.has(shingle)) intersection += 1;
	return intersection / Math.max(sa.size, sb.size) >= .85;
}
const DEFAULT_RERANK_POLICY = {
	enabled: false,
	shadow: true,
	topK: 8,
	timeoutMs: 3e3,
	minCandidates: 4,
	tieRatio: .25,
	minQueryTokens: 6,
	sendBody: false,
	vetoBelow: 1
};
/** Should this request call the model? Cheap, deterministic trigger. */
function shouldRerank(items, query, policy) {
	if (!policy.enabled) return false;
	if (items.length < Math.max(2, policy.minCandidates)) return false;
	if (query.intentTerms.length >= Math.max(1, policy.minQueryTokens)) return true;
	const first = items[0]?.directScore ?? 0;
	const second = items[1]?.directScore ?? 0;
	if (first <= 0) return false;
	return (first - second) / first <= Math.max(0, policy.tieRatio);
}
/** Build the ONLY data the model may see: no body unless explicitly enabled. */
function buildRerankRequest(query, items, policy) {
	const topK = Math.max(1, Math.min(policy.topK, 16));
	return {
		query: query.normalized.slice(0, 200),
		items: items.slice(0, topK).map((item) => ({
			id: item.memoryId,
			title: item.title ?? "",
			tags: [...item.keywords ?? []],
			...item.collectionTitle ? { collection: item.collectionTitle } : {},
			...policy.sendBody ? { body: String(item.text ?? "").slice(0, 200) } : {}
		}))
	};
}
/** Validate model output: integer relevance 0-3, ids must be in the whitelist. */
function parseRerankAnswer(raw, allowedIds) {
	if (!raw || typeof raw !== "object") return void 0;
	const holder = raw;
	const list = Array.isArray(raw) ? raw : Array.isArray(holder.scores) ? holder.scores : Array.isArray(holder.items) ? holder.items : Array.isArray(holder.verdicts) ? holder.verdicts : void 0;
	if (!list || list.length === 0) return void 0;
	const out = [];
	for (const entry of list) {
		if (!entry || typeof entry !== "object") continue;
		const row = entry;
		const id = typeof row.id === "string" ? row.id : "";
		const value = typeof row.relevance === "number" ? row.relevance : typeof row.score === "number" ? row.score : NaN;
		if (!id || !allowedIds.has(id) || !Number.isInteger(value) || value < 0 || value > 3) continue;
		out.push({
			id,
			relevance: value,
			...typeof row.reason === "string" && row.reason ? { reason: row.reason.slice(0, 120) } : {}
		});
	}
	return out.length > 0 ? out : void 0;
}
/** Apply verdicts: only removes (relevance <= vetoBelow) or reorders existing items. */
function applyRerank(items, verdicts, policy) {
	const order = new Map(verdicts.map((verdict, index) => [verdict.id, {
		relevance: verdict.relevance,
		index
	}]));
	const kept = items.filter((item) => {
		const verdict = order.get(item.memoryId);
		return !verdict || verdict.relevance >= Math.max(1, policy.vetoBelow);
	});
	const scoreOf = (item) => order.get(item.memoryId)?.relevance ?? -1;
	const before = items.map((item) => item.memoryId).join(">");
	const sorted = [...kept].sort((left, right) => scoreOf(right) - scoreOf(left) || items.indexOf(left) - items.indexOf(right));
	return {
		items: sorted,
		changed: before === sorted.map((item) => item.memoryId).join(">") ? 0 : Math.abs(items.length - sorted.length) + 1
	};
}
/** Tiny TTL+LRU cache for rerank verdicts; never stores bodies. */
function createRerankCache(options = {}) {
	const ttl = Math.max(1e3, options.ttlMs ?? 36e5);
	const max = Math.max(1, options.max ?? 500);
	const map = /* @__PURE__ */ new Map();
	const now = options.now ?? Date.now;
	return {
		get(key) {
			const hit = map.get(key);
			if (!hit) return void 0;
			if (now() - hit.at > ttl) {
				map.delete(key);
				return;
			}
			map.delete(key);
			map.set(key, hit);
			return hit.verdicts;
		},
		set(key, verdicts) {
			map.delete(key);
			map.set(key, {
				at: now(),
				verdicts
			});
			while (map.size > max) {
				const oldest = map.keys().next();
				if (oldest.done) break;
				map.delete(oldest.value);
			}
		},
		size() {
			return map.size;
		}
	};
}
function withTimeout(promise, timeoutMs) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(/* @__PURE__ */ new Error("rerank-timeout")), Math.max(1, timeoutMs));
		promise.then((value) => {
			clearTimeout(timer);
			resolve(value);
		}, (error) => {
			clearTimeout(timer);
			reject(error);
		});
	});
}
/** L2: conditional rerank. Failure NEVER falls back to noise; it keeps L1 order. */
async function rerankPlan(items, query, policy, options = {}) {
	if (!policy.enabled) return {
		status: "disabled",
		changed: 0,
		items
	};
	if (!options.runner) return {
		status: "unavailable",
		changed: 0,
		items
	};
	if (!shouldRerank(items, query, policy)) return {
		status: "not-triggered",
		changed: 0,
		items
	};
	const topK = Math.max(1, Math.min(policy.topK, 16));
	const head = items.slice(0, topK);
	const allowed = new Set(head.map((item) => item.memoryId));
	const cache = options.cache;
	const cacheKey = hashText(query.normalized + "|" + head.map((item) => item.memoryId + ":" + item.fingerprint).join(","));
	let verdicts = cache?.get(cacheKey);
	let status = "applied";
	if (!verdicts) try {
		const request = buildRerankRequest(query, items, policy);
		const raw = await withTimeout(options.runner(request), policy.timeoutMs);
		if (raw === void 0 || raw === null) return {
			status: "failed",
			changed: 0,
			items
		};
		const parsed = parseRerankAnswer(raw, allowed);
		if (!parsed) return {
			status: "invalid",
			changed: 0,
			items
		};
		verdicts = parsed;
		cache?.set(cacheKey, parsed);
	} catch (error) {
		status = String(error?.message ?? "").includes("timeout") ? "timeout" : "failed";
		return {
			status,
			changed: 0,
			items
		};
	}
	const applied = applyRerank(items, verdicts, policy);
	if (policy.shadow) return {
		status: "shadow",
		changed: 0,
		items,
		shadowOrder: applied.items.map((item) => item.memoryId)
	};
	return {
		status,
		changed: applied.changed,
		items: applied.items
	};
}
function planItemOf(item, extra = {}) {
	const fingerprint = hashText(normalizeSpace(item.text).toLowerCase(), 8);
	return {
		...item,
		directScore: item.score,
		collectionBoost: 0,
		collectionId: "",
		collectionTitle: "",
		collectionTags: [],
		reason: "legacy",
		fingerprint,
		...extra
	};
}
function diagnosticsOf(query, items, decision, extra) {
	return {
		queryHash: hashText(query.normalized, 8),
		queryTokens: query.terms.length,
		intentTokens: query.intentTerms.length,
		candidateCount: extra.candidateCount,
		gateRejected: extra.gateRejected,
		collectionsMatched: extra.collectionsMatched,
		rerank: extra.rerank,
		injected: items.map((item) => ({
			id: item.memoryId,
			score: Math.round(item.score * 1e3) / 1e3,
			collectionBoost: item.collectionBoost,
			reason: item.reason
		})),
		abstained: decision.abstained,
		reason: decision.reason,
		budgetUsedTokens: items.reduce((sum, item) => sum + estimateTokens(item.text), 0)
	};
}
/** Select the fallback terms explicit recall may use when the intent is generic. */
function effectiveTerms(query, scenario) {
	if (scenario !== "tool") return query;
	if (query.terms.length > 0) return query;
	if (query.fallbackTerms.length === 0) return query;
	return {
		...query,
		terms: query.fallbackTerms.map((term) => ({
			term,
			weight: .5,
			source: "intent"
		})),
		quality: "generic-only"
	};
}
function gateFor(detail, profile, scenario) {
	if (scenario === "tool") {
		if (detail.distinctTerms === 0) return {
			pass: false,
			reason: "no-term-hit"
		};
		return {
			pass: true,
			reason: detail.titleHits + detail.tagHits > 0 ? "index" : "body-weak"
		};
	}
	if (detail.intentDistinctTerms < 2) return {
		pass: false,
		reason: "min-distinct"
	};
	const index = detail.titleHits + detail.tagHits;
	const strict = profile === "strict";
	if (strict) {
		if (index < 1) return {
			pass: false,
			reason: "index-gate"
		};
	} else if (index < 1 && !detail.bodyDeep) return {
		pass: false,
		reason: "index-gate"
	};
	const floor = strict ? .22 : .08;
	if (detail.normalized < floor) return {
		pass: false,
		reason: "score-gate"
	};
	return {
		pass: true,
		reason: detail.titleHits + detail.tagHits > 0 ? "index" : "body-deep"
	};
}
/** L3: cross-turn id dedupe + near-duplicate + per-collection cap. */
function dedupePlanItems(items, options = {}) {
	const excluded = new Set(options.excludeIds ?? []);
	for (const id of options.recentIds ?? []) excluded.add(id);
	const collectionCap = Math.max(1, options.collectionCap ?? 3);
	const kept = [];
	const perCollection = /* @__PURE__ */ new Map();
	for (const item of items) {
		if (excluded.has(item.memoryId)) continue;
		if (kept.some((existing) => isNearDuplicate(existing.text, item.text))) continue;
		if (item.collectionId) {
			const used = perCollection.get(item.collectionId) ?? 0;
			if (used >= collectionCap) continue;
			perCollection.set(item.collectionId, used + 1);
		}
		kept.push(item);
	}
	return kept;
}
function allocateSharedBudget(total, groups) {
	const totalInt = Math.max(0, Math.floor(total));
	const allocations = /* @__PURE__ */ new Map();
	const remainingGroups = groups.map((group) => ({
		...group,
		demand: Math.max(0, Math.floor(group.demand)),
		relevance: Math.max(0, Math.min(1, group.relevance ?? .5))
	}));
	let remaining = totalInt;
	for (let pass = 0; pass < 4 && remaining > 0; pass += 1) {
		const active = remainingGroups.filter((group) => group.demand > 0);
		if (active.length === 0) break;
		const weights = active.map((group) => Math.max(.15, group.demand) * (.35 + group.relevance));
		const sum = weights.reduce((left, right) => left + right, 0);
		let granted = 0;
		active.forEach((group, index) => {
			const share = Math.floor(remaining * weights[index] / Math.max(1, sum));
			const current = allocations.get(group.key) ?? 0;
			const add = Math.max(0, Math.min(group.demand - current, share));
			if (add > 0) {
				allocations.set(group.key, current + add);
				group.demand -= add;
				granted += add;
			}
		});
		remaining -= granted;
		if (granted === 0) break;
	}
	for (const group of groups) if (!allocations.has(group.key)) allocations.set(group.key, 0);
	return allocations;
}
/** Fit already-ranked items into a TOKEN budget; drops tail items, never clips silently. */
function fitPlanItemsToBudget(items, budgetTokens) {
	if (!budgetTokens || budgetTokens <= 0) return items;
	const kept = [];
	let used = 0;
	for (const item of items) {
		const cost = tokensFor(item);
		if (kept.length > 0 && used + cost > budgetTokens) break;
		kept.push(item);
		used += cost;
	}
	return kept;
}
/**
* Shared orchestration for auto injection and explicit tool recall.
* Differences are inputs/outputs only: profile, scenario, limits, rerank.
*/
async function planRecall(store, workspaceKey, queryText, options = {}) {
	const profile = options.profile ?? "balanced";
	const scenario = options.scenario ?? "prestep";
	const now = options.now ?? Date.now();
	const query = effectiveTerms(normalizeRetrievalQuery(queryText, {
		...options.evidence ? { evidence: options.evidence } : {},
		...options.evidenceWeight !== void 0 ? { evidenceWeight: options.evidenceWeight } : {},
		scenario
	}), scenario);
	const collections = listCollections(store, workspaceKey);
	const memories = [];
	for (const entry of store.memories.entries()) {
		if (entry[1].workspaceKey !== workspaceKey || entry[1].status !== "active") continue;
		memories.push(entry);
	}
	const baseOptions = {
		limit: Math.max(1, Math.min(50, options.limit ?? 8)),
		minScore: options.minScore ?? 1,
		halfLifeDays: options.halfLifeDays ?? 14,
		now
	};
	const policy = {
		...DEFAULT_RERANK_POLICY,
		...options.rerankPolicy ?? {}
	};
	const reject = {
		distinct: 0,
		index: 0,
		score: 0,
		total: 0
	};
	if (profile === "legacy") {
		let items;
		let legacyCollections = [];
		if (scenario === "tool" && collections.length > 0) {
			const legacy = recallEntriesWithCollections(collections, memories, queryText, baseOptions);
			items = legacy.items.map((item) => planItemOf(item, {
				directScore: item.directScore,
				collectionId: item.collectionId,
				collectionTitle: item.collectionTitle,
				collectionTags: item.collectionTags,
				reason: "legacy-collection"
			}));
			legacyCollections = legacy.collections;
		} else items = recallMemories(memories, queryText, baseOptions).map((item) => planItemOf(item, { reason: "legacy" }));
		items = dedupePlanItems(items, {
			...options.excludeIds ? { excludeIds: options.excludeIds } : {},
			...options.recentIds ? { recentIds: options.recentIds } : {}
		});
		const rerank = await rerankPlan(items, query, policy, {
			...options.rerankRunner ? { runner: options.rerankRunner } : {},
			...options.rerankCache ? { cache: options.rerankCache } : {}
		});
		items = rerank.items;
		items = fitPlanItemsToBudget(items, options.budgetTokens ?? 0);
		const decision = {
			abstained: items.length === 0,
			reason: items.length === 0 ? "legacy-empty" : "legacy",
			profile
		};
		return {
			items,
			collections: legacyCollections.map((match) => ({
				...match,
				sharedTerms: [],
				dimensions: 0
			})),
			query,
			decision,
			diagnostics: diagnosticsOf(query, items, decision, {
				candidateCount: memories.length,
				gateRejected: reject,
				collectionsMatched: legacyCollections.length,
				rerank: {
					status: rerank.status,
					changed: rerank.changed
				}
			}),
			rerank: {
				status: rerank.status,
				changed: rerank.changed,
				...rerank.shadowOrder ? { shadowOrder: rerank.shadowOrder } : {}
			}
		};
	}
	if (scenario === "prestep" && query.quality !== "ok") {
		const decision = {
			abstained: true,
			reason: "query-" + query.quality,
			profile
		};
		return {
			items: [],
			collections: [],
			query,
			decision,
			diagnostics: diagnosticsOf(query, [], decision, {
				candidateCount: memories.length,
				gateRejected: reject,
				collectionsMatched: 0,
				rerank: {
					status: "not-run",
					changed: 0
				}
			}),
			rerank: {
				status: "not-run",
				changed: 0
			}
		};
	}
	if (query.terms.length === 0) {
		const decision = {
			abstained: true,
			reason: "query-empty",
			profile
		};
		return {
			items: [],
			collections: [],
			query,
			decision,
			diagnostics: diagnosticsOf(query, [], decision, {
				candidateCount: memories.length,
				gateRejected: reject,
				collectionsMatched: 0,
				rerank: {
					status: "not-run",
					changed: 0
				}
			}),
			rerank: {
				status: "not-run",
				changed: 0
			}
		};
	}
	const stats = buildCorpusStats(memories);
	const ranked = rankCollectionsForQuery(collections, query, profile, 3);
	const boostByCollection = new Map(ranked.map((match) => [match.collectionId, match]));
	let items = [];
	let gatedOut = 0;
	for (const [memoryId, memory] of memories) {
		const detail = scoreEntryBm25(memory, query, stats);
		const gate = gateFor(detail, profile, scenario);
		if (!gate.pass) {
			gatedOut += 1;
			if (gate.reason === "min-distinct") reject.distinct += 1;
			else if (gate.reason === "index-gate") reject.index += 1;
			else reject.score += 1;
			continue;
		}
		const collection = memory.collectionId ? boostByCollection.get(memory.collectionId) : void 0;
		const collectionBoost = collection ? Math.min(collection.score, 12) * .5 : 0;
		items.push({
			memoryId,
			title: memory.title ?? "",
			text: memory.text,
			score: (detail.direct + collectionBoost) * decay(memory.createdAt, now, baseOptions.halfLifeDays),
			createdAt: memory.createdAt,
			keywords: memory.keywords ?? [],
			directScore: detail.direct,
			collectionBoost,
			collectionId: collection?.collectionId ?? "",
			collectionTitle: collection?.title ?? "",
			collectionTags: collection ? [...collection.keywords] : [],
			reason: gate.reason + ":" + detail.reasons.join("+"),
			fingerprint: hashText(normalizeSpace(memory.text).toLowerCase(), 8)
		});
	}
	reject.total = gatedOut;
	items.sort((left, right) => right.score - left.score || right.directScore - left.directScore || right.createdAt - left.createdAt);
	if (items.length === 0) {
		const decision = {
			abstained: true,
			reason: "no-candidate-after-gates",
			profile
		};
		return {
			items: [],
			collections: ranked,
			query,
			decision,
			diagnostics: diagnosticsOf(query, [], decision, {
				candidateCount: memories.length,
				gateRejected: reject,
				collectionsMatched: ranked.length,
				rerank: {
					status: "not-run",
					changed: 0
				}
			}),
			rerank: {
				status: "not-run",
				changed: 0
			}
		};
	}
	items = dedupePlanItems(items, {
		...options.excludeIds ? { excludeIds: options.excludeIds } : {},
		...options.recentIds ? { recentIds: options.recentIds } : {},
		collectionCap: 3
	});
	items = items.slice(0, baseOptions.limit);
	const rerank = await rerankPlan(items, query, policy, {
		...options.rerankRunner ? { runner: options.rerankRunner } : {},
		...options.rerankCache ? { cache: options.rerankCache } : {}
	});
	items = rerank.items;
	items = fitPlanItemsToBudget(items, options.budgetTokens ?? 0);
	const decision = {
		abstained: items.length === 0,
		reason: items.length === 0 ? "dedupe-or-rerank-veto" : scenario === "tool" ? "explicit-broad" : "selected",
		profile
	};
	return {
		items,
		collections: ranked,
		query,
		decision,
		diagnostics: diagnosticsOf(query, items, decision, {
			candidateCount: memories.length,
			gateRejected: reject,
			collectionsMatched: ranked.length,
			rerank: {
				status: rerank.status,
				changed: rerank.changed
			}
		}),
		rerank: {
			status: rerank.status,
			changed: rerank.changed,
			...rerank.shadowOrder ? { shadowOrder: rerank.shadowOrder } : {}
		}
	};
}
/** Shadow comparison for legacy rollback: compute balanced but inject legacy. */
async function shadowCompare(store, workspaceKey, queryText, options = {}) {
	return {
		legacy: await planRecall(store, workspaceKey, queryText, {
			...options,
			profile: "legacy"
		}),
		balanced: await planRecall(store, workspaceKey, queryText, {
			...options,
			profile: "balanced"
		})
	};
}
/** Compact one-line diagnostic for logs (no body). */
function renderDiagnosticLine(diagnostics) {
	return JSON.stringify({
		q: diagnostics.queryHash,
		qt: diagnostics.queryTokens,
		it: diagnostics.intentTokens,
		cand: diagnostics.candidateCount,
		reject: diagnostics.gateRejected,
		coll: diagnostics.collectionsMatched,
		rerank: diagnostics.rerank,
		abstain: diagnostics.abstained,
		reason: diagnostics.reason,
		ids: diagnostics.injected.map((item) => item.id),
		tok: diagnostics.budgetUsedTokens
	});
}
// src/topicset-plan.ts
/**
* 统一话题集决策层（R30 / D1–D7 的 P1 模块）。
*
* 已接线：route/prestep 通过 `topicset-turn.ts` 共享同一轮 plan；dispatch 经
* `topicset-match.ts` 复用同一分档定义；memory_recall 经
* `rankTopicSetsForRecall` 复用同一候选生成与排序；/memory doctor 走只读 doctor。
*
* 治理决策文档：docs/topicset-injection-governance-decision.md
*   D1=B 系统治理：四入口（prestep / inject / explicit / dispatch）共用同一套
*        「候选生成 → L0 噪声过滤 → 相关性门控 → 分档 → 诊断 → 预算」决策，
*        但**保留各入口策略差异**：提示卡不切换、派发才建集、medium 才确认。
*   D2=A 任何自动路径都不改写 `routing.activeTopicSetId`；自动匹配只产出
*        「归属记录」（decision.ownership），激活只来自显式 @ / 管理台 / switch。
*   D3=A 连续 N 轮（默认 3）低相关后**挂起**激活卡注入与 sticky 派发继承，
*        历史归属全部保留；显式 @ 重新激活并把 drift 归零。
*   D4=A 注入侧低相关一律 abstain；派发侧保留 high / medium / none 三档。
*   D5=A 显式 @ 先规范化（NFKC + 空白折叠 + 拉丁大小写）再**精确匹配**；
*        多命中列候选、**绝不 activate**；无法唯一匹配不切换。
*   D6=A 候选 ≤3、激活卡成员 ≤6 行、接入共享 token 预算；预算不足**整卡不注入**
*        （绝不注入半张卡）。
*   D7 不属于本模块（只读 doctor 在后续阶段）。
*
* 设计约束：
* - **纯模块**：不依赖 DSH 宿主、不读 store、不写库、不发网络请求；输入是
*   显式的候选池 + 查询文本 + 激活态，输出是 decision / items / diagnostics /
*   budget。这样 prestep、route 提示、dispatch 与显式 @ 都能在任意上下文里
*   调用同一函数，smoke 也能直接驱动。
* - **不改变存储 schema**：drift 仍复用 `routing.driftCount`，归属仍写派发
*   记录/成员，本模块只给出「该不该、算多少」的判定。
* - **诊断只落 id / hash / 计数 / 原因码**：不含查询正文、不含话题集标题/梗概，
*   shadow 对比与日志可以放心落盘。
* - **阈值集中**：所有可校准的数值都在 {@link TOPIC_PLAN_LIMITS} 里，调用方
*   不得自带魔法数；shadow 期只改这一处。
* - **失败安全**：gate / 预算 / 诊断任一环节不成立时，退回「不注入 / 不切换」，
*   绝不退回「无条件注入」。
*
* @module supermemory/topicset-plan
*/
/**
* 话题决策的全部可校准数值。**任何调用方都不得自带阈值**：候选条数、成员
* 行数、分数 floor、BM25 参数、预算下限都从这里读，shadow 期改这一处即可。
*/
const TOPIC_PLAN_LIMITS = Object.freeze({
	/** 候选卡最多展示的话题集条数（D6）。 */
	maxCandidates: 3,
	/** 激活卡最多展示的分支行数（D6）。 */
	maxMemberLines: 6,
	/** 激活卡梗概最多保留的码点数。 */
	maxSummaryChars: 120,
	/** 候选卡每个话题集梗概最多保留的码点数。 */
	candidateSummaryChars: 80,
	/** 激活卡标题最多保留的码点数（与 TOPIC_SET_TITLE_MAX_CHARS=60 对齐）。 */
	maxTitleChars: 60,
	/** 一张卡的最小可读 token 预算；低于它整卡不注入（D6）。 */
	minCardTokens: 40,
	/** 一张卡的最大 token 上限（硬护栏，超出继续降级）。 */
	maxCardTokens: 480,
	/** 连续低相关轮数达到该值时挂起激活卡注入与 sticky 继承（D3）。 */
	defaultDriftTurns: 3,
	/** 当前激活集与查询的归一化相关度低于该值即视为「低相关」。 */
	activeRelevanceFloor: .02,
	/** 常规自动候选需要的不同有效意图信号数（D4 / 回归断言）。 */
	minIntentTerms: 2,
	/** 候选至少要有的索引信号数（title/tags，summary 单独命中不算）。 */
	minIndexHits: 1,
	/** 判为 high 需要的**不同**索引信号数（单标题命中不得越级）。 */
	minHighIndexHits: 2,
	/** 各入口的基础分数 floor（归一化 0~1）。 */
	scoreFloor: Object.freeze({
		prestep: .1,
		inject: .1,
		explicit: 0,
		dispatch: .06
	}),
	/** 判为 high 的归一化分数 floor。 */
	highFloor: .18,
	/** 字段权重：标题 ×4 / 标签 ×3 / 梗概 ×1（与记忆检索同一套权重）。 */
	fieldWeights: Object.freeze({
		title: 4,
		tags: 3,
		summary: 1
	}),
	/** BM25 参数（与 retrieval-plan 保持一致）。 */
	bm25: Object.freeze({
		k1: 1.2,
		b: .75
	})
});
TOPIC_PLAN_LIMITS.maxCandidates;
TOPIC_PLAN_LIMITS.maxMemberLines;
/**
* legacy 回退路径沿用的旧阈值。它们**刻意**与旧实现一致（topicset-match.ts
* 的 6 / 2 与 recall.ts 的 3 / 2 / 1），因为 D1 要求「切回 legacy 后行为与
* 改造前一致」。新逻辑一律走上面那套 BM25 阈值。
*/
const LEGACY_TOPIC_SCORE = Object.freeze({
	title: 3,
	tags: 2,
	summary: 1
});
/**
* 默认策略模式：**安全灰度**（D1=B）。
*
* - `candidate-gated` 是上线默认：统一门控 + 统一分档 + 精确 @ + 只记归属；
* - `unified` 与其共用同一决策层，额外开启完整统一排序；灰度期以 shadow 方式
*   并行计算并只记录差异，确认稳定后再切换配置；
* - `legacy` 仅用于回滚，切回只改配置，不回滚数据。
*
* D2「dispatch 永不激活」在三种模式下都是硬约束，不随配置回退。
*/
const DEFAULT_TOPIC_POLICY_MODE = "candidate-gated";
/** 空的门控拒绝计数（不产生任何拒绝时的常量，避免各处重复字面量）。 */
const NO_REJECT = {
	index: 0,
	floor: 0,
	distinct: 0,
	total: 0
};
const BASE_GATE = {
	minIntentTerms: TOPIC_PLAN_LIMITS.minIntentTerms,
	minIndexHits: TOPIC_PLAN_LIMITS.minIndexHits,
	minHighIndexHits: TOPIC_PLAN_LIMITS.minHighIndexHits,
	scoreFloor: TOPIC_PLAN_LIMITS.scoreFloor.inject,
	highFloor: TOPIC_PLAN_LIMITS.highFloor
};
/**
* 四入口默认策略。差异是**刻意的**，不是重复实现：
* - prestep / inject：只提示、永不激活；要求查询质量 ok（D4 abstain）；
* - explicit：允许激活（唯一精确命中），不注入候选卡，单信号查询也接受；
* - dispatch：只记归属（D2）、不激活、不注入卡；medium 请用户裁决。
*/
const DEFAULT_TOPIC_ENTRY_POLICIES = Object.freeze({
	prestep: {
		entry: "prestep",
		mode: DEFAULT_TOPIC_POLICY_MODE,
		gate: {
			...BASE_GATE,
			scoreFloor: TOPIC_PLAN_LIMITS.scoreFloor.prestep
		},
		mayActivate: false,
		hint: true,
		maxCandidates: TOPIC_PLAN_LIMITS.maxCandidates,
		ownership: "none",
		explicitExact: true,
		requireQueryQuality: true
	},
	inject: {
		entry: "inject",
		mode: DEFAULT_TOPIC_POLICY_MODE,
		gate: {
			...BASE_GATE,
			scoreFloor: TOPIC_PLAN_LIMITS.scoreFloor.inject
		},
		mayActivate: false,
		hint: true,
		maxCandidates: TOPIC_PLAN_LIMITS.maxCandidates,
		ownership: "none",
		explicitExact: true,
		requireQueryQuality: true
	},
	explicit: {
		entry: "explicit",
		mode: DEFAULT_TOPIC_POLICY_MODE,
		gate: {
			...BASE_GATE,
			scoreFloor: TOPIC_PLAN_LIMITS.scoreFloor.explicit
		},
		mayActivate: true,
		hint: false,
		maxCandidates: TOPIC_PLAN_LIMITS.maxCandidates,
		ownership: "none",
		explicitExact: true,
		requireQueryQuality: false
	},
	dispatch: {
		entry: "dispatch",
		mode: DEFAULT_TOPIC_POLICY_MODE,
		gate: {
			...BASE_GATE,
			minIntentTerms: 1,
			scoreFloor: TOPIC_PLAN_LIMITS.scoreFloor.dispatch
		},
		mayActivate: false,
		hint: false,
		maxCandidates: TOPIC_PLAN_LIMITS.maxCandidates,
		ownership: "record",
		explicitExact: true,
		requireQueryQuality: false
	}
});
/** 解析一个入口的最终策略（mode 覆盖 > policy.mode > 默认）。 */
function resolveTopicEntryPolicy(entry, overrides = {}) {
	const base = DEFAULT_TOPIC_ENTRY_POLICIES[entry];
	const patch = overrides.policy ?? {};
	const gatePatch = patch.gate ?? {};
	const next = {
		...base,
		...patch,
		entry,
		gate: {
			...base.gate,
			...gatePatch
		},
		mode: overrides.mode ?? patch.mode ?? base.mode,
		mayActivate: entry === "explicit" ? patch.mayActivate ?? base.mayActivate : false
	};
	if (next.maxCandidates > TOPIC_PLAN_LIMITS.maxCandidates) next.maxCandidates = TOPIC_PLAN_LIMITS.maxCandidates;
	if (next.maxCandidates < 1) next.maxCandidates = 1;
	return next;
}
/**
* 话题标题/名字的规范键（D5）：NFKC（全角→半角）、空白折叠、去前导 @、
* 拉丁大小写折叠。显式 @ 的精确匹配与标题清洗共用这一套，避免两套规则。
*/
function normalizeTopicKey(text) {
	let value = String(text ?? "");
	try {
		value = value.normalize("NFKC");
	} catch {}
	return collapseWhitespace(value).replace(/^[@＠]+\s*/, "").toLowerCase();
}
/** 短提及的终止字符：名字在第一个空白/句读/冒号处结束。 */
const MENTION_TOKEN_STOP = /[\s@＠,，。;；:：、!！?？()（）[\]【】<>《》"'“”‘’]/;
/**
* 标题键在名字之后允许出现的边界字符。
*
* 冒号是**必需项**：真实标题大量以「R30：…」「任务：…」「背景：…」开头，
* 旧实现只认空白（`titleKey.startsWith(name + ' ')`），于是这些集合既不能
* 用完整标题 @、也不能用 R30/任务 这类首词 @ 命中（D5 运行态回归根因）。
* 这里用「名字后紧跟边界」而不是「放开冒号继续吞字符」：名字本身仍然在
* 第一个冒号处截断，普通消息 `@user: hello` 不会被吞成一整段正文。
*/
const MENTION_TITLE_BOUNDARY = /[\s:·•\-—_/,，.。;；、!！?？()（）[\]【】<>《》"'“”‘’]/;
/** `@` 之后完整名字捕获的最大码点数（真实标题上限 60，这里只防病态输入）。 */
const MENTION_TAIL_MAX = 200;
/**
* 取一段名字的首个「词」：到第一个空白/冒号/句读为止。不要求输入带 `@`，
* 因此 `/memory switch R30` 与 `@R30` 共用同一套短名规则。
*/
function firstTopicMentionToken(text) {
	const value = String(text ?? "").trim().replace(/^[@＠]+\s*/, "");
	if (!value) return void 0;
	const out = [];
	for (const ch of value) {
		if (MENTION_TOKEN_STOP.test(ch)) break;
		out.push(ch);
	}
	return out.join("").trim() || void 0;
}
/**
* 取 `@` 之后到行尾的完整名字（保留内部冒号/括号/空格），供「完整标题精确
* 匹配」使用。冒号在这里**不是**终止符——标题「R30：记忆版本控制…」必须能
* 被完整复制进来命中；但这段文本只用于**逐字相等**，永不参与前缀/子串匹配，
* 所以不会因为「吞长文」而误激活。
*/
function extractTopicMentionTail(text) {
	const match = String(text ?? "").match(/(?:^|[^\w@＠])[@＠]([^\n\r]+)/);
	if (!match) return void 0;
	return [...collapseWhitespace(match[1]).trim()].slice(0, MENTION_TAIL_MAX).join("").trim() || void 0;
}
/**
* 从用户文本里解析第一个 `@短名字`。要求 @ 前有边界（邮箱里的 @ 不算），
* 且名字不含空白/@/句读/冒号（冒号是终止符，见 {@link MENTION_TOKEN_STOP}）。
* 返回**原始**名字（归一化由调用方决定）。
*/
function extractTopicMention(text) {
	const source = String(text ?? "");
	const match = source.match(/(?:^|[^\w@＠])[@＠]/);
	if (!match || match.index === void 0) return void 0;
	return firstTopicMentionToken(source.slice(match.index + match[0].length));
}
/**
* 标题键是否被「名字键」命中（D5 的单处规则）：完全相等，或名字之后紧跟
* 边界字符。绝不做双向子串包含。
*/
function topicTitleMatchesName(titleKey, nameKey) {
	if (!titleKey || !nameKey) return false;
	if (titleKey === nameKey) return true;
	if (!titleKey.startsWith(nameKey)) return false;
	const rest = titleKey.slice(nameKey.length);
	return rest.length > 0 && MENTION_TITLE_BOUNDARY.test(rest[0]);
}
/**
* 显式名字解析（D5，**唯一实现**）：route/prestep 的 `@`、`/memory switch`
* 与 `memory_topicsets` 的 activate 共用这一套语义。
*
* 两级、顺序固定：
* 1. **完整标题精确匹配**：整段名字规范化后与标题逐字相等。唯一 → 命中；
*    多命中 → 歧义。带冒号的完整标题（`R30：…`/`任务：…`/`背景：…`）
*    因此一定能用完整标题 @ 激活。
* 2. **受边界约束的短提及**：名字的首个词（到空白/冒号/句读为止）与标题
*    完全相等，或是标题前缀且前缀后紧跟边界字符（空白/冒号/标点）。唯一 →
*    命中；多命中 → 歧义。`@R30`、`@任务` 这类首词因此可以激活**唯一**集合，
*    而「R30：甲」「R30：乙」并存时只列候选、绝不切换。
*
* 任一级都不做双向子串、不做模糊匹配；短提及少于 2 个码点不参与前缀扩展。
*/
function resolveTopicName(pool, rawName) {
	const fullKey = normalizeTopicKey(rawName);
	if (!fullKey) return {
		kind: "none",
		matchedBy: "none",
		records: []
	};
	const exact = pool.filter((record) => normalizeTopicKey(record.title) === fullKey);
	if (exact.length > 0) return {
		kind: exact.length === 1 ? "one" : "many",
		matchedBy: "full-exact",
		records: [...exact]
	};
	const shortKey = normalizeTopicKey(firstTopicMentionToken(rawName) ?? "");
	if ([...shortKey].length < 2) return {
		kind: "none",
		matchedBy: "none",
		records: []
	};
	const short = pool.filter((record) => topicTitleMatchesName(normalizeTopicKey(record.title), shortKey));
	if (short.length > 0) return {
		kind: short.length === 1 ? "one" : "many",
		matchedBy: "short",
		records: [...short]
	};
	return {
		kind: "none",
		matchedBy: "none",
		records: []
	};
}
/**
* 自动注入面的统一质量门（D4）：只有「具体查询」（记忆检索判定为 ok 且至少
* 一个意图词）才允许出现话题候选——候选卡、记忆卡的「相关话题集」提示行、
* 分支清单共用这一处判定。
*
* 显式 `memory_recall` 的具体查询可以更宽（单信号/低分仍返回候选），但
* empty/short/generic-only 查询一律没有候选——「宽查」不是对低质量查询破例。
*/
function topicCandidatesAllowed(query) {
	return query.quality === "ok" && query.intentTerms.length > 0;
}
/**
* 自动注入面的话题候选（记忆卡提示行 / 分支清单数据源）：与候选卡**同一**
* 质量门。plan 未提示候选、abstain、或查询质量不足时一律为空。
*/
function autoTopicCandidateItems(plan) {
	if (plan.decision.kind !== "hint-candidates") return [];
	if (plan.decision.abstained) return [];
	if (!topicCandidatesAllowed(plan.query)) return [];
	return [...plan.items];
}
/**
* L0：复用记忆检索的查询归一化（信封 / 流程令牌 / 通用词 / 双字碎片同一条
* 规则），只保留话题决策需要的字段。`generic-only` / `empty` 一律 abstain。
*/
function normalizeTopicQuery(text) {
	const normalized = normalizeRetrievalQuery(text, { scenario: "prestep" });
	return {
		normalized: normalized.normalized,
		tokens: normalized.tokens,
		terms: normalized.terms.map((term) => ({
			term: term.term,
			weight: term.weight
		})),
		intentTerms: normalized.intentTerms,
		quality: normalized.quality,
		removed: {
			envelope: normalized.removed.envelope,
			flow: normalized.removed.flow,
			generic: normalized.removed.generic
		}
	};
}
/**
* 话题侧重算查询质量：一个**词**（片段）就是单信号查询，无论它被切成多少
* bigram。记忆检索的 `quality`（按 token 数）在话题侧过于宽松——「会话命名」
* 会被算成 3 个信号，直接推开自动候选门，这就是短查询越级的一半根因。
*/
function reviseTopicQueryQuality(query) {
	if (query.quality === "empty") return query;
	if (query.intentTerms.length === 0) return {
		...query,
		quality: "generic-only"
	};
	if (querySegments(query.terms.map((term) => term.term)).length < 2) return {
		...query,
		quality: "short"
	};
	return query;
}
/**
* 候选池过滤（D1 已有防线：跨工作区零泄漏、归档不参与匹配）。
*
* 调用方本应只传同工作区 active 集；这里再过滤一次是**纵深防御**：即使上游
* 传错池，决策层也不会把别的项目或已归档的集推荐出去。
*/
function filterTopicPool(pool, workspaceKey) {
	const excluded = {
		crossWorkspace: 0,
		archived: 0,
		emptyTitle: 0
	};
	const kept = [];
	const scope = String(workspaceKey ?? "").trim();
	for (const record of pool) {
		const recordScope = String(record.workspaceKey ?? "").trim();
		if (scope && recordScope && !sameWorkspaceKey(recordScope, scope)) {
			excluded.crossWorkspace += 1;
			continue;
		}
		if (String(record.status ?? "active") !== "active") {
			excluded.archived += 1;
			continue;
		}
		if (!String(record.title ?? "").trim()) {
			excluded.emptyTitle += 1;
			continue;
		}
		kept.push(record);
	}
	return {
		pool: kept,
		excluded
	};
}
/** 参与索引匹配的标签：噪声标签（R30 / dsp-xxx / 版本号）不构成索引信号。 */
function indexTagsOf(record) {
	return (record.keywords ?? []).map((tag) => String(tag ?? "").trim()).filter(Boolean).filter((tag) => isQualityAutoTag(tag));
}
function bagOf(text) {
	const bag = /* @__PURE__ */ new Map();
	for (const token of tokenize(text)) bag.set(token, (bag.get(token) ?? 0) + 1);
	return bag;
}
function bagSize(bag) {
	let total = 0;
	for (const count of bag.values()) total += count;
	return total;
}
/** 语料统计只覆盖**本次候选池**（同工作区、active），保证 IDF 是局部可比的。 */
function buildTopicCorpus$1(pool) {
	const df = /* @__PURE__ */ new Map();
	let total = 0;
	for (const record of pool) {
		const tokens = [
			...tokenize(record.title ?? ""),
			...tokenize(indexTagsOf(record).join(" ")),
			...tokenize(record.summary ?? "")
		];
		total += tokens.length;
		for (const term of new Set(tokens)) df.set(term, (df.get(term) ?? 0) + 1);
	}
	return {
		n: pool.length,
		avgdl: pool.length > 0 ? total / pool.length : 0,
		df
	};
}
function topicIdf(term, corpus) {
	const df = corpus.df.get(term) ?? 0;
	if (corpus.n <= 0 || df <= 0) return 0;
	return Math.log(1 + (corpus.n - df + .5) / (df + .5));
}
/**
* 两个 token 是否属于同一个词：互为子串，或（CJK bigram 相邻）前者末字 ===
* 后者首字。相邻判定是必需的——「会话」「话命」「命名」互不为子串，但它们是
* 「会话命名」连在一起的三个 bigram，必须算**一个**信号。
*/
function tokensOverlap(left, right) {
	if (!left || !right) return false;
	if (left.includes(right) || right.includes(left)) return true;
	const cjk = /^[\u4e00-\u9fff]+$/;
	if (!cjk.test(left) || !cjk.test(right)) return false;
	return [...left].pop() === [...right][0] || [...right].pop() === [...left][0];
}
/**
* 查询侧片段：把互为子串的 token 合并成一段（并保留顺序）。
*
* 「会话命名」tokenize 成 会话/话命/命名 三个 bigram，但它们只是**同一个词**的
* 切片；如果不合并，「一个词」就会凑成 3 个「不同意图信号」，短查询因此越级。
* 合并规则刻意保守：只合并「其中一个是另一个的子串」的 token，所以「记忆版本
* 控制」与「routing」仍是两段（它们互不为子串）。
*/
function querySegments(terms) {
	const values = [];
	for (const term of terms) {
		const value = String(term ?? "").trim();
		if (value && !values.includes(value)) values.push(value);
	}
	const groups = values.map((value) => [value]);
	let merged = true;
	while (merged) {
		merged = false;
		for (let left = 0; left < groups.length && !merged; left += 1) for (let right = left + 1; right < groups.length && !merged; right += 1) {
			const a = groups[left];
			const b = groups[right];
			if (a.some((x) => b.some((y) => tokensOverlap(x, y)))) {
				groups[left] = [...a, ...b];
				groups.splice(right, 1);
				merged = true;
			}
		}
	}
	groups.sort((a, b) => values.indexOf(a[0]) - values.indexOf(b[0]));
	return groups;
}
/**
* 统一打分：字段加权 BM25（title ×4 / tags ×3 / summary ×1）+ 文档长度归一化。
*
* 四个必须点（对应回归断言）：
* 1. 一个 term 只按它命中的**最高权重字段**计一次分，避免同一份文字在标题和
*    梗概里被重复计分（标题复述梗概时由 metadata-quality 的
*    {@link titleSignalWeight} 把标题权重归零）。
* 2. **summary 命中不产生索引信号**：indexHits 只数 title/tags，因此「只在
*    梗概里出现过」的候选过不了门（D4）。
* 3. 归一化分母是**查询里每个 token 的字段上界之和**，所以 normalized ∈ [0,1]，
*    floor 是可解释的比值而不是随语料漂移的绝对值。
* 4. 信号按**片段**计数（{@link querySegments}）：一个中文词不会因为 bigram
*    切片而被算成多个信号。
*/
function scoreTopicSetBm25(record, query, corpus) {
	const titleBag = bagOf(record.title ?? "");
	const tagBag = bagOf(indexTagsOf(record).join(" "));
	const summaryBag = bagOf(record.summary ?? "");
	const docLength = bagSize(titleBag) + bagSize(tagBag) + bagSize(summaryBag);
	const avgdl = corpus.avgdl > 0 ? corpus.avgdl : Math.max(1, docLength);
	const { k1, b } = TOPIC_PLAN_LIMITS.bm25;
	const weights = TOPIC_PLAN_LIMITS.fieldWeights;
	const titleRedundant = titleSignalWeight(record.title, record.summary) === 0;
	const segmentOf = /* @__PURE__ */ new Map();
	querySegments(query.terms.map((term) => term.term)).forEach((group, index) => {
		for (const member of group) if (!segmentOf.has(member)) segmentOf.set(member, index);
	});
	const hitSegments = /* @__PURE__ */ new Set();
	let raw = 0;
	let maxRaw = 0;
	let distinctTerms = 0;
	let titleHits = 0;
	let tagHits = 0;
	let summaryHits = 0;
	for (const term of query.terms) {
		const idf = topicIdf(term.term, corpus);
		maxRaw += term.weight * weights.title * idf;
		const titleTf = titleRedundant ? 0 : titleBag.get(term.term) ?? 0;
		const tagTf = tagBag.get(term.term) ?? 0;
		const summaryTf = summaryBag.get(term.term) ?? 0;
		if (titleTf === 0 && tagTf === 0 && summaryTf === 0) continue;
		distinctTerms += 1;
		const segment = segmentOf.get(term.term);
		if (segment !== void 0) hitSegments.add(segment);
		if (titleTf > 0) titleHits += 1;
		if (tagTf > 0) tagHits += 1;
		if (summaryTf > 0) summaryHits += 1;
		let tf = 0;
		let fieldWeight = 0;
		if (titleTf > 0) {
			tf = titleTf;
			fieldWeight = weights.title;
		} else if (tagTf > 0) {
			tf = tagTf;
			fieldWeight = weights.tags;
		} else {
			tf = summaryTf;
			fieldWeight = weights.summary;
		}
		if (tf <= 0 || fieldWeight <= 0) continue;
		const saturation = tf * (k1 + 1) / (tf + k1 * (1 - b + b * (docLength / Math.max(1, avgdl))));
		raw += term.weight * fieldWeight * idf * saturation;
	}
	const normalized = maxRaw > 0 ? Math.min(1, raw / maxRaw) : 0;
	const indexSegments = /* @__PURE__ */ new Set();
	const titleSegments = /* @__PURE__ */ new Set();
	const tagSegments = /* @__PURE__ */ new Set();
	for (const term of query.terms) {
		const segment = segmentOf.get(term.term);
		if (segment === void 0) continue;
		if (!titleRedundant && (titleBag.get(term.term) ?? 0) > 0) titleSegments.add(segment);
		if ((tagBag.get(term.term) ?? 0) > 0) tagSegments.add(segment);
		if (titleSegments.has(segment) || tagSegments.has(segment)) indexSegments.add(segment);
	}
	const reasons = [];
	if (titleSegments.size > 0) reasons.push("title");
	if (tagSegments.size > 0) reasons.push("tags");
	if (summaryHits > 0) reasons.push("summary");
	if (titleRedundant) reasons.push("title=summary");
	return {
		raw,
		normalized,
		maxRaw,
		distinctTerms,
		titleHits: titleSegments.size,
		tagHits: tagSegments.size,
		summaryHits,
		indexHits: indexSegments.size,
		segments: hitSegments.size,
		reasons
	};
}
/** 旧 `matchTopicSets` 的加权（queryWeights 1/√count；title×3 / tags×2 / summary×1）。 */
function legacyTopicScore(record, query) {
	const titleBag = bagOf(record.title ?? "");
	const tagBag = bagOf((record.keywords ?? []).map(String).join(" "));
	const summaryBag = bagOf(record.summary ?? "");
	let score = 0;
	for (const [term, weight] of query.terms) {
		score += weight * LEGACY_TOPIC_SCORE.title * Math.min(titleBag.get(term) ?? 0, 2);
		score += weight * LEGACY_TOPIC_SCORE.tags * Math.min(tagBag.get(term) ?? 0, 2);
		score += weight * LEGACY_TOPIC_SCORE.summary * Math.min(summaryBag.get(term) ?? 0, 2);
	}
	return score;
}
/** 旧 route 提示用的分数：命中词数 / √(索引词数)。 */
function legacyHintScore(record, tokens) {
	if (tokens.size === 0) return 0;
	const bag = new Set(tokenize(`${record.title ?? ""} ${record.summary ?? ""} ${(record.keywords ?? []).join(" ")}`));
	let hits = 0;
	for (const token of tokens) if (bag.has(token)) hits += 1;
	return hits / Math.sqrt(bag.size || 1);
}
/** 旧 @ 匹配：双向子串，首个命中。 */
function matchLegacyMention(pool, mention) {
	const name = String(mention ?? "").trim();
	if (!name) return void 0;
	for (const record of pool) {
		const title = String(record.title ?? "").trim();
		if (title.length < 2) continue;
		if (title === name || title.includes(name) || name.includes(title)) return record;
	}
}
/**
* 统一分档（D4 回归断言的核心）：
* - high 需要**至少两个不同索引信号**（title/tags）且过 highFloor —— 单标题
*   命中无论叠加多少 bonus 都不会越级；
* - 其余通过基础门控的都算 medium（值得提示 / 值得让用户裁决）；
* - low 只属于 legacy 回退路径。
*/
function tierOfTopicScore(detail, gate = BASE_GATE) {
	if (detail.segments >= 2 && detail.indexHits >= gate.minHighIndexHits && detail.normalized >= gate.highFloor) return "high";
	return "medium";
}
function memberLabel(member) {
	return String(member.title ?? "").trim() || String(member.sessionId ?? "").trim() || "（未命名分支）";
}
/** 激活卡：标题 + 梗概 + 默认模型 + **最多 N 行**分支。 */
function renderActiveTopicLines(active, options = {}) {
	const limit = Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxMemberLines, Math.floor(options.maxMemberLines ?? TOPIC_PLAN_LIMITS.maxMemberLines)));
	const title = clipCodepoints(String(active.title ?? ""), options.maxTitleChars ?? TOPIC_PLAN_LIMITS.maxTitleChars);
	const lines = [`${injectionTitle("topic")}${title ? " " + title : ""}`];
	const summary = clipCodepoints(collapseWhitespace(String(active.summary ?? "")), options.maxSummaryChars ?? TOPIC_PLAN_LIMITS.maxSummaryChars);
	lines.push(summary ? `梗概：${summary}` : "梗概：（暂无，随对话滚动更新）");
	if (active.defaultModel) lines.push(`默认模型：${active.defaultModel.provider}/${active.defaultModel.model}`);
	const members = [...active.members ?? []].slice(0, limit);
	if (members.length > 0) {
		lines.push("分支：");
		for (const member of members) {
			const model = member.model ? ` · ${member.model}` : "";
			lines.push(`- ${memberLabel(member)}（${member.status ?? "live"}${model}）`);
		}
	}
	return lines;
}
/** 候选卡：标题 + 最多 N 条候选 + 一句「未切换」。 */
function renderTopicCandidateLines(items, options = {}) {
	const limit = Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxCandidates, Math.floor(options.maxCandidates ?? TOPIC_PLAN_LIMITS.maxCandidates)));
	const lines = [injectionTitle("topicCandidate"), "检测到可能与当前对话相关的历史话题（未切换，当前对话继续）："];
	for (const item of items.slice(0, limit)) {
		const summary = clipCodepoints(collapseWhitespace(item.summary ?? ""), options.maxSummaryChars ?? TOPIC_PLAN_LIMITS.candidateSummaryChars);
		lines.push(`- 『${clipCodepoints(item.title, TOPIC_PLAN_LIMITS.maxTitleChars)}』${summary ? `：${summary}` : ""}`);
	}
	lines.push("需要切换时：在消息里 @话题集名，或执行 /memory switch <话题集名>。");
	return lines;
}
/** ask-user 卡：列候选、明确「未切换」，供中枢转述给用户。 */
function renderTopicAskUserLines(items, options = {}) {
	const limit = Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxCandidates, Math.floor(options.maxCandidates ?? TOPIC_PLAN_LIMITS.maxCandidates)));
	const lines = [injectionTitle("topicCandidate"), "匹配到多个或中等相似的话题，**尚未切换**；请确认后再决定："];
	items.slice(0, limit).forEach((item, index) => {
		lines.push(`${index + 1}. 『${clipCodepoints(item.title, TOPIC_PLAN_LIMITS.maxTitleChars)}』（${item.topicSetId}，${item.tier}）`);
	});
	lines.push("确认之前不会改变当前激活话题集；也可以补充说明或强制新建。");
	return lines;
}
/** 卡片种类由决策种类唯一决定（绝不把候选卡当成激活卡）。 */
function cardKindOfDecision(kind) {
	if (kind === "inject-active" || kind === "activate-explicit") return "active";
	if (kind === "hint-candidates") return "candidates";
	if (kind === "ask-user") return "ask-user";
	return "none";
}
function emptyTopicCard(reason, budget) {
	return {
		kind: "none",
		lines: [],
		text: "",
		tokens: 0,
		candidates: 0,
		members: 0,
		injected: false,
		budget,
		reason
	};
}
/**
* 纯卡片的**选择 / 裁剪 / 预算**helper（D6）：
* - 候选 ≤3、成员 ≤6 行（硬上限，不接受调用方更大值）；
* - 共享预算：`grantedTokens` 是调用方从 {@link allocateTopicCardBudget} 拿到
*   的额度；未给时用 `totalTokens` / 不限；
* - 不足时先按 3→2→1 降级（同一张卡少几行），仍放不下或低于最小可读预算则
*   **整卡不注入**（返回空文本），绝不注入半张卡；
* - 任何异常路径都返回空卡，不会退回「无条件注入」。
*/
function buildTopicCard(input) {
	const kind = cardKindOfDecision(input.decision.kind);
	const totalTokens = Math.max(0, Math.floor(input.totalTokens ?? 0));
	const granted = Math.max(0, Math.floor(input.grantedTokens ?? 0));
	const minTokens = Math.max(1, Math.floor(input.minTokens ?? TOPIC_PLAN_LIMITS.minCardTokens));
	const maxTokens = Math.max(minTokens, Math.min(TOPIC_PLAN_LIMITS.maxCardTokens, Math.floor(input.maxTokens ?? TOPIC_PLAN_LIMITS.maxCardTokens)));
	const budgetBase = {
		totalTokens,
		grantedTokens: granted,
		tokens: 0,
		sufficient: false,
		degraded: 0
	};
	if (kind === "none") return emptyTopicCard("decision-none", budgetBase);
	const items = [...input.items ?? []];
	const candidateCap = Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxCandidates, Math.floor(input.maxCandidates ?? TOPIC_PLAN_LIMITS.maxCandidates)));
	const memberCap = Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxMemberLines, Math.floor(input.maxMemberLines ?? TOPIC_PLAN_LIMITS.maxMemberLines)));
	if (kind === "active" && !input.active) return emptyTopicCard("active-view-missing", budgetBase);
	if ((kind === "candidates" || kind === "ask-user") && items.length === 0) return emptyTopicCard("no-candidates", budgetBase);
	const candidateSteps = input.degrade === false ? [candidateCap] : [.../* @__PURE__ */ new Set([
		candidateCap,
		Math.min(2, candidateCap),
		1
	])];
	const memberSteps = input.degrade === false ? [memberCap] : [.../* @__PURE__ */ new Set([
		memberCap,
		Math.min(4, memberCap),
		Math.min(2, memberCap)
	])];
	const render = (candidateCount, memberCount) => {
		if (kind === "active") return renderActiveTopicLines(input.active, { maxMemberLines: memberCount });
		if (kind === "candidates") return renderTopicCandidateLines(items, { maxCandidates: candidateCount });
		return renderTopicAskUserLines(items, { maxCandidates: candidateCount });
	};
	const attempts = [];
	let step = 0;
	for (const candidateCount of candidateSteps) for (const memberCount of memberSteps) {
		attempts.push({
			lines: render(candidateCount, memberCount),
			candidates: candidateCount,
			members: memberCount,
			step
		});
		step += 1;
	}
	const pool = granted > 0 ? attempts : attempts.slice(0, 1);
	for (const attempt of pool) {
		const text = attempt.lines.join("\n");
		const tokens = estimateTokens(text);
		if (tokens > maxTokens) continue;
		if (granted > 0 && (tokens > granted || tokens < minTokens)) continue;
		const budget = {
			...budgetBase,
			tokens,
			sufficient: true,
			degraded: attempt.step
		};
		return {
			kind,
			lines: attempt.lines,
			text,
			tokens,
			candidates: kind === "active" ? 0 : Math.min(attempt.candidates, items.length),
			members: kind === "active" ? Math.min(attempt.members, (input.active?.members ?? []).length) : 0,
			injected: true,
			budget,
			reason: attempt.step === 0 ? "fit" : "fit-degraded"
		};
	}
	if (granted > 0 && granted < minTokens) return emptyTopicCard("budget-below-min", budgetBase);
	return emptyTopicCard("budget-insufficient", budgetBase);
}
/** 这张卡在共享预算里的需求声明（供 allocateSharedBudget 直接使用）。 */
function topicCardDemand(demandTokens, relevance) {
	return {
		key: "topic",
		demand: Math.max(0, Math.floor(demandTokens)),
		relevance: Math.max(0, Math.min(1, relevance))
	};
}
/**
* 把话题卡接入**共享 token 预算**（与记忆 / 分支 / 能力卡同一池）。调用方把
* 所有卡片的 {@link BudgetDemand} 一起交给它，取回 `'topic'` 的额度。
*/
function allocateTopicCardBudget(totalTokens, groups) {
	return allocateSharedBudget(totalTokens, groups);
}
function clampInt(value, min, max) {
	return Math.max(min, Math.min(max, Number.isFinite(value) ? Math.floor(value) : min));
}
function activeStatusOf(activeId, rawPool, workspaceKey) {
	const record = rawPool.find((entry) => entry.id === activeId);
	if (!record) return {
		record: void 0,
		status: "missing"
	};
	if (String(record.status ?? "active") !== "active") return {
		record,
		status: "archived"
	};
	const scope = String(workspaceKey ?? "").trim();
	const recordScope = String(record.workspaceKey ?? "").trim();
	if (scope && recordScope && !sameWorkspaceKey(recordScope, scope)) return {
		record,
		status: "foreign"
	};
	return {
		record,
		status: "active"
	};
}
function activeViewOf(record) {
	if (!record) return void 0;
	return {
		topicSetId: record.id,
		title: String(record.title ?? ""),
		summary: String(record.summary ?? ""),
		...record.defaultModel ? { defaultModel: record.defaultModel } : {},
		members: [...record.members ?? []]
	};
}
function decisionOf(entry, kind, reason, options = {}) {
	const decision = {
		kind,
		entry,
		activation: kind === "activate-explicit" ? "allowed" : "forbidden",
		abstained: options.abstained ?? (kind === "none" || kind === "ask-user"),
		reason
	};
	if (options.topicSetId) decision.topicSetId = options.topicSetId;
	if (options.tier) decision.tier = options.tier;
	if (options.ownership === "record" && kind === "reuse" && options.topicSetId) decision.ownership = {
		intent: "record-reuse",
		topicSetId: options.topicSetId
	};
	else if (options.ownership === "record" && kind === "create-new") decision.ownership = { intent: "record-new" };
	return decision;
}
/**
* 统一候选扫描：打分 → 基础门控 → 分档 → 排序 → 截断。
* 门控顺序固定（index 先于 floor），诊断里的原因码因此稳定可解释。
*/
function scanTopicCandidates(pool, query, options) {
	const corpus = options.corpus ?? buildTopicCorpus$1(pool);
	const gate = options.gate;
	const gateRejected = {
		index: 0,
		floor: 0,
		distinct: 0,
		total: 0
	};
	const items = [];
	for (const record of pool) {
		const detail = scoreTopicSetBm25(record, query, corpus);
		if (detail.segments === 0) continue;
		if (detail.segments < gate.minIntentTerms) {
			gateRejected.distinct += 1;
			gateRejected.total += 1;
			continue;
		}
		if (detail.indexHits < gate.minIndexHits) {
			gateRejected.index += 1;
			gateRejected.total += 1;
			continue;
		}
		if (detail.normalized < gate.scoreFloor) {
			gateRejected.floor += 1;
			gateRejected.total += 1;
			continue;
		}
		const tier = tierOfTopicScore(detail, gate);
		items.push({
			topicSetId: record.id,
			title: String(record.title ?? ""),
			summary: String(record.summary ?? ""),
			score: Math.round(detail.raw * 1e3) / 1e3,
			normalized: Math.round(detail.normalized * 1e3) / 1e3,
			tier,
			distinctTerms: detail.distinctTerms,
			indexHits: detail.indexHits,
			titleHits: detail.titleHits,
			tagHits: detail.tagHits,
			summaryHits: detail.summaryHits,
			reasons: [`${tier}:index`, ...detail.reasons]
		});
	}
	const lastActive = /* @__PURE__ */ new Map();
	for (const record of pool) lastActive.set(record.id, Number(record.lastActiveAt) || 0);
	items.sort((left, right) => right.normalized - left.normalized || right.score - left.score || (lastActive.get(right.topicSetId) ?? 0) - (lastActive.get(left.topicSetId) ?? 0));
	const limit = Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxCandidates, Math.floor(options.maxCandidates)));
	return {
		items: items.slice(0, limit),
		gateRejected
	};
}
/** legacy 候选扫描（旧 matchTopicSets：score > 0 即候选，无门控）。 */
function scanLegacyCandidates(pool, rawQuery, maxCandidates) {
	const terms = queryWeights(rawQuery);
	const scored = [];
	for (const record of pool) {
		const score = legacyTopicScore(record, { terms });
		if (score <= 0) continue;
		const tier = score >= 6 ? "high" : score >= 2 ? "medium" : "low";
		scored.push({
			topicSetId: record.id,
			title: String(record.title ?? ""),
			summary: String(record.summary ?? ""),
			score: Math.round(score * 1e3) / 1e3,
			normalized: 0,
			tier,
			distinctTerms: terms.size,
			indexHits: 0,
			titleHits: 0,
			tagHits: 0,
			summaryHits: 0,
			reasons: ["legacy:score"]
		});
	}
	scored.sort((left, right) => right.score - left.score);
	return scored.slice(0, Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxCandidates, maxCandidates)));
}
/** legacy 注入提示扫描（旧 route 提示：命中词数 / √索引词数）。 */
function scanLegacyHints(pool, rawQuery, maxCandidates) {
	const tokens = new Set(tokenize(rawQuery));
	const scored = [];
	for (const record of pool) {
		const score = legacyHintScore(record, tokens);
		if (score <= 0) continue;
		const tier = score >= 6 ? "high" : score >= 2 ? "medium" : "low";
		scored.push({
			topicSetId: record.id,
			title: String(record.title ?? ""),
			summary: String(record.summary ?? ""),
			score: Math.round(score * 1e3) / 1e3,
			normalized: 0,
			tier,
			distinctTerms: tokens.size,
			indexHits: 0,
			titleHits: 0,
			tagHits: 0,
			summaryHits: 0,
			reasons: ["legacy:hint"]
		});
	}
	scored.sort((left, right) => right.score - left.score);
	return scored.slice(0, Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxCandidates, maxCandidates)));
}
/**
* 统一话题决策（四入口共用）。
*
* 返回值固定为 `{ decision, items, diagnostics, budget }`（外加 query / drift /
* card 三个只读辅助字段）。**纯函数**：同样的输入永远得到同样的输出，不读
* store、不写库、不调模型。
*/
function planTopicSets(input) {
	const now = Number.isFinite(input.now) ? Number(input.now) : Date.now();
	const policy = resolveTopicEntryPolicy(input.entry, {
		...input.mode ? { mode: input.mode } : {},
		...input.policy ? { policy: input.policy } : {}
	});
	const mode = policy.mode;
	const driftTurns = clampInt(input.driftTurns ?? TOPIC_PLAN_LIMITS.defaultDriftTurns, 1, 10);
	const rawPool = Array.from(input.pool ?? []);
	const { pool, excluded } = filterTopicPool(rawPool, input.workspaceKey);
	const query = reviseTopicQueryQuality(normalizeTopicQuery(input.query));
	const mentionInput = String(input.mention ?? "").trim();
	const mentionFull = mentionInput || extractTopicMentionTail(input.query);
	const mentionShort = mentionInput || extractTopicMention(input.query);
	const corpus = buildTopicCorpus$1(pool);
	const maxCandidates = Math.max(1, Math.min(TOPIC_PLAN_LIMITS.maxCandidates, Math.floor(input.maxCandidates ?? policy.maxCandidates)));
	const maxCardTokens = Math.max(TOPIC_PLAN_LIMITS.minCardTokens, Math.min(TOPIC_PLAN_LIMITS.maxCardTokens, Math.floor(input.maxCardTokens ?? TOPIC_PLAN_LIMITS.maxCardTokens)));
	const activeId = String(input.active?.topicSetId ?? "").trim();
	const activeInfo = activeId ? activeStatusOf(activeId, rawPool, input.workspaceKey) : {
		record: void 0,
		status: "none"
	};
	const previousDrift = clampInt(input.active?.driftCount ?? 0, 0, driftTurns);
	const activeRecord = activeInfo.record;
	const activeInPool = activeRecord ? pool.includes(activeRecord) : false;
	const activeDetail = activeRecord && activeInPool ? scoreTopicSetBm25(activeRecord, query, corpus) : void 0;
	const activeRelevant = Boolean(activeInfo.status === "active" && activeDetail && query.quality === "ok" && activeDetail.segments >= policy.gate.minIntentTerms && activeDetail.indexHits >= policy.gate.minIndexHits && activeDetail.normalized >= TOPIC_PLAN_LIMITS.activeRelevanceFloor);
	const suspendedBefore = previousDrift >= driftTurns;
	const driftBase = activeId ? {
		previous: previousDrift,
		current: activeInfo.status === "active" && activeInPool && !suspendedBefore ? activeRelevant ? 0 : Math.min(driftTurns, previousDrift + 1) : previousDrift,
		driftTurns,
		suspended: false,
		relevant: activeRelevant && !suspendedBefore,
		activeStatus: activeInfo.status
	} : {
		previous: 0,
		current: 0,
		driftTurns,
		suspended: false,
		relevant: false,
		activeStatus: "none"
	};
	driftBase.suspended = driftBase.current >= driftTurns && !isUntransferableActiveStatus(activeInfo.status);
	const drift = driftBase;
	const workspaceHash = hashText(String(input.workspaceKey ?? ""), 8);
	const queryHash = hashText(query.normalized, 8);
	const buildResult = (decision, items, gateRejected, overrides = {}) => {
		const resolvedDrift = overrides.drift ?? drift;
		const activeForCard = decision.kind === "inject-active" || decision.kind === "activate-explicit" ? overrides.active ?? activeViewOf(rawPool.find((record) => record.id === decision.topicSetId) ?? rawPool.find((record) => record.id === activeId)) : void 0;
		const cardItems = overrides.cardItem ? [overrides.cardItem] : cardKindOfDecision(decision.kind) === "active" ? [] : items;
		const demandTokens = buildTopicCard({
			decision,
			items: cardItems,
			...activeForCard ? { active: activeForCard } : {},
			maxCandidates,
			maxMemberLines: TOPIC_PLAN_LIMITS.maxMemberLines,
			maxTokens: maxCardTokens
		}).tokens;
		const totalTokens = Math.max(0, Math.floor(input.budget?.totalTokens ?? 0));
		const explicitGrant = input.budget?.grantedTokens;
		const relevance = input.budget?.relevance !== void 0 ? Math.max(0, Math.min(1, input.budget.relevance)) : items[0]?.normalized ?? (decision.kind === "inject-active" ? .5 : 0);
		let grantedTokens = 0;
		let budgetMode = "none";
		let budgetBounded = false;
		const cardKind = cardKindOfDecision(decision.kind);
		if (decision.entry === "dispatch") budgetMode = "none";
		else if (explicitGrant !== void 0) {
			budgetMode = "explicit";
			budgetBounded = true;
			grantedTokens = Math.max(0, Math.floor(explicitGrant));
		} else if (totalTokens > 0) {
			budgetMode = "shared";
			budgetBounded = true;
			grantedTokens = allocateTopicCardBudget(totalTokens, [topicCardDemand(demandTokens, relevance)]).get("topic") ?? 0;
		} else budgetMode = "unbounded";
		const cardClaimable = cardKind !== "none" && (!budgetBounded || grantedTokens >= TOPIC_PLAN_LIMITS.minCardTokens);
		const card = budgetMode === "none" || cardKind === "none" ? emptyTopicCard(cardKind === "none" ? "no-card-for-decision" : "no-card-for-entry", {
			totalTokens,
			grantedTokens,
			tokens: 0,
			sufficient: budgetMode === "none" ? true : cardClaimable,
			degraded: 0
		}) : buildTopicCard({
			decision,
			items: cardItems,
			...activeForCard ? { active: activeForCard } : {},
			maxCandidates,
			maxMemberLines: TOPIC_PLAN_LIMITS.maxMemberLines,
			maxTokens: maxCardTokens,
			...budgetBounded ? { grantedTokens } : {},
			totalTokens
		});
		const budget = {
			key: "topic",
			mode: budgetMode,
			totalTokens,
			demandTokens,
			grantedTokens,
			usedTokens: card.tokens,
			sufficient: budgetMode === "none" || budgetMode === "unbounded" ? true : cardKind === "none" ? true : card.injected
		};
		return {
			decision,
			items,
			diagnostics: {
				entry: decision.entry,
				mode,
				workspaceHash,
				queryHash,
				queryTokens: query.tokens.length,
				intentTokens: query.intentTerms.length,
				quality: query.quality,
				removed: {
					envelope: query.removed.envelope,
					flow: query.removed.flow.length,
					generic: query.removed.generic.length
				},
				poolSize: pool.length,
				excluded,
				candidateCount: pool.length,
				gateRejected,
				selected: items.map((item) => ({
					id: item.topicSetId,
					titleHash: hashText(normalizeTopicKey(item.title), 8),
					score: Math.round(item.score * 1e3) / 1e3,
					normalized: Math.round(item.normalized * 1e3) / 1e3,
					tier: item.tier,
					reason: item.reasons.join("+")
				})),
				decision: decision.kind,
				reason: decision.reason,
				...decision.tier ? { tier: decision.tier } : {},
				abstained: decision.abstained,
				activation: decision.activation,
				drift: resolvedDrift,
				budget,
				...overrides.legacy ? { legacy: overrides.legacy } : {}
			},
			budget,
			query,
			drift: resolvedDrift,
			card,
			...activeForCard ? { active: activeForCard } : {}
		};
	};
	if (mode === "legacy") {
		queryWeights(query.normalized);
		if (input.entry !== "dispatch" && mentionShort) {
			const hit = matchLegacyMention(pool, mentionShort);
			if (hit) {
				const nextDrift = {
					...drift,
					previous: previousDrift,
					current: 0,
					suspended: false,
					relevant: true
				};
				return buildResult(decisionOf("explicit", "activate-explicit", "legacy-explicit-substring", { topicSetId: hit.id }), [], NO_REJECT, {
					drift: nextDrift,
					active: activeViewOf(hit),
					legacy: {
						score: 1,
						tier: "high",
						activation: true
					}
				});
			}
		}
		if (input.entry === "explicit") return buildResult(decisionOf("explicit", "none", "legacy-explicit-no-match", { abstained: true }), [], NO_REJECT, { legacy: {
			score: 0,
			tier: "low",
			activation: false
		} });
		if (input.entry === "dispatch") {
			const scored = scanLegacyCandidates(pool, query.normalized, maxCandidates).map((item) => {
				let score = item.score;
				if (activeId && item.topicSetId === activeId) score += 2;
				const record = rawPool.find((entry) => entry.id === item.topicSetId);
				if (record && (Number(record.lastActiveAt) || 0) >= now - 6048e5) score += 1;
				return {
					item,
					score: Math.round(score * 1e3) / 1e3
				};
			});
			scored.sort((left, right) => right.score - left.score);
			const ranked = scored.map(({ item, score }) => ({
				...item,
				score
			}));
			const top = ranked[0];
			if (!top || top.score < 2) return buildResult(decisionOf("dispatch", "create-new", "legacy-none", { ownership: "record" }), ranked, NO_REJECT, { legacy: {
				score: top?.score ?? 0,
				tier: "low",
				activation: false
			} });
			if (top.score >= 6) return buildResult(decisionOf("dispatch", "reuse", "legacy-high", {
				topicSetId: top.topicSetId,
				tier: "high",
				ownership: "record",
				abstained: false
			}), ranked, NO_REJECT, {
				cardItem: top,
				legacy: {
					score: top.score,
					tier: "high",
					activation: true
				}
			});
			return buildResult(decisionOf("dispatch", "ask-user", "legacy-medium", {
				topicSetId: top.topicSetId,
				tier: "medium",
				abstained: false
			}), ranked, NO_REJECT, {
				cardItem: top,
				legacy: {
					score: top.score,
					tier: "medium",
					activation: false
				}
			});
		}
		if (activeId && activeInfo.status === "active" && activeRecord) {
			const threshold = Number.isFinite(input.legacyDriftThreshold) ? Number(input.legacyDriftThreshold) : 1;
			const overlap = legacyHintScore(activeRecord, new Set(tokenize(query.normalized)));
			if (overlap >= threshold) return buildResult(decisionOf(input.entry, "inject-active", "legacy-active", { topicSetId: activeId }), [], NO_REJECT, {
				drift: {
					...drift,
					previous: previousDrift,
					current: 0,
					relevant: true,
					suspended: false
				},
				legacy: {
					score: overlap,
					tier: "high",
					activation: false
				}
			});
		}
		if (input.entry === "prestep") {
			const items = scanLegacyCandidates(pool, query.normalized, maxCandidates);
			if (items.length > 0) return buildResult(decisionOf("prestep", "hint-candidates", "legacy-hint", {
				tier: items[0].tier,
				abstained: false
			}), items, NO_REJECT, { legacy: {
				score: items[0].score,
				tier: items[0].tier,
				activation: false
			} });
			return buildResult(decisionOf("prestep", "none", "legacy-empty", { abstained: true }), [], NO_REJECT, { legacy: {
				score: 0,
				tier: "low",
				activation: false
			} });
		}
		const hints = scanLegacyHints(pool, query.normalized, maxCandidates);
		if (hints.length > 0) return buildResult(decisionOf("inject", "hint-candidates", "legacy-route-hint", {
			tier: hints[0].tier,
			abstained: false
		}), hints, NO_REJECT, { legacy: {
			score: hints[0].score,
			tier: hints[0].tier,
			activation: false
		} });
		return buildResult(decisionOf("inject", "none", "legacy-empty", { abstained: true }), [], NO_REJECT, { legacy: {
			score: 0,
			tier: "low",
			activation: false
		} });
	}
	if (input.entry === "explicit" || Boolean(mentionFull) && input.entry !== "dispatch") {
		if (!mentionFull) return buildResult(decisionOf(input.entry, "none", "explicit-no-mention", { abstained: true }), [], NO_REJECT);
		if (!policy.explicitExact) {
			const hit = matchLegacyMention(pool, mentionShort ?? mentionFull);
			if (!hit) return buildResult(decisionOf("explicit", "none", "candidate-gated-explicit-no-match", { abstained: true }), [], NO_REJECT);
			const nextDrift = {
				...drift,
				previous: previousDrift,
				current: 0,
				suspended: false,
				relevant: true
			};
			return buildResult(decisionOf("explicit", "activate-explicit", "candidate-gated-explicit-substring", { topicSetId: hit.id }), [], NO_REJECT, {
				drift: nextDrift,
				active: activeViewOf(hit)
			});
		}
		const resolved = resolveTopicName(pool, mentionFull);
		if (resolved.kind === "one") {
			const record = resolved.records[0];
			const nextDrift = {
				...drift,
				previous: previousDrift,
				current: 0,
				suspended: false,
				relevant: true
			};
			return buildResult(decisionOf("explicit", "activate-explicit", "explicit-" + resolved.matchedBy, { topicSetId: record.id }), [], NO_REJECT, {
				drift: nextDrift,
				active: activeViewOf(record)
			});
		}
		if (resolved.kind === "many") {
			const items = resolved.records.slice(0, maxCandidates).map((record) => ({
				topicSetId: record.id,
				title: String(record.title ?? ""),
				summary: String(record.summary ?? ""),
				score: 0,
				normalized: 0,
				tier: "medium",
				distinctTerms: 0,
				indexHits: 0,
				titleHits: 0,
				tagHits: 0,
				summaryHits: 0,
				reasons: ["explicit:ambiguous"]
			}));
			return buildResult(decisionOf("explicit", "ask-user", "explicit-ambiguous", { abstained: false }), items, NO_REJECT, { cardItem: {
				topicSetId: items[0].topicSetId,
				title: items[0].title,
				summary: "",
				score: 0,
				normalized: 0,
				tier: "medium",
				distinctTerms: 0,
				indexHits: 0,
				titleHits: 0,
				tagHits: 0,
				summaryHits: 0,
				reasons: ["explicit:ambiguous"]
			} });
		}
		return buildResult(decisionOf("explicit", "none", "explicit-no-exact-match", { abstained: true }), [], NO_REJECT);
	}
	if ((policy.requireQueryQuality && query.quality !== "ok" || querySegments(query.terms.map((term) => term.term)).length < policy.gate.minIntentTerms) && input.entry !== "dispatch") return buildResult(decisionOf(input.entry, "none", policy.requireQueryQuality ? `query-${query.quality}` : "min-intent", { abstained: true }), [], NO_REJECT, { drift: {
		...drift,
		current: activeId ? Math.min(driftTurns, previousDrift + 1) : 0
	} });
	if (activeId && activeInfo.status === "active" && activeRecord) {
		if (drift.suspended) {
			if (input.entry === "dispatch") {} else {
				const scan = scanTopicCandidates(pool, query, {
					gate: policy.gate,
					maxCandidates,
					corpus
				});
				if (scan.items.length > 0 && policy.hint) return buildResult(decisionOf(input.entry, "hint-candidates", "active-suspended", {
					tier: scan.items[0].tier,
					abstained: false
				}), scan.items, scan.gateRejected, { cardItem: scan.items[0] });
				return buildResult(decisionOf(input.entry, "none", "active-suspended", { abstained: true }), [], scan.gateRejected);
			}
		} else if (activeRelevant) {
			if (input.entry === "dispatch") return buildResult(decisionOf("dispatch", "reuse", "active-relevant", {
				topicSetId: activeId,
				tier: "high",
				ownership: "record",
				abstained: false
			}), [], NO_REJECT);
			return buildResult(decisionOf(input.entry, "inject-active", "active-relevant", { topicSetId: activeId }), [], NO_REJECT);
		} else if (input.entry === "dispatch") {} else return buildResult(decisionOf(input.entry, "none", "active-low-relevance", { abstained: true }), [], NO_REJECT);
	}
	const scan = scanTopicCandidates(pool, query, {
		gate: policy.gate,
		maxCandidates,
		corpus
	});
	if (input.entry === "dispatch") {
		const top = scan.items[0];
		if (!top) return buildResult(decisionOf("dispatch", "create-new", "no-candidate", { ownership: "record" }), [], scan.gateRejected);
		if (top.tier === "high") return buildResult(decisionOf("dispatch", "reuse", "high", {
			topicSetId: top.topicSetId,
			tier: "high",
			ownership: "record",
			abstained: false
		}), scan.items, scan.gateRejected, { cardItem: top });
		return buildResult(decisionOf("dispatch", "ask-user", "medium", {
			topicSetId: top.topicSetId,
			tier: top.tier,
			abstained: false
		}), scan.items, scan.gateRejected, { cardItem: top });
	}
	if (scan.items.length > 0) return buildResult(decisionOf(input.entry, "hint-candidates", "candidates", {
		tier: scan.items[0].tier,
		abstained: false
	}), scan.items, scan.gateRejected);
	return buildResult(decisionOf(input.entry, "none", "no-candidate-after-gates", { abstained: true }), [], scan.gateRejected);
}
/**
* 归档 / 跨区 / 已删除的激活集**本来就不该被继承**（D3 第 3 节「一个需要修正
* 的例外」）：这不是「低相关挂起」，而是不可继承，所以不算 suspended。
*/
function isUntransferableActiveStatus(status) {
	return status === "archived" || status === "foreign" || status === "missing" || status === "none";
}
/** 比较两次决策（legacy vs unified），输出结构化差异（无正文）。 */
function compareTopicPlans(legacy, unified) {
	const legacyIds = legacy.items.map((item) => item.topicSetId);
	const unifiedIds = unified.items.map((item) => item.topicSetId);
	const legacySet = new Set(legacyIds);
	const unifiedSet = new Set(unifiedIds);
	return {
		entry: unified.decision.entry,
		workspaceHash: unified.diagnostics.workspaceHash,
		queryHash: unified.diagnostics.queryHash,
		legacy: {
			decision: legacy.decision.kind,
			reason: legacy.decision.reason,
			activation: legacy.decision.activation,
			abstained: legacy.decision.abstained,
			ids: legacyIds,
			tiers: legacy.items.map((item) => item.tier)
		},
		unified: {
			decision: unified.decision.kind,
			reason: unified.decision.reason,
			activation: unified.decision.activation,
			abstained: unified.decision.abstained,
			ids: unifiedIds,
			tiers: unified.items.map((item) => item.tier)
		},
		diff: {
			decisionChanged: legacy.decision.kind !== unified.decision.kind,
			abstainChanged: legacy.decision.abstained !== unified.decision.abstained,
			activationChanged: legacy.decision.activation !== unified.decision.activation,
			orderChanged: legacyIds.length === unifiedIds.length && legacyIds.some((id, index) => id !== unifiedIds[index]),
			tierChanged: legacy.items.some((item, index) => unified.items[index]?.tier !== item.tier),
			addedIds: unifiedIds.filter((id) => !legacySet.has(id)),
			removedIds: legacyIds.filter((id) => !unifiedSet.has(id))
		},
		counts: {
			legacyItems: legacy.items.length,
			unifiedItems: unified.items.length
		}
	};
}
/** 一行可落盘的 shadow 诊断（只有 hash / id / 计数 / 原因码）。 */
function renderTopicShadowLine(delta) {
	return JSON.stringify({
		e: delta.entry,
		w: delta.workspaceHash,
		q: delta.queryHash,
		l: {
			d: delta.legacy.decision,
			a: delta.legacy.abstained,
			n: delta.counts.legacyItems,
			ids: delta.legacy.ids
		},
		u: {
			d: delta.unified.decision,
			a: delta.unified.abstained,
			n: delta.counts.unifiedItems,
			ids: delta.unified.ids
		},
		diff: delta.diff
	});
}
/** 一行可落盘的决策诊断（**无正文**；可直接进日志）。 */
function renderTopicDiagnosticLine(diagnostics) {
	return JSON.stringify({
		e: diagnostics.entry,
		m: diagnostics.mode,
		w: diagnostics.workspaceHash,
		q: diagnostics.queryHash,
		qt: diagnostics.queryTokens,
		it: diagnostics.intentTokens,
		quality: diagnostics.quality,
		pool: diagnostics.poolSize,
		ex: diagnostics.excluded,
		reject: diagnostics.gateRejected,
		d: diagnostics.decision,
		r: diagnostics.reason,
		tier: diagnostics.tier,
		abstain: diagnostics.abstained,
		act: diagnostics.activation,
		drift: diagnostics.drift,
		budget: diagnostics.budget,
		ids: diagnostics.selected.map((item) => item.id),
		th: diagnostics.selected.map((item) => item.titleHash)
	});
}
/**
* 预算分配完成后，用**同一决策**重建卡片（D6 共享预算）。
*
* planTopicSets 在不知道记忆/分支/能力卡需求时可以给出「满卡」，但真正注入前
* 必须由调用方把本卡的共享额度传进来：额度不足时整卡不注入，绝不注入半张。
*/
function rerenderTopicCard(plan, grantedTokens, totalTokens, maxCardTokens) {
	if (plan.card.kind === "none" || plan.decision.kind === "none" || plan.decision.entry === "dispatch") return plan.card;
	const maxTokens = Math.max(TOPIC_PLAN_LIMITS.minCardTokens, Math.min(TOPIC_PLAN_LIMITS.maxCardTokens, Math.floor(maxCardTokens ?? TOPIC_PLAN_LIMITS.maxCardTokens)));
	return buildTopicCard({
		decision: plan.decision,
		items: plan.items,
		...plan.active ? { active: plan.active } : {},
		maxCandidates: TOPIC_PLAN_LIMITS.maxCandidates,
		maxMemberLines: TOPIC_PLAN_LIMITS.maxMemberLines,
		maxTokens,
		grantedTokens: Math.max(0, Math.floor(grantedTokens)),
		totalTokens: Math.max(0, Math.floor(totalTokens))
	});
}
/**
* 显式查询的话题候选排序（D4）：与自动注入共用同一 BM25、同一排序、同一
* 索引信号定义，只是**允许单信号与低分**（用户主动问，不是自动塞上下文）。
* 通用词/空查询仍然没有候选；摘要单独命中仍然不算索引信号。
*/
function rankTopicSetsForRecall(pool, rawQuery, options = {}) {
	const { pool: kept, excluded } = filterTopicPool(Array.from(pool), options.workspaceKey);
	const query = reviseTopicQueryQuality(normalizeTopicQuery(rawQuery));
	if (!topicCandidatesAllowed(query) || query.terms.length === 0) return {
		items: [],
		query,
		excluded,
		gateRejected: { ...NO_REJECT }
	};
	const corpus = buildTopicCorpus$1(kept);
	const scan = scanTopicCandidates(kept, query, {
		gate: {
			minIntentTerms: 1,
			minIndexHits: TOPIC_PLAN_LIMITS.minIndexHits,
			minHighIndexHits: TOPIC_PLAN_LIMITS.minHighIndexHits,
			scoreFloor: 0,
			highFloor: TOPIC_PLAN_LIMITS.highFloor
		},
		maxCandidates: options.maxCandidates ?? TOPIC_PLAN_LIMITS.maxCandidates,
		corpus
	});
	return {
		items: scan.items,
		query,
		excluded,
		gateRejected: scan.gateRejected
	};
}
/** Last attempt per set id (throttle, including failures). */
const lastAttemptAt = /* @__PURE__ */ new Map();
/** In-flight regenerations, so two activations do not call twice. */
const inflight = /* @__PURE__ */ new Map();
/** FNV-1a 32-bit, hex — a cheap stable digest for the content snapshot. */
function fnv1a(text) {
	let hash = 2166136261;
	for (let i = 0; i < text.length; i += 1) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0).toString(16);
}
/**
* Content snapshot of one set: everything a regeneration would read. The
* persisted row's own title/tags/body participate, so a manual edit also marks
* the set stale (the next activation refines it once).
*/
function topicSetFingerprint(store, topicSetId, overrides = {}) {
	const record = store.topicsets.get(topicSetId);
	if (!record) return "";
	const topicSet = {
		...record,
		...overrides
	};
	const parts = [
		topicSet.title,
		topicSet.summary,
		topicSet.keywords.join(",")
	];
	for (const member of topicSet.members) parts.push(`m:${member.sessionId}:${member.kind}:${member.title}:${member.summary}:${member.status}:${member.lastActiveAt}`);
	for (const [id, episode] of store.episodes.entries()) {
		if (episode.topicSetId !== topicSetId) continue;
		parts.push(`e:${id}:${episode.timeEnd}:${episode.summary}:${episode.decisions.join("|")}`);
	}
	for (const [id, requirement] of store.requirements.entries()) {
		if (requirement.topicSetId !== topicSetId) continue;
		parts.push(`r:${id}:${requirement.status}:${requirement.text}`);
	}
	for (const [id, dispatch] of store.dispatches.entries()) {
		if (dispatch.topicSetId !== topicSetId) continue;
		parts.push(`d:${id}:${dispatch.status}:${dispatch.updatedAt ?? dispatch.createdAt}:${dispatch.task}`);
	}
	const joined = parts.join("\n");
	return `${fnv1a(joined)}-${joined.length}`;
}
/**
* Bounded textual corpus of one set's current content. Recent episodes and
* open requirements come first (they are the durable conclusions), then member
* titles and recent dispatch tasks.
*/
function buildTopicCorpus(store, topicSetId, maxChars = 4e3) {
	const topicSet = store.topicsets.get(topicSetId);
	if (!topicSet) return "";
	const lines = [
		`话题集：${topicSet.title}`,
		...topicSet.keywords.length ? [`现有标签：${topicSet.keywords.join("、")}`] : [],
		...topicSet.summary ? [`现有正文：${topicSet.summary}`] : []
	];
	const episodes = [...store.episodes.entries()].filter(([, episode]) => episode.topicSetId === topicSetId).sort((a, b) => b[1].timeEnd - a[1].timeEnd).slice(0, 5);
	if (episodes.length > 0) {
		lines.push("最近归档结论：");
		for (const [, episode] of episodes) lines.push(`- ${episode.summary || "（无梗概）"}${episode.decisions.length ? `；决策：${episode.decisions.join("；")}` : ""}`);
	}
	const requirements = [...store.requirements.entries()].filter(([, requirement]) => requirement.topicSetId === topicSetId).sort((a, b) => b[1].createdAt - a[1].createdAt).slice(0, 5);
	if (requirements.length > 0) {
		lines.push("需求：");
		for (const [, requirement] of requirements) lines.push(`- [${requirement.status}] ${requirement.text}`);
	}
	const members = topicSet.members.slice(0, 10);
	if (members.length > 0) {
		lines.push("会话：");
		for (const member of members) lines.push(`- ${member.kind === "fork" ? "分支" : "中枢"} ${member.title || member.sessionId}${member.summary ? `：${member.summary}` : ""}`);
	}
	const dispatches = [...store.dispatches.entries()].filter(([, dispatch]) => dispatch.topicSetId === topicSetId).sort((a, b) => (b[1].updatedAt ?? b[1].createdAt) - (a[1].updatedAt ?? a[1].createdAt)).slice(0, 6);
	if (dispatches.length > 0) {
		lines.push("最近派发：");
		for (const [, dispatch] of dispatches) lines.push(`- [${dispatch.status}] ${dispatch.task.slice(0, 160)}`);
	}
	return lines.join("\n").slice(0, maxChars);
}
/**
* Resolve the route used for generation: the set's own default model, the hub
* model of the acting session, then the first enumerated route. `undefined`
* means "no model available" — callers then keep the old shape.
*/
async function resolveTopicShapeModel(ctx, store, topicSetId, sessionId) {
	if (!ctx) return void 0;
	const topicSet = store.topicsets.get(topicSetId);
	if (topicSet?.defaultModel?.provider && topicSet.defaultModel.model) return { ...topicSet.defaultModel };
	if (sessionId) try {
		const agent = ctx.agents?.get?.(sessionId);
		const hub = hubSelection(agent);
		if (hub) return hub;
	} catch {}
	try {
		const { models } = await enumerateModels(ctx);
		const first = models[0];
		if (first) return {
			provider: first.provider,
			model: first.id
		};
	} catch {}
}
/** Strip code fences/quotes and collapse the title to one line. */
function cleanTitle(value, fallback) {
	let text = String(value ?? "").trim();
	text = text.replace(/^```[a-z]*\s*|```$/gi, "").replace(/^["'「『]+|["'」』]+$/g, "").trim();
	text = text.split(/\r?\n/)[0]?.trim() || "";
	if (!text) return fallback.slice(0, 48);
	return Array.from(text).slice(0, 48).join("");
}
/** Validate one parsed answer; an unusable answer yields undefined. */
function normalizeTopicShape(raw, fallbackTitle) {
	if (!raw || typeof raw !== "object") return void 0;
	const record = raw;
	const title = cleanTitle(String(record.title ?? ""), fallbackTitle);
	const tags = normalizeTags(record.tags).slice(0, 8);
	const summary = String(record.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
	if (!title && tags.length === 0 && !summary) return void 0;
	return {
		title,
		tags,
		summary
	};
}
/** Extract the first JSON object from a model answer (fences tolerated). */
function parseTopicShapeText(text, fallbackTitle) {
	const clean = String(text ?? "").replace(/```[a-z]*/gi, "").replace(/```/g, "").trim();
	const start = clean.indexOf("{");
	const end = clean.lastIndexOf("}");
	if (start < 0 || end <= start) return void 0;
	try {
		return normalizeTopicShape(JSON.parse(clean.slice(start, end + 1)), fallbackTitle);
	} catch {
		return;
	}
}
/**
* One model call. Returns undefined when there is no model, the call fails, it
* times out (20 s), or the answer does not contain a usable JSON object — the
* caller keeps the old shape in every one of those cases.
*/
async function generateTopicShape(deps, input, route) {
	const { ctx, store } = deps;
	if (!ctx) return void 0;
	let llm;
	try {
		llm = ctx.get?.("llm");
	} catch {
		llm = void 0;
	}
	if (!llm || typeof llm.stream !== "function") return void 0;
	const selected = route ?? (input.topicSetId ? await resolveTopicShapeModel(ctx, store, input.topicSetId) : void 0);
	if (!selected) return void 0;
	const context = [
		input.topicSetId ? buildTopicCorpus(store, input.topicSetId) : "",
		input.seedText ? `补充说明：${input.seedText}` : "",
		`当前标题：${input.title}`,
		input.tags && input.tags.length ? `当前标签：${input.tags.join("、")}` : "当前标签：（无）",
		`当前正文：${input.summary || "（无）"}`
	].filter(Boolean).join("\n").slice(0, 6e3);
	const system = [
		"你在维护 SuperMemory 话题集的检索索引。只输出一个 JSON 对象，不要代码围栏、不要解释。",
		"字段：{\"title\":\"一句话可扫读的标题（≤40字）\",\"tags\":[\"3–8个短词\"],\"summary\":\"这个话题集要做什么、已经形成的结论与决策（≤300字）\"}",
		"内容必须是结论性、可复用的事实或决策；禁止过程流水账（谁先做了什么、执行了哪些命令、第几步、工具调用日志）。",
		"标题要稳定：除非旧标题明显跑题，否则沿用它的措辞。"
	].join("\n");
	const user = `请根据以下材料重新生成话题集索引：\n\n${context}\n\n只返回 JSON。`;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 2e4);
	let text = "";
	try {
		const stream = llm.stream({
			provider: selected.provider,
			model: selected.model,
			...selected.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {},
			system,
			messages: [{
				role: "user",
				content: [{
					type: "text",
					text: user
				}]
			}],
			maxTokens: 600,
			temperature: .2,
			signal: controller.signal
		});
		for await (const chunk of stream) if (chunk?.type === "text-delta" && typeof chunk.text === "string") text += chunk.text;
	} catch (error) {
		deps.logger?.warn(`supermemory: topic-shape generation failed: ${String(error).slice(0, 160)}`);
		return;
	} finally {
		clearTimeout(timer);
	}
	const shape = parseTopicShapeText(text, input.title);
	if (!shape) deps.logger?.warn("supermemory: topic-shape answer did not contain usable JSON; keeping the old shape");
	return shape;
}
/**
* Fill a freshly created set. The creator-supplied title is authoritative; only
* empty tags/body are filled, so an explicit seeding is never overwritten.
* Both layers already present = no model call at all.
*/
async function fillTopicShapeOnCreate(deps, topicSetId, seedText = "", fill = {}) {
	const { store } = deps;
	const topicSet = store.topicsets.get(topicSetId);
	if (!topicSet) return void 0;
	const needTags = fill.tags ?? topicSet.keywords.length === 0;
	const needSummary = fill.summary ?? !topicSet.summary.trim();
	if (!needTags && !needSummary) return void 0;
	const shape = await generateTopicShape(deps, {
		title: topicSet.title,
		tags: topicSet.keywords,
		summary: topicSet.summary,
		seedText,
		topicSetId
	});
	if (!shape) return void 0;
	const summary = needSummary ? shape.summary || topicSet.summary : topicSet.summary;
	const keywords = needTags ? shape.tags.length ? shape.tags : topicSet.keywords : topicSet.keywords;
	const fingerprint = topicSetFingerprint(store, topicSetId, {
		title: topicSet.title,
		summary,
		keywords
	});
	await updateTopicSetShape(store, topicSetId, {
		title: topicSet.title,
		summary,
		keywords,
		fingerprint,
		generatedAt: Date.now()
	});
	return shape;
}
/**
* Regenerate one set after an activation **only when its content changed**.
*
* Guards: archived sets are skipped; an unchanged fingerprint is skipped; a
* changed set is regenerated at most once per {@link TOPIC_SHAPE_MIN_INTERVAL_MS};
* concurrent callers share one in-flight promise. Failure keeps the old
* title/tags/body and the old fingerprint (the next activation retries, still
* under the throttle).
*/
function maybeRefreshTopicShape(deps, topicSetId, reason = "activation") {
	const { store } = deps;
	const topicSet = store.topicsets.get(topicSetId);
	if (!topicSet || topicSet.status !== "active") return Promise.resolve();
	const fingerprint = topicSetFingerprint(store, topicSetId);
	if (topicSet.shapeFingerprint && topicSet.shapeFingerprint === fingerprint) return Promise.resolve();
	const now = Date.now();
	if (now - (lastAttemptAt.get(topicSetId) ?? 0) < 18e4) return Promise.resolve();
	const running = inflight.get(topicSetId);
	if (running) return running;
	lastAttemptAt.set(topicSetId, now);
	const run = (async () => {
		try {
			const shape = await generateTopicShape(deps, {
				title: topicSet.title,
				tags: topicSet.keywords,
				summary: topicSet.summary,
				seedText: "",
				topicSetId
			});
			if (!shape) return;
			const latest = store.topicsets.get(topicSetId);
			if (!latest) return;
			const title = shape.title || latest.title;
			const summary = shape.summary || latest.summary;
			const keywords = shape.tags.length ? shape.tags : latest.keywords;
			const fingerprint = topicSetFingerprint(store, topicSetId, {
				title,
				summary,
				keywords
			});
			await updateTopicSetShape(store, topicSetId, {
				title,
				summary,
				keywords,
				fingerprint,
				generatedAt: Date.now()
			});
			deps.logger?.info?.(`supermemory: refreshed topic shape for ${latest.title} (${reason})`);
		} catch (error) {
			deps.logger?.warn(`supermemory: topic-shape refresh skipped: ${String(error).slice(0, 160)}`);
		} finally {
			inflight.delete(topicSetId);
		}
	})();
	inflight.set(topicSetId, run);
	return run;
}
/** Activation hook: fire-and-forget, never blocks or fails the routing write. */
function noteTopicSetActivated(deps, topicSetId) {
	maybeRefreshTopicShape(deps, topicSetId, "activation").catch(() => {});
}
// src/source.ts
/**
* Build one injection card's source. The label comes from the registry — never
* hand-write `kind: 'supermemory'` for a card (that would collapse every card
* back to the same 「上下文注入 supermemory」 title).
* @param kind - Registered card kind.
* @param formed - Host presentation form (and its required fields), if any.
* @returns The message source whose `kind` is the card label.
*/
function injectionSource(kind, formed = {}) {
	return {
		kind: INJECTION_TITLES[kind],
		...formed
	};
}
// src/role.ts
/** The id a role decision should use for an Agent. */
function agentSessionId(agent) {
	const shaped = agent;
	return String(shaped?.id ?? shaped?.session?.id ?? "");
}
/** Canonical workspace key of an Agent's session cwd (undefined when absent). */
function agentWorkspaceKey(agent) {
	const cwd = agent?.session?.header?.cwd;
	return typeof cwd === "string" && cwd.trim() ? workspaceKeyOf(cwd) : void 0;
}
/**
* A marker's workspace agrees with the agent's. Unknown on either side is not a
* mismatch (an old record may predate workspace fields); a known disagreement
* IS one — the hub role is deliberately workspace-scoped.
*/
function workspaceAgrees(markerKey, agentKey) {
	if (!markerKey || !agentKey) return true;
	return markerKey === agentKey;
}
/** Safe iterable view of a table (missing table in a fixture/host-free run). */
function entriesOf(table) {
	if (!table) return [];
	try {
		return [...table.entries()];
	} catch {
		return [];
	}
}
/**
* Resolve one agent's role. Never throws: a store read failure answers
* `other / resolution-error` so the caller's guard can stay total.
*/
function resolveRole(store, agent) {
	const sessionId = agentSessionId(agent);
	const header = agent?.session?.header;
	const workspaceKey = agentWorkspaceKey(agent);
	const base = (role, reason) => ({
		role,
		reason,
		sessionId,
		...workspaceKey ? { workspaceKey } : {}
	});
	if (!store) return base("other", "no-session-id");
	if (!sessionId) return base("other", "no-session-id");
	try {
		if (sessionId.startsWith("branch-") || sessionId.startsWith("fork-")) return base("branch", "plugin-branch-id");
		let sawFork = false;
		for (const [, topicSet] of entriesOf(store.topicsets)) {
			const member = (topicSet.members ?? []).find((row) => row.sessionId === sessionId);
			if (!member) continue;
			if (member.kind === "fork") {
				sawFork = true;
				break;
			}
		}
		if (sawFork) return base("branch", "fork-member");
		for (const [, dispatch] of entriesOf(store.dispatches)) if (dispatch.branchSessionId === sessionId) return base("branch", "dispatch-branch");
		if (header?.origin === "subagent") return base("other", "subagent-child");
		let sawForeignHub = false;
		const hubs = store.hubs;
		try {
			const record = hubs?.get?.(sessionId);
			if (record) {
				if (workspaceAgrees(record.workspaceKey, workspaceKey)) return base("hub", "hub-record");
				sawForeignHub = true;
			}
		} catch {}
		for (const [, topicSet] of entriesOf(store.topicsets)) {
			if (!(topicSet.members ?? []).find((row) => row.sessionId === sessionId && row.kind === "root")) continue;
			if (workspaceAgrees(String(topicSet.workspaceKey ?? ""), workspaceKey)) return base("hub", "topic-set-root");
			sawForeignHub = true;
		}
		for (const [, dispatch] of entriesOf(store.dispatches)) {
			if (dispatch.hubSessionId !== sessionId) continue;
			let markerWorkspace;
			if (dispatch.topicSetId) try {
				markerWorkspace = store.topicsets?.get?.(dispatch.topicSetId)?.workspaceKey;
			} catch {}
			if (workspaceAgrees(markerWorkspace, workspaceKey)) return base("hub", "dispatch-hub");
			sawForeignHub = true;
		}
		return base("other", sawForeignHub ? "workspace-mismatch" : "no-positive-marker");
	} catch {
		return base("other", "resolution-error");
	}
}
/**
* Write (or refresh) one positive hub record. Best-effort: a missing table or a
* closing store loses only the audit row — resolution still sees root members
* and dispatch references.
*/
async function recordHubSession(store, input) {
	const sessionId = String(input.sessionId ?? "").trim();
	if (!store || !sessionId) return;
	try {
		const table = store.hubs;
		if (!table || typeof table.put !== "function") return;
		const existing = typeof table.get === "function" ? table.get(sessionId) : void 0;
		const now = Date.now();
		const source = existing?.source ?? input.source ?? "panel";
		await table.put(sessionId, {
			workspaceKey: String(input.workspaceKey || existing?.workspaceKey || "unknown"),
			sessionId,
			title: String(input.title ?? existing?.title ?? ""),
			source,
			lastSource: input.source ?? existing?.lastSource ?? source,
			createdAt: Number(existing?.createdAt) || now,
			updatedAt: now
		});
	} catch {}
}
/**
* Seed hub records from durable positive evidence (root members + dispatch hub
* references) so the R33 table is populated for media written by earlier
* rounds. Idempotent; returns the number of rows written.
*/
async function backfillHubRecords(store, logger) {
	if (!store) return 0;
	let written = 0;
	try {
		const existing = /* @__PURE__ */ new Set();
		try {
			for (const [id] of store.hubs.entries()) existing.add(id);
		} catch {}
		for (const [, topicSet] of entriesOf(store.topicsets)) for (const member of topicSet.members ?? []) {
			if (member.kind !== "root" || existing.has(member.sessionId)) continue;
			if (resolveRole(store, { id: member.sessionId }).role === "branch") continue;
			await recordHubSession(store, {
				sessionId: member.sessionId,
				workspaceKey: String(topicSet.workspaceKey ?? "unknown"),
				title: member.title,
				source: "topicset-root"
			});
			existing.add(member.sessionId);
			written += 1;
		}
		for (const [, dispatch] of entriesOf(store.dispatches)) {
			const id = String(dispatch.hubSessionId ?? "");
			if (!id || existing.has(id)) continue;
			let workspaceKey = "unknown";
			try {
				workspaceKey = String(store.topicsets?.get?.(dispatch.topicSetId ?? "")?.workspaceKey ?? "unknown");
			} catch {}
			await recordHubSession(store, {
				sessionId: id,
				workspaceKey,
				source: "dispatch"
			});
			existing.add(id);
			written += 1;
		}
	} catch (error) {
		logger?.warn("supermemory: hub record backfill failed: " + String(error).slice(0, 160));
	}
	return written;
}
// src/topicset-turn.ts
/** 无状态的一次决策（直接 routeBatch 调用 / 测试用；不共享缓存）。 */
async function resolveTopicTurnOnce(deps, request) {
	return computeTopicTurn(deps, request);
}
const CACHE_MAX = 32;
const CACHE_TTL_MS = 12e4;
function cacheKeyOf(request) {
	const sessionId = String(request.sessionId ?? "").trim();
	const turn = Number(request.turn);
	const step = Number(request.step);
	if (!sessionId || !Number.isFinite(turn) || !Number.isFinite(step)) return void 0;
	return sessionId + ":" + turn + ":" + step;
}
function createTopicTurnResolver(deps) {
	const done = /* @__PURE__ */ new Map();
	const pending = /* @__PURE__ */ new Map();
	const purge = () => {
		const now = Date.now();
		for (const [key, entry] of done) if (now - entry.at > CACHE_TTL_MS) done.delete(key);
		while (done.size > CACHE_MAX) {
			const oldest = done.keys().next().value;
			if (oldest === void 0) break;
			done.delete(oldest);
		}
	};
	return {
		async resolve(request) {
			const key = cacheKeyOf(request);
			if (!key) return computeTopicTurn(deps, request);
			const cached = done.get(key);
			if (cached) return cached.state;
			const running = pending.get(key);
			if (running) return running;
			const task = computeTopicTurn(deps, request).then((state) => {
				purge();
				done.set(key, {
					state,
					at: Date.now()
				});
				return state;
			}).finally(() => {
				pending.delete(key);
			});
			pending.set(key, task);
			return task;
		},
		clear() {
			done.clear();
			pending.clear();
		},
		size() {
			return done.size;
		}
	};
}
async function computeTopicTurn(deps, request) {
	const sessionId = String(request.sessionId ?? "").trim();
	const routing = sessionId ? getRouting(deps.store, sessionId) : void 0;
	const active = routing?.activeTopicSetId ? {
		topicSetId: routing.activeTopicSetId,
		driftCount: routing.driftCount
	} : void 0;
	const input = {
		entry: request.entry,
		query: request.query,
		pool: request.pool,
		workspaceKey: request.workspaceKey,
		mode: request.mode ?? deps.mode,
		driftTurns: request.driftTurns ?? deps.driftTurns,
		...active ? { active } : {},
		...request.now !== void 0 ? { now: request.now } : {},
		...request.maxCardTokens !== void 0 || deps.maxCardTokens !== void 0 ? { maxCardTokens: request.maxCardTokens ?? deps.maxCardTokens } : {},
		...request.budget ? { budget: request.budget } : {}
	};
	const plan = planTopicSets(input);
	if (sessionId) try {
		if (plan.decision.kind === "activate-explicit" && plan.decision.activation === "allowed" && plan.decision.topicSetId) {
			const topicSetId = plan.decision.topicSetId;
			await setRouting(deps.store, sessionId, {
				activeTopicSetId: topicSetId,
				driftCount: 0
			});
			await touchTopicSet(deps.store, topicSetId);
			if (deps.ctx) noteTopicSetActivated({
				ctx: deps.ctx,
				store: deps.store,
				logger: {
					warn: deps.logger?.warn ?? (() => {}),
					...deps.logger?.info ? { info: deps.logger.info } : {}
				}
			}, topicSetId);
		} else if (routing?.activeTopicSetId) {
			const current = Math.max(0, Math.trunc(Number(plan.drift.current) || 0));
			const previous = Math.max(0, Math.trunc(Number(routing.driftCount) || 0));
			if (current > previous) await noteRoutingDrift(deps.store, sessionId, plan.drift.driftTurns);
			else if (current === 0 && previous > 0) await setRouting(deps.store, sessionId, { driftCount: 0 });
			if (plan.decision.kind === "inject-active") await touchTopicSet(deps.store, routing.activeTopicSetId);
		}
	} catch (error) {
		deps.logger?.warn?.("supermemory: topic routing write skipped: " + String(error).slice(0, 160));
	}
	const diagnostic = renderTopicDiagnosticLine(plan.diagnostics);
	let shadow;
	if (deps.shadow && (request.mode ?? deps.mode) === "candidate-gated") try {
		shadow = compareTopicPlans(plan, planTopicSets({
			...input,
			mode: "unified"
		}));
		deps.logger?.info?.("supermemory: topic shadow " + renderTopicShadowLine(shadow));
	} catch (error) {
		deps.logger?.warn?.("supermemory: topic shadow skipped: " + String(error).slice(0, 160));
	}
	deps.logger?.info?.("supermemory: topic diag " + diagnostic);
	return {
		plan,
		diagnostic,
		...shadow ? { shadow } : {}
	};
}
// src/route.ts
/**
* 固化能力（capability）的路由规则——模型可见文案的单一事实来源：
* memory_toolize 的工具描述与每个能力工具的描述都引用它（src/tools.ts /
* src/composite.ts）。规则要点：scope 内高频事务优先固化/更新能力，不要每次
* 现敲命令；能力连续失败或文档与现状不符时必须更新能力，而不是绕过它。
*/
const CAPABILITY_ROUTING_RULES = "固化能力（capability）路由规则：① 在能力适用范围（scope）内遇到高频事务（git 同步/提交/推送、构建、验证、测试、发布等）时，优先调用已固化能力（sm_cap_*，默认预演、写操作 confirm=true 确认真实执行），不要每次现敲命令；② 重复工作先沉淀经验：判断型、易变的流程用 memory_toolize register 产出/更新能力知识面（描述写「何时用」，正文写触发条件/步骤/关键坑/验证；模型用 sm_cap_doc 按需读取，不要用宿主 skill 工具加载能力），不要满足于一次性工作；确实需要固定入口命令时才固化能力（入口命令 + 文档 + 适用范围）；③ 能力执行连续失败、或文档与现状不符时，必须用 memory_toolize register 同名更新能力（version+1、changelog 记录原因），不要绕过它手敲命令；④ 用 memory_toolize refresh-builtin 刷新内置能力并查看差异报告与健康度（使用次数、成败分列、连续失败、文档/适用范围缺失、零使用），按信号决定更新还是停用；⑤ 职责边界（R55）：中枢只能只读检查——用 sm_cap_doc 读知识面判断是否适用，执行必须 memory_dispatch 派发到分支（sm_cap_* 在中枢被 HUB_CAPABILITY_EXEC_DENIED 拒绝）；分支才是执行者（默认预演，写操作 confirm=true）。";
/** 激活卡尾行的收口文案（中枢专用；与 R24 同源）。 */
const TOPIC_ACTIVE_CARD_NOTE = "如需把实质工作分派到分支，调用 memory_dispatch；本会话是中枢，只做判断与整合；派发回执后立即结束本轮回复，分支完成后 relay 会自动开启新一轮对话。";
function textOf(message) {
	return (message.content ?? []).map((block) => block.type === "text" ? String(block.text ?? "") : "").filter(Boolean).join("\n");
}
/** 把 plan 的激活卡补上中枢收口文案（卡片本身仍由 plan 渲染/裁剪）。 */
function withActiveNote(text) {
	if (!text) return text;
	return text.includes("派发回执后立即结束本轮回复") ? text : text + "\n如需把实质工作分派到分支，调用 memory_dispatch；本会话是中枢，只做判断与整合；派发回执后立即结束本轮回复，分支完成后 relay 会自动开启新一轮对话。";
}
/** 本轮候选池：同工作区、active（listTopicSets 已按 lastActiveAt 排序）。 */
function candidatePool(store, workspaceKey) {
	return listTopicSets(store, workspaceKey).map(([id, topicSet]) => ({
		id,
		title: topicSet.title,
		summary: topicSet.summary,
		keywords: topicSet.keywords,
		status: topicSet.status,
		workspaceKey: topicSet.workspaceKey,
		lastActiveAt: topicSet.lastActiveAt,
		...topicSet.defaultModel ? { defaultModel: topicSet.defaultModel } : {},
		members: topicSet.members
	}));
}
/**
* Run routing for one user batch. Returns the outcome (possibly empty when
* routing declines); never throws — a routing failure must not block the hub.
*
* Only hub sessions route: branches (plugin-created topicset members) and
* delegated sessions (subagents, `delegationDepth > 0`) are skipped, so a
* worker is never parked on a routing confirmation.
*/
async function routeBatch(ctx, deps, agent, sessionId, text, signal, position = {}) {
	const { store, config, logger } = deps;
	if (!config.enabled || !text.trim()) return {};
	const header = agent?.session?.header;
	const workspaceKey = workspaceKeyOf(header?.cwd);
	if ((header?.delegationDepth ?? 0) > 0) return {};
	if (isBranchSession(store, sessionId)) return {};
	const mode = config.planProfile;
	const request = {
		sessionId,
		entry: "inject",
		query: text,
		pool: candidatePool(store, workspaceKey),
		workspaceKey,
		mode,
		driftTurns: config.driftTurns,
		...position.turn !== void 0 ? { turn: position.turn } : {},
		...position.step !== void 0 ? { step: position.step } : {},
		...config.topicMaxTokens !== void 0 ? { maxCardTokens: config.topicMaxTokens } : {}
	};
	const plan = (deps.topicTurn ? await deps.topicTurn.resolve(request) : await resolveTopicTurnOnce({
		store,
		...deps.ctx ? { ctx: deps.ctx } : {},
		logger,
		mode,
		driftTurns: config.driftTurns,
		shadow: config.topicShadow,
		...config.topicMaxTokens !== void 0 ? { maxCardTokens: config.topicMaxTokens } : {}
	}, request)).plan;
	const decision = plan.decision;
	if (decision.kind === "activate-explicit" && decision.activation === "allowed") return {
		...decision.topicSetId ? { topicSetId: decision.topicSetId } : {},
		...plan.card.injected ? {
			card: withActiveNote(plan.card.text),
			cardKind: "topic"
		} : {}
	};
	if (decision.kind === "inject-active") return {
		...decision.topicSetId ? { topicSetId: decision.topicSetId } : {},
		...plan.card.injected ? {
			card: withActiveNote(plan.card.text),
			cardKind: "topic"
		} : {}
	};
	if ((decision.kind === "hint-candidates" || decision.kind === "ask-user") && config.hint && plan.card.injected) return {
		card: plan.card.text,
		cardKind: "topicCandidate"
	};
	return {};
}
/**
* True when the session is one of this plugin's branch sessions.
*
* R35: the local R19 rule (prefix + fork member) was a SECOND branch authority —
* it missed `dispatches.branchSessionId`, so a dispatch branch reached through
* `mode: continue` on a non-`branch-*` id could be routed as a hub. Resolution
* now goes through {@link resolveRole}, the single authority (branch facts win,
* then positive hub marks, otherwise other).
*/
function isBranchSession(store, sessionId) {
	return resolveRole(store, { id: sessionId }).role === "branch";
}
/** The model-facing topicset context card (§1.2 final step) — command output. */
function renderCard(topicSet) {
	if (!topicSet) return "";
	const lines = renderActiveTopicLines({
		topicSetId: "",
		title: topicSet.title,
		summary: topicSet.summary,
		...topicSet.defaultModel ? { defaultModel: topicSet.defaultModel } : {},
		members: topicSet.members
	});
	lines.push(TOPIC_ACTIVE_CARD_NOTE);
	return lines.join("\n");
}
/**
* Attach routing to the pre-step waterfall. `next()` is always called and the
* full decision passed through; only the context message is appended.
*
* When prestep owns topic-card injection (`suppressCard`), this listener still
* runs the shared decision (activation/drift) but does not append a card: the
* single sink then applies the shared token budget with the other cards.
*/
function attachRoute(ctx, deps) {
	if (!deps.config.enabled) return () => {};
	let createMessage;
	const ensureFactory = async () => {
		if (!createMessage) createMessage = (await loadHostModule("@deepseek-ai/dsh-llm")).createUserMessage;
		return createMessage;
	};
	return ctx.on("agent/pre-step", async (payload, next) => {
		let decision;
		try {
			decision = await next();
		} catch (error) {
			deps.logger.warn(`supermemory: route next() failed: ${String(error)}`);
			throw error;
		}
		if (decision.kind !== "enter") return decision;
		const messages = decision.messages ?? [];
		if (!messages.some((m) => m.source?.kind === "user")) return decision;
		try {
			const sessionId = String(payload.agent?.id ?? "");
			const text = messages.map(textOf).filter(Boolean).join("\n");
			const payloadTurn = Number(payload.turn) || 0;
			const payloadStep = Number(payload.step) || 0;
			const outcome = await routeBatch(ctx, deps, payload.agent, sessionId, text, payload.signal, {
				turn: payloadTurn,
				step: payloadStep
			});
			if (!outcome.card || deps.suppressCard) return decision;
			const factory = await ensureFactory();
			const cardSource = outcome.cardKind === "topicCandidate" ? injectionSource("topicCandidate", { form: "recall" }) : injectionSource("topic", { form: "recall" });
			const card = factory({
				content: [{
					type: "text",
					text: outcome.card
				}],
				source: cardSource
			});
			return {
				...decision,
				messages: [...decision.messages, card]
			};
		} catch (error) {
			deps.logger.warn(`supermemory: routing skipped: ${String(error).slice(0, 200)}`);
			return decision;
		}
	});
}
// src/builtin-capabilities.ts
/**
* 内置能力（builtin capabilities）：随插件源码一起分发的固化能力定义。
*
* 背景（2026-11-18）：git-sync 能力原先由中枢在插件重载后经 memory_toolize
* register 手工录入——清库或全新安装后插件不带这个能力，定义也只存在于
* store 里、不随代码维护。内置能力把定义收进源码：rebuildCapabilities 启动
* 重建时与 store 合并（缺失→播种、旧版→升级、现场更新→保留），能力定义从此
* 随插件代码一起被维护（改入口/文档/路由描述 = 改这个文件 + version+1）。
*
* 合并/升级策略（mergeBuiltinCapabilities，src/capability.ts）：
* - store 缺失        → 播种（落库 + 注册），版本 = 内置版本；
* - store 版本 < 内置  → 升级：用内置定义覆盖 entry/doc/scope/routeNote/
*                       dryRunArg/writeConfirm/runnable/title/description/tags，
*                       保留 useCount/usage 与 workspaceKey。理由：内置定义随
*                       插件代码和文档一起发布，旧版本定义本身就是「文档与现状
*                       不符」的故障形态；唯一有意的本地修改路径是
*                       memory_toolize register，它会 version+1 超过内置版本，
*                       因此版本旧于内置的行不可能是认真的本地编辑——覆盖可恢复
*                       受管行为，且不丢任何使用数据；
* - store 版本 >= 内置 → 保留现场（本地维护中的版本，或更新版插件已播种）。
*
* 维护方式：新增内置能力 = 往 BUILTIN_CAPABILITIES 加一条（version: 1）；
* 修改现有能力 = 改定义 + version+1 + changelog 追加一行（最新在前）。
* @module supermemory/builtin-capabilities
*/
/** Package names this plugin is installed under: the published scoped name and the pre-1.4.0 dev name. */
const PLUGIN_PACKAGE_NAMES = /* @__PURE__ */ new Set(["@frogmoo/dsh-supermemory", "dsh-supermemory"]);
/**
* 从插件自身位置推导出**本仓库根目录**。
*
* 为什么需要它：内置能力的 scope 原先写成绝对路径（'G:\09 - dsh\SuperMemory'），
* 换机器/换克隆目录后该目录不存在——能力对当前工作区不生效、健康报告持续报
* 「适用范围目录不存在」。scope 的正确含义是「入口命令的执行目录」，也就是本插件
* 所在的源码仓库，它应当随插件位置自动跟随。
*
* 推导链（宿主产物是 ESM，见 tsdown.config.ts format:'esm'，所以 import.meta.url
* 在 lib/supermemory.js 与各 chunk 里都可用；DSH profile 里的
* node_modules/@frogmoo/dsh-supermemory（1.4.0 起的 scoped 名；更早的草稿名是
* node_modules/dsh-supermemory）是指向源码仓库的符号链接，Node 默认解析 realpath）：
* import.meta.url → lib/<file>.js → 逐级向上找到含 package.json（name 为本包的
* scoped 名或旧名）的目录即仓库根；找不到时退回「模块目录的上一级」（lib/ 的父目录）。
*
* 兜底说明：安装成副本（非符号链接）时推导值是副本包根——此时该能力本就不适用
* （入口脚本与 docs 在副本里，不是 git 仓库），能力描述已要求调用前先确认是本仓库。
*/
function resolvePluginRepoRoot(moduleUrl = import.meta.url) {
	const moduleDir = dirname(fileURLToPath(moduleUrl));
	let dir = moduleDir;
	for (let depth = 0; depth < 4; depth += 1) {
		try {
			const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
			if (typeof pkg?.name === "string" && PLUGIN_PACKAGE_NAMES.has(pkg.name)) return dir;
		} catch {}
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return resolve(moduleDir, "..");
}
/** 本插件源码仓库根目录（scope 的推导来源，模块加载时求值一次）。 */
const PLUGIN_REPO_ROOT = resolvePluginRepoRoot();
/**
* The built-in capability catalogue (stable order = seed order).
*
* scope 由 PLUGIN_REPO_ROOT 运行时推导，跟随插件的安装/克隆位置（v2 起）：
* 不再需要在换机器后手工 memory_toolize register 修正。合并升级时若某行的
* 行级归属恰好等于「旧 scope 推导值」（即由内置定义自己播种/继承而来），
* 该行归属会随之迁移到新 scope 的工作区键；现场显式指定别的工作区的行保持不动
* （见 mergeBuiltinCapabilities）。
*/
const BUILTIN_CAPABILITIES = Object.freeze([{
	name: "git-sync-supermemory",
	version: 7,
	title: "git 同步/提交/推送（SuperMemory 仓库）",
	description: "SuperMemory 仓库 git 同步/提交/推送固化流程。先确认工作区是本仓库（有 scripts/git-sync-push.sh），否则不触发。优先 pnpm git:sync，不要手敲 fetch/rebase/push。凭据走仓库本地 GCM（helper=manager）；GIT_TERMINAL_PROMPT=0，失败找用户，勿改全局 config/remote。推送（2026-11-23 起双远程）：origin push = GitHub（FrogMoo/SuperMemory，首位）+ 内网 Gitee 镜像，fetch/pull 只走 Gitee；首个 push URL 失败即中止后续推送，故远程排位即韧性。Gitea 2026-11-22 晚曾重置、已恢复（帐号改名为 Zry）。日常=跑入口；预演=加 --dry-run；提交前闸门 pnpm typecheck + pnpm smoke，提交信息写文件后 commit -F。凭据键坑与恢复流程见 docs/git-sync.md。",
	entry: "pnpm git:sync",
	doc: "docs/git-sync.md",
	scope: PLUGIN_REPO_ROOT,
	runnable: true,
	dryRunArg: "--dry-run",
	writeConfirm: true,
	tags: [
		"git",
		"同步",
		"推送",
		"流程固化"
	],
	routeNote: "在本仓库范围内遇到 git 同步/提交/推送类事务时优先用本能力：先默认预演（--dry-run）看计划，确认后 confirm=true 真实执行；不要手敲 git fetch/rebase/push。",
	changelog: [
		"v6: 清理能力定义中的平台旧帐号身份信息（描述与 changelog 不再出现旧帐号名与邮箱）；路由与操作内容不变。",
		"v5: 描述压回 500 字上限内并更新为现状。根因：v4 描述 725 字超过 buildCapabilitySpec 的 500 字上限，mergeBuiltinCapabilities 静默跳过播种（report.seeded=[]），capability-smoke C3 与 workspace-scope W5 因此失败、内置能力计数差 1。内容更新：Gitea 2026-11-22 晚重置后已恢复（帐号改名为 Zry，非重建）、origin push = GitHub（首位）+ Gitee Zry/SuperMemory、fetch/pull 只走 Gitee、凭据走仓库本地 GCM（git http 传输的凭据键 host 带端口，换帐号时该键与 host+port 分开写法都要 approve、旧键要 reject）。",
		"v4: 双远程同时推送（origin push URL = GitHub 优先 + Gitee，fetch 仍只走 Gitee；git 2.55 首个 push URL 失败即中止后续推送，故 GitHub 排首位保障 Gitee 故障期推送不落空）；记录 Gitee 服务器 2026-11-22 重置、旧帐号名仓库 404 的现状与恢复后 URL 更新方法。",
		"v3: 凭据改为走仓库本地 GCM（manager + Windows 凭据存储）；旧 store 方案（~/.git-credentials）已失效（文件不存在，fetch 必报 could not read Username），脚本与 docs 同步更新。",
		"v2: scope 改为从插件位置自动推导（原硬编码 G:\\09 - dsh\\SuperMemory），修复仓库迁移后「适用范围目录不存在」导致能力对当前工作区失效；升级时由旧 scope 继承的行级归属一并迁移。",
		"v1: 能力内置化（原由 memory_toolize register 手工录入）：随插件分发，清库/全新安装后自动播种；附带使用统计（成败分列/连续失败/最近一次结果）与刷新入口 memory_toolize refresh-builtin。"
	]
}]);
// src/capability/records.ts
/**
* Capability record schema, naming, workspace/scope predicates, and durable
* store read/write helpers.
* @module supermemory/capability/records
*/
/** Serialized record marker (distinguishes new JSON from legacy CompositeSpec). */
const CAPABILITY_SCHEMA = "sm.capability/1";
/** Tool prefix of the execution face. sm_composite_* is retired for good. */
const CAPABILITY_PREFIX = "sm_cap_";
const PROPOSAL_TTL_MS = 2592e6;
/** Logical name -> registered tool name (git-sync-supermemory -> sm_cap_git_sync_supermemory). */
function capabilityToolName(name) {
	const slug = String(name ?? "").replace(/^sm_cap_|^sm_composite_|^sm-/, "").trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 41);
	return CAPABILITY_PREFIX + (slug || "capability");
}
/** Logical name -> skill name (git-sync-supermemory -> sm-git-sync-supermemory). */
function capabilitySkillName(name) {
	return capabilitySkillNames(name).skillName;
}
/** Normalise any historical name form to the logical kebab slug. */
function capabilityLogicalName(name) {
	return String(name ?? "").trim().replace(/^sm_cap_|^sm_composite_|^sm-/, "").replace(/_/g, "-").replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "capability";
}
function num(value, fallback = 0) {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : fallback;
}
function str(value, fallback = "") {
	return typeof value === "string" ? value : fallback;
}
/** Normalise a record read from any historical shape (never throws). */
function normalizeCapabilityRecord(raw, row) {
	const isNew = raw.schema === CAPABILITY_SCHEMA;
	const kind = raw.kind === "proposal" || raw.kind === "knowledge" || row?.kind === "knowledge" || row?.kind === "proposal" ? raw.kind === "proposal" || row?.kind === "proposal" ? "proposal" : "knowledge" : "capability";
	const name = isNew ? capabilityLogicalName(str(raw.name)) : capabilityLogicalName(str(raw.name) || str(row?.trigger) || "capability");
	const usage = raw.usage && typeof raw.usage === "object" ? raw.usage : {};
	const facts = raw.facts && typeof raw.facts === "object" ? raw.facts : {};
	const entryDraft = str(raw.entryDraft ?? row?.entryDraft);
	const entry = kind === "capability" || raw.kind === "capability" ? str(raw.entry) : str(raw.entry);
	const enabled = raw.enabled === void 0 ? row?.enabled === false ? false : row?.status !== "retired" : Boolean(raw.enabled);
	return {
		schema: CAPABILITY_SCHEMA,
		name,
		kind,
		title: str(raw.title) || name,
		description: str(raw.description) || str(row?.description),
		tags: Array.isArray(raw.tags) ? raw.tags.map((tag) => String(tag)).slice(0, 8) : row?.tags ?? [],
		entry,
		entryDraft,
		entryVerified: Boolean(raw.entryVerified ?? row?.entryVerified ?? (entry && !entryDraft)),
		doc: str(raw.doc),
		scope: str(raw.scope),
		runnable: raw.runnable === void 0 ? Boolean(entry) : Boolean(raw.runnable),
		enabled,
		dryRunArg: str(raw.dryRunArg),
		writeConfirm: Boolean(raw.writeConfirm),
		routeNote: str(raw.routeNote),
		source: str(raw.source) || str(row?.source) || "manual",
		taskKey: str(raw.taskKey ?? row?.taskKey),
		version: Math.max(1, num(raw.version, 1)),
		updatedAt: num(raw.updatedAt ?? row?.createdAt, Date.now()),
		changelog: Array.isArray(raw.changelog) ? raw.changelog.map((line) => String(line)).slice(0, 20) : [],
		skillPath: str(raw.skillPath ?? row?.skillPath),
		bodyHash: str(raw.bodyHash ?? row?.bodyHash),
		factsHash: str(raw.factsHash ?? row?.factsHash),
		facts,
		loadCount: Math.max(0, num(raw.loadCount, num(row?.loadCount))),
		runCount: Math.max(0, num(raw.runCount, num(row?.runCount, num(row?.useCount)))),
		successCount: Math.max(0, num(raw.successCount, num(usage.successCount))),
		failCount: Math.max(0, num(raw.failCount, num(usage.failCount))),
		consecutiveFailures: Math.max(0, num(raw.consecutiveFailures, num(usage.consecutiveFailures))),
		...num(raw.lastUsedAt ?? usage.lastUsedAt) > 0 ? { lastUsedAt: num(raw.lastUsedAt ?? usage.lastUsedAt) } : {},
		...raw.lastStatus ?? usage.lastStatus ? { lastStatus: raw.lastStatus ?? usage.lastStatus } : {},
		...raw.lastDryRun !== void 0 ? { lastDryRun: Boolean(raw.lastDryRun) } : usage.lastDryRun !== void 0 ? { lastDryRun: Boolean(usage.lastDryRun) } : {},
		...raw.lastExitCode !== void 0 ? { lastExitCode: num(raw.lastExitCode) } : usage.lastExitCode !== void 0 ? { lastExitCode: num(usage.lastExitCode) } : {},
		...typeof (raw.lastSummary ?? usage.lastSummary) === "string" ? { lastSummary: String(raw.lastSummary ?? usage.lastSummary).slice(0, 200) } : {},
		builtin: Boolean(raw.builtin),
		...raw.builtinVersion !== void 0 ? { builtinVersion: num(raw.builtinVersion) } : {},
		...raw.proposalStatus ? { proposalStatus: raw.proposalStatus } : {},
		...raw.expiresAt !== void 0 ? { expiresAt: num(raw.expiresAt) } : {},
		...typeof raw.draftBody === "string" ? { draftBody: raw.draftBody } : {},
		...typeof raw.acceptedId === "string" ? { acceptedId: raw.acceptedId } : {}
	};
}
/** Convert one legacy CompositeSpec capability definition (pre-R50). */
function legacyCapabilityRecord(spec, row) {
	return normalizeCapabilityRecord({
		...spec,
		schema: CAPABILITY_SCHEMA,
		kind: "capability",
		entry: spec.entry,
		entryVerified: true,
		source: "migrated"
	}, row);
}
function skillPathOfLegacyRow(row) {
	const entry = str(row.entry);
	if (!entry) return "";
	if (entry.startsWith("{")) try {
		const parsed = JSON.parse(entry);
		return str(parsed.skillPath) || str(parsed.entryPath);
	} catch {
		return "";
	}
	return entry;
}
function skillNameOfLegacyRow(row) {
	const trigger = str(row.trigger);
	const fromTrigger = /skill\/(.+)$/.exec(trigger)?.[1];
	if (fromTrigger) return fromTrigger;
	const path = skillPathOfLegacyRow(row);
	const match = /[\\/]([^\\/]+)[\\/]SKILL\.md$/.exec(path);
	return match ? match[1] : str(row.title) || "skill";
}
/** Parse one row into a unified record; undefined for legacy sequence/unknown rows. */
function readCapabilityRow(row, id = "") {
	if (!row) return void 0;
	if (row.kind === "proposal") {
		let raw;
		try {
			raw = JSON.parse(row.entry);
		} catch {
			return;
		}
		const record = normalizeCapabilityRecord(raw, row);
		record.kind = "proposal";
		record.proposalStatus = raw.proposalStatus ?? "pending";
		return {
			id,
			row,
			record
		};
	}
	if (row.kind === "knowledge" || row.kind === "skill") {
		const path = row.kind === "skill" ? skillPathOfLegacyRow(row) : row.skillPath ?? "";
		if (row.entry.startsWith("{")) try {
			const raw = JSON.parse(row.entry);
			if (raw.schema === "sm.capability/1") {
				const record = normalizeCapabilityRecord(raw, row);
				record.kind = "knowledge";
				if (!record.skillPath && path) record.skillPath = path;
				return {
					id,
					row,
					record
				};
			}
		} catch {}
		let file;
		if (path) try {
			file = parseSkillMarkdown(readFileSync(path, "utf8"), "");
		} catch {
			file = void 0;
		}
		const name = file?.name || skillNameOfLegacyRow(row);
		return {
			id,
			row,
			record: normalizeCapabilityRecord({
				schema: CAPABILITY_SCHEMA,
				name,
				kind: "knowledge",
				title: row.title || name,
				description: file?.description || row.description,
				entry: "",
				entryVerified: false,
				runnable: false,
				source: str(row.source) || "migrated",
				taskKey: file?.taskKey ?? row.taskKey,
				version: file?.version ?? 1,
				changelog: file?.changelog ?? [],
				bodyHash: file?.bodyHash ?? row.bodyHash,
				factsHash: file?.factsHash ?? row.factsHash,
				skillPath: path
			}, row)
		};
	}
	if (row.kind !== "capability" && row.kind !== "composite" && row.kind !== "workflow") return void 0;
	let raw;
	try {
		raw = JSON.parse(row.entry);
	} catch {
		return;
	}
	if (!raw || typeof raw !== "object") return void 0;
	if (raw.schema === "sm.capability/1") return {
		id,
		row,
		record: normalizeCapabilityRecord(raw, row)
	};
	if (raw.kind !== "capability" || !str(raw.entry)) return void 0;
	return {
		id,
		row,
		record: legacyCapabilityRecord(raw, row)
	};
}
/** Build the durable row projection for one record. */
function rowOfRecord(record, workspaceKey, createdAt) {
	return {
		...workspaceKey ? { workspaceKey } : {},
		...createdAt !== void 0 ? { createdAt } : {},
		kind: record.kind,
		title: record.title,
		tags: record.tags.slice(0, 8),
		trigger: record.kind === "proposal" ? "proposal/" + record.name : "capability/" + record.name,
		description: record.description,
		entry: JSON.stringify(record),
		useCount: record.runCount,
		status: record.kind === "proposal" ? record.proposalStatus === "pending" ? "active" : "retired" : record.enabled === false ? "retired" : "active",
		...record.skillPath ? { skillPath: record.skillPath } : {},
		enabled: record.enabled !== false,
		loadCount: record.loadCount,
		runCount: record.runCount,
		source: record.source,
		...record.taskKey ? { taskKey: record.taskKey } : {},
		entryDraft: record.entryDraft,
		entryVerified: record.entryVerified,
		...record.bodyHash ? { bodyHash: record.bodyHash } : {},
		...record.factsHash ? { factsHash: record.factsHash } : {}
	};
}
/** True when the record has a usable execution face. */
function isExecutable(record) {
	return record.kind === "capability" && Boolean(record.entry) && record.runnable !== false && record.enabled !== false;
}
/** Every unified record (capability/knowledge/proposal), broken rows skipped. */
function capabilityRows(store, workspaceKey) {
	const out = [];
	for (const [id, row] of store.toolMemory.entries()) {
		if (!row || ![
			"capability",
			"knowledge",
			"proposal",
			"composite",
			"skill",
			"workflow"
		].includes(row.kind)) continue;
		const parsed = readCapabilityRow(row, id);
		if (!parsed) continue;
		if (workspaceKey !== void 0 && !capabilityAppliesToWorkspace(parsed.record, workspaceKey, row.workspaceKey)) continue;
		out.push(parsed);
	}
	return out.sort((left, right) => left.record.name.localeCompare(right.record.name));
}
function normalizeCapabilityWorkspaceKey(key) {
	const value = String(key ?? "").trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/\/+$/, "");
	if (!value || value === "unknown") return "";
	return process.platform === "win32" ? value.toLowerCase() : value;
}
/** A capability belongs to a workspace via row ownership or scope. */
function capabilityAppliesToWorkspace(record, callerWorkspace, rowWorkspaceKey) {
	if (callerWorkspace === void 0) return true;
	const own = normalizeCapabilityWorkspaceKey((rowWorkspaceKey && rowWorkspaceKey !== "unknown" ? rowWorkspaceKey : void 0) || (record.scope ? workspaceKeyOf(record.scope) : void 0));
	if (!own) return true;
	const caller = normalizeCapabilityWorkspaceKey(callerWorkspace);
	if (!caller) return false;
	return own === caller;
}
/** A caller cwd is inside the capability scope (equal or descendant). */
function scopeContains(scope, cwd) {
	if (!scope || !cwd) return true;
	try {
		const base = resolve(scope).replace(/[\\/]+$/, "").toLowerCase();
		const target = resolve(cwd).replace(/[\\/]+$/, "").toLowerCase();
		return target === base || target.startsWith(base + sep);
	} catch {
		return false;
	}
}
function findCapabilityRow(store, options) {
	if (options.id) return readCapabilityRow(store.toolMemory.get(options.id), options.id);
	if (!options.name) return void 0;
	const target = capabilityLogicalName(options.name);
	const wantedWs = options.workspaceKey !== void 0 ? normalizeCapabilityWorkspaceKey(options.workspaceKey) : "";
	for (const candidate of capabilityRows(store)) {
		if (candidate.record.name !== target) continue;
		const candidateWs = normalizeCapabilityWorkspaceKey(candidate.row.workspaceKey);
		if (wantedWs && candidateWs && candidateWs !== wantedWs) continue;
		return candidate;
	}
}
async function saveCapabilityRecord(store, record, options = {}) {
	if (options.id) {
		await store.toolMemory.update(options.id, (row) => ({
			...row,
			...rowOfRecord(record, options.workspaceKey ?? row.workspaceKey, row.createdAt ?? options.createdAt)
		}));
		return options.id;
	}
	const id = newId("tm");
	await store.toolMemory.put(id, rowOfRecord(record, options.workspaceKey ?? (record.scope ? workspaceKeyOf(record.scope) : void 0), options.createdAt ?? Date.now()));
	return id;
}
/** R51: a unit that is really a legacy tool-order shell. */
function isShellUnit(record) {
	if (record.kind === "capability" && String(record.entry ?? "").trim()) return false;
	return isShellIdentity({
		name: record.name,
		description: record.description,
		source: record.source,
		body: record.draftBody
	});
}
function isValidCapabilityName(name) {
	return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,40}$/.test(String(name ?? ""));
}
/** Build + validate one capability record (pure). */
function buildCapabilityRecord(input) {
	const rawName = String(input.name ?? "").trim();
	if (!isValidCapabilityName(rawName)) return {
		status: "error",
		message: "能力名称只能包含字母/数字/-/_（≤41 字符）且以字母或数字开头。"
	};
	const logical = capabilityLogicalName(rawName);
	const description = String(input.description ?? "").trim();
	if (!description) return {
		status: "error",
		message: "描述不能为空（模型靠它路由到本能力）。"
	};
	if (description.length > 500) return {
		status: "error",
		message: "描述过长（≤500 字符）。"
	};
	const entry = String(input.entry ?? "").trim();
	const entryDraft = String(input.entryDraft ?? "").trim();
	if (entry.length > 300 || entryDraft.length > 300) return {
		status: "error",
		message: "入口命令过长（≤300 字符）。"
	};
	const kind = entry || entryDraft ? "capability" : "knowledge";
	const record = {
		schema: CAPABILITY_SCHEMA,
		name: logical,
		kind,
		title: String(input.title ?? "").trim().slice(0, 80) || logical,
		description,
		tags: (input.tags && input.tags.length > 0 ? input.tags : [logical]).map((tag) => String(tag).slice(0, 24)).slice(0, 8),
		entry,
		entryDraft,
		entryVerified: Boolean(entry) && !entryDraft,
		doc: String(input.doc ?? "").trim().slice(0, 300),
		scope: String(input.scope ?? "").trim().slice(0, 300),
		runnable: Boolean(entry) && (input.runnable === void 0 ? true : Boolean(input.runnable)),
		enabled: true,
		dryRunArg: String(input.dryRunArg ?? "").trim().slice(0, 80),
		writeConfirm: Boolean(input.writeConfirm),
		routeNote: String(input.routeNote ?? "").trim().slice(0, 500),
		source: input.source ?? "manual",
		taskKey: String(input.taskKey ?? "").trim().slice(0, 120),
		version: 1,
		updatedAt: Date.now(),
		changelog: [],
		skillPath: "",
		bodyHash: "",
		factsHash: "",
		facts: {},
		loadCount: 0,
		runCount: 0,
		successCount: 0,
		failCount: 0,
		consecutiveFailures: 0,
		builtin: false
	};
	if (kind === "capability" && entryDraft && !entry) {
		record.entryVerified = false;
		record.runnable = false;
	}
	return {
		status: "ok",
		record
	};
}
// src/capability/migration.ts
/**
* Capability lazy idempotent migration, version monotonicity, health counter
* reconciliation, and knowledge-face doc sync.
* @module supermemory/capability/migration
*/
/** Retire one unit row without deleting it (audit + rollback stay possible). */
async function retireUnitRow(store, id) {
	await store.toolMemory.update(id, (row) => ({
		...row,
		status: "retired",
		enabled: false
	}));
}
/**
* R51: idempotently retire every adopted tool-order shell unit.
*/
async function retireShellUnits(store, options = {}) {
	const retired = [];
	for (const entry of capabilityRows(store)) {
		if (entry.record.kind === "proposal") continue;
		if (entry.row.status === "retired") continue;
		if (!isShellUnit(entry.record)) continue;
		retired.push({
			id: entry.id,
			name: entry.record.name
		});
		if (!options.dryRun) try {
			await retireUnitRow(store, entry.id);
		} catch {}
	}
	return retired;
}
function normalizePathKey(path) {
	try {
		return resolve(path).replace(/\\/g, "/").toLowerCase();
	} catch {
		return String(path ?? "").replace(/\\/g, "/").toLowerCase();
	}
}
function skillRootOf(file) {
	try {
		const normalized = resolve(file).replace(/\\/g, "/");
		const lower = normalized.toLowerCase();
		const index = lower.lastIndexOf("/.dsh/skills/");
		if (index >= 0) return resolve(normalized.slice(0, index + 13 - 1));
		const homeSkills = resolve(process.env.DSH_HOME ?? join(homedir(), ".dsh"), "skills").replace(/\\/g, "/");
		if (lower.startsWith(homeSkills.toLowerCase() + "/")) return resolve(homeSkills);
	} catch {}
}
/**
* R52: move capability knowledge faces OUT of every host skill root.
*/
async function migrateCapabilityDocs(store, options = {}) {
	const now = options.now ?? Date.now();
	const report = {
		moved: 0,
		archivedDirs: 0,
		skippedManual: 0,
		skippedShells: 0,
		changed: false,
		entries: []
	};
	for (const entry of capabilityRows(store)) {
		const record = entry.record;
		if (record.kind === "proposal" || entry.row.status === "retired") continue;
		const oldPath = String(record.skillPath ?? "").trim();
		if (!oldPath) continue;
		if (!skillRootOf(oldPath)) continue;
		const owned = entry.row.workspaceKey ?? (record.scope ? workspaceKeyOf(record.scope) : void 0);
		if (!owned || owned === "unknown" || !isAbsolute(owned) || !existsSync(owned)) continue;
		const newRoot = options.capabilityRoot ?? resolveCapabilityRoot(owned).root;
		const newPath = capabilityDocPath(newRoot, record.name);
		const oldExists = existsSync(oldPath);
		const newExists = existsSync(newPath);
		if (oldExists) {
			let parsed;
			try {
				parsed = parseSkillMarkdown(readFileSync(oldPath, "utf8"), capabilitySkillName(record.name));
			} catch {
				parsed = void 0;
			}
			if (!parsed) continue;
			if (parsed.source === "sequence" || isShellIdentity({
				name: parsed.name,
				description: parsed.description,
				source: parsed.source,
				body: parsed.body
			})) {
				report.skippedShells += 1;
				continue;
			}
			if (parsed.source !== "capability") {
				report.skippedManual += 1;
				continue;
			}
			if (!newExists) try {
				mkdirSync(newRoot, { recursive: true });
				copyFileSync(oldPath, newPath);
			} catch (error) {
				options.logger?.info("supermemory: capability doc copy failed " + oldPath + ": " + String(error).slice(0, 120));
				continue;
			}
			const oldSkillRoot = dirname(dirname(oldPath));
			const oldSkillName = basename(dirname(oldPath));
			let archivePath;
			try {
				const archived = await archiveCapabilitySkill(oldSkillRoot, oldSkillName, {
					now,
					reason: "R52 能力知识面迁移：从宿主 skill 目录移出到 .dsh/capabilities（可回滚）"
				});
				archivePath = archived?.archivePath;
				if (archived) report.archivedDirs += 1;
			} catch {}
			if (!archivePath) continue;
			await saveCapabilityRecord(store, {
				...record,
				skillPath: newPath
			}, {
				id: entry.id,
				workspaceKey: entry.row.workspaceKey,
				createdAt: entry.row.createdAt
			});
			report.moved += 1;
			report.changed = true;
			report.entries.push({
				name: record.name,
				from: oldPath,
				to: newPath,
				archivePath
			});
			options.logger?.info("supermemory: capability doc moved " + record.name + " -> " + newPath);
			continue;
		}
		if (newExists) {
			await saveCapabilityRecord(store, {
				...record,
				skillPath: newPath
			}, {
				id: entry.id,
				workspaceKey: entry.row.workspaceKey,
				createdAt: entry.row.createdAt
			});
			report.moved += 1;
			report.changed = true;
			report.entries.push({
				name: record.name,
				from: oldPath,
				to: newPath
			});
		}
	}
	return report;
}
/** R54: one-line explanation written into the knowledge face when a version is restored. */
function versionRestoreLine(version, restoredFrom) {
	if (!restoredFrom) return "v" + version + ": 知识面版本与能力记录对齐（R54 单调化）";
	let source = "";
	try {
		source = basename(dirname(restoredFrom));
	} catch {
		source = "";
	}
	return "v" + version + ": R52 迁移到 .dsh/capabilities，保留归档版本" + (source ? "（源自归档 " + source + "）" : "");
}
/**
* R54: enforce the monotonic knowledge-face version ledger.
*/
async function reconcileCapabilityVersions(store, options = {}) {
	const now = options.now ?? Date.now();
	const report = {
		reconciled: 0,
		changed: false,
		entries: []
	};
	for (const entry of capabilityRows(store)) {
		const record = entry.record;
		if (record.kind === "proposal" || entry.row.status === "retired") continue;
		const owned = entry.row.workspaceKey ?? (record.scope ? workspaceKeyOf(record.scope) : void 0);
		let root = options.capabilityRoot;
		let skillsRoot = options.skillsRoot;
		const usable = owned && owned !== "unknown" && isAbsolute(owned) && existsSync(owned);
		if (!root && usable) try {
			root = resolveCapabilityRoot(owned).root;
		} catch {
			root = void 0;
		}
		if (!skillsRoot && usable) try {
			skillsRoot = resolveSkillRoot(owned).root;
		} catch {
			skillsRoot = void 0;
		}
		if (!root) continue;
		const livePath = String(record.skillPath ?? "").trim();
		const docPath = livePath && existsSync(livePath) ? livePath : capabilityDocPath(root, record.name);
		const archived = archivedCapabilityDocFiles(root, record.name, skillsRoot).map((file) => ({
			file,
			version: readSkillVersionAt(file)
		})).filter((row) => row.version > 0).sort((left, right) => right.version - left.version);
		if (!existsSync(docPath)) {
			if (archived.length === 0) continue;
			try {
				mkdirSync(dirname(docPath), { recursive: true });
				copyFileSync(archived[0].file, docPath);
			} catch {
				continue;
			}
		}
		const fileVersion = readSkillVersionAt(docPath);
		const preserved = Math.max(record.version, fileVersion, archived[0]?.version ?? 0);
		if (preserved <= record.version && preserved <= fileVersion) continue;
		const restoredFrom = archived[0] && archived[0].version > Math.max(record.version, fileVersion) ? archived[0].file : void 0;
		const line = versionRestoreLine(preserved, restoredFrom);
		let restoredHistory = [];
		if (restoredFrom) try {
			restoredHistory = parseSkillMarkdown(readFileSync(restoredFrom, "utf8"), capabilitySkillNames(record.name).skillName)?.changelog ?? [];
		} catch {
			restoredHistory = [];
		}
		const adopted = adoptCapabilityDocVersion({
			path: docPath,
			name: record.name,
			title: record.title,
			tags: record.tags,
			version: preserved,
			changelogLine: line,
			...restoredHistory.length > 0 ? { extraChangelog: restoredHistory } : {},
			now
		});
		if (adopted.status === "error") {
			options.logger?.info("supermemory: capability version reconcile failed " + record.name + ": " + adopted.message);
			continue;
		}
		const next = {
			...record,
			version: adopted.version,
			updatedAt: now,
			changelog: (record.changelog[0] === line ? record.changelog : [line, ...record.changelog]).slice(0, 20),
			skillPath: docPath,
			...adopted.bodyHash ? { bodyHash: adopted.bodyHash } : {},
			...adopted.factsHash ? { factsHash: adopted.factsHash } : {}
		};
		const builtin = BUILTIN_CAPABILITIES.find((candidate) => capabilityLogicalName(candidate.name) === record.name);
		if (builtin) {
			next.builtin = true;
			next.builtinVersion = builtin.version;
		}
		await saveCapabilityRecord(store, next, {
			id: entry.id,
			workspaceKey: entry.row.workspaceKey,
			createdAt: entry.row.createdAt
		});
		report.reconciled += 1;
		report.changed = true;
		report.entries.push({
			name: record.name,
			version: adopted.version,
			path: docPath,
			...restoredFrom ? { restoredFrom } : {}
		});
		options.logger?.info("supermemory: capability version reconciled " + record.name + " -> v" + adopted.version + (restoredFrom ? "（恢复归档版本）" : ""));
	}
	return report;
}
/** R54: make the health counters tell ONE story. */
function reconcileCapabilityHealth(record) {
	const successCount = Math.max(0, Number(record.successCount) || 0);
	const failCount = Math.max(0, Number(record.failCount) || 0);
	const runs = successCount + failCount;
	const previousRuns = Math.max(0, Number(record.runCount) || 0);
	const runCount = Math.max(previousRuns, runs);
	const legacyFolded = runs > previousRuns;
	const consecutiveFailures = failCount === 0 ? 0 : Math.min(Math.max(0, Number(record.consecutiveFailures) || 0), failCount);
	let lastStatus = record.lastStatus;
	if (consecutiveFailures > 0) lastStatus = "failed";
	else if (lastStatus === "failed" && successCount > 0) lastStatus = "completed";
	else if (!lastStatus && runCount > 0) lastStatus = successCount > 0 ? "completed" : "failed";
	if (!(runCount !== record.runCount || consecutiveFailures !== record.consecutiveFailures || lastStatus !== record.lastStatus)) return {
		record,
		changed: false,
		legacyFolded: false
	};
	return {
		record: {
			...record,
			runCount,
			consecutiveFailures,
			...lastStatus ? { lastStatus } : {}
		},
		changed: true,
		legacyFolded
	};
}
/** Synchronise one capability's knowledge face file. */
async function syncCapabilitySkill(store, entry, root, options = {}) {
	const record = entry.record;
	if (record.kind === "proposal") return void 0;
	if (isShellUnit(record)) return void 0;
	const input = {
		name: record.name,
		title: record.title,
		description: record.description,
		...record.entry ? { entry: record.entry } : {},
		...!record.entry && record.entryDraft ? { entryDraft: record.entryDraft } : {},
		...record.scope ? { scope: record.scope } : {},
		...record.doc ? { doc: record.doc } : {},
		...record.dryRunArg ? { dryRunArg: record.dryRunArg } : {},
		writeConfirm: record.writeConfirm,
		runnable: record.runnable,
		...record.taskKey ? { taskKey: record.taskKey } : {},
		tags: record.tags,
		source: record.source,
		version: record.version,
		...record.routeNote ? { routeNote: record.routeNote } : {},
		facts: record.facts
	};
	const result = await upsertCapabilitySkill({
		store,
		workspaceKey: entry.row.workspaceKey ?? (record.scope ? workspaceKeyOf(record.scope) : "unknown"),
		root,
		input,
		...options.draftBody ?? record.draftBody ? { draftBody: options.draftBody ?? record.draftBody } : {},
		...options.now !== void 0 ? { now: options.now } : {},
		...options.changelog ? { changelog: options.changelog } : {},
		...record.bodyHash ? { previousBodyHash: record.bodyHash } : {}
	});
	const next = {
		...record,
		skillPath: result.path ?? record.skillPath,
		bodyHash: result.bodyHash ?? record.bodyHash,
		factsHash: result.factsHash ?? record.factsHash,
		version: Math.max(record.version, Math.floor(Number(result.version) || 0))
	};
	if (result.status !== "error") await saveCapabilityRecord(store, next, {
		id: entry.id,
		workspaceKey: entry.row.workspaceKey,
		createdAt: entry.row.createdAt
	});
	return result;
}
/**
* Lazy, idempotent migration: convert every legacy row exactly once.
*/
async function migrateCapabilities(store, options = {}) {
	const now = options.now ?? Date.now();
	const report = {
		migratedCapabilities: 0,
		migratedKnowledge: 0,
		retiredComposites: 0,
		linkedSkills: 0,
		generatedSkills: 0,
		expiredProposals: 0,
		archivedShells: 0,
		retiredShellUnits: 0,
		dedupedKnowledge: 0,
		movedDocs: 0,
		archivedDocDirs: 0,
		skippedManualDocs: 0,
		versionsReconciled: 0,
		healthReconciled: 0,
		changed: false
	};
	const roots = /* @__PURE__ */ new Set();
	if (options.root) roots.add(options.root);
	for (const [, row] of store.toolMemory.entries()) {
		if (!row.workspaceKey || row.workspaceKey === "unknown" || !isAbsolute(row.workspaceKey) || !existsSync(row.workspaceKey)) continue;
		try {
			roots.add(resolveSkillRoot(row.workspaceKey).root);
		} catch {}
	}
	try {
		const archived = await archiveShellSkills({
			roots: [...roots],
			store,
			now
		});
		report.archivedShells = archived.totalArchived;
		if (archived.totalArchived > 0) report.changed = true;
	} catch {}
	const seen = /* @__PURE__ */ new Map();
	for (const [id, row] of [...store.toolMemory.entries()]) {
		if (row.status === "retired" && (row.kind === "skill" || row.kind === "knowledge")) continue;
		if (row.kind === "composite" || row.kind === "workflow") {
			let raw;
			try {
				raw = JSON.parse(row.entry);
			} catch {
				raw = void 0;
			}
			if (!raw || raw.kind !== "capability" || !str(raw.entry)) {
				if (row.status !== "retired") {
					await store.toolMemory.update(id, (record) => ({
						...record,
						status: "retired"
					}));
					report.retiredComposites += 1;
					report.changed = true;
				}
				continue;
			}
			const record = legacyCapabilityRecord(raw, row);
			const key = (row.workspaceKey ?? "global") + "|" + record.name;
			if (seen.has(key)) {
				await store.toolMemory.update(id, (r) => ({
					...r,
					status: "retired"
				}));
				report.retiredComposites += 1;
				continue;
			}
			seen.set(key, id);
			await saveCapabilityRecord(store, record, {
				id,
				workspaceKey: row.workspaceKey,
				createdAt: row.createdAt ?? now
			});
			report.migratedCapabilities += 1;
			report.changed = true;
			options.logger?.info("supermemory: migrated capability " + record.name + " -> " + capabilityToolName(record.name));
			continue;
		}
		if (row.kind === "proposal") {
			const parsed = readCapabilityRow(row, id);
			if (parsed && parsed.record.expiresAt !== void 0 && parsed.record.expiresAt < now && parsed.record.proposalStatus === "pending") {
				parsed.record.proposalStatus = "declined";
				await saveCapabilityRecord(store, parsed.record, {
					id,
					workspaceKey: row.workspaceKey,
					createdAt: row.createdAt
				});
				report.expiredProposals += 1;
			}
			continue;
		}
		if (row.kind === "skill") {
			const parsed = readCapabilityRow(row, id);
			if (!parsed) continue;
			const record = parsed.record;
			if (isShellUnit(record)) {
				await retireUnitRow(store, id);
				report.retiredShellUnits += 1;
				report.changed = true;
				continue;
			}
			record.kind = "knowledge";
			record.entry = "";
			record.runnable = false;
			record.source = record.source === "manual" ? "manual" : "migrated";
			const key = (row.workspaceKey ?? "global") + "|" + record.name;
			if (seen.has(key)) continue;
			seen.set(key, id);
			await saveCapabilityRecord(store, record, {
				id,
				workspaceKey: row.workspaceKey,
				createdAt: row.createdAt
			});
			report.migratedKnowledge += 1;
			report.changed = true;
			continue;
		}
		if (row.kind === "knowledge" || row.kind === "capability") {
			const parsed = readCapabilityRow(row, id);
			if (!parsed) continue;
			if (isShellUnit(parsed.record)) {
				await retireUnitRow(store, id);
				report.retiredShellUnits += 1;
				report.changed = true;
				continue;
			}
			const key = (row.workspaceKey ?? "global") + "|" + parsed.record.name;
			if (seen.has(key)) continue;
			seen.set(key, id);
			let legacy = false;
			try {
				legacy = JSON.parse(row.entry).schema !== CAPABILITY_SCHEMA;
			} catch {
				legacy = true;
			}
			if (legacy) {
				await saveCapabilityRecord(store, parsed.record, {
					id,
					workspaceKey: row.workspaceKey,
					createdAt: row.createdAt
				});
				report.changed = true;
			}
			continue;
		}
	}
	try {
		const docs = await migrateCapabilityDocs(store, {
			now,
			...options.capabilityRoot ? { capabilityRoot: options.capabilityRoot } : {},
			...options.logger ? { logger: options.logger } : {}
		});
		report.movedDocs = docs.moved;
		report.archivedDocDirs = docs.archivedDirs;
		report.skippedManualDocs = docs.skippedManual;
		if (docs.changed) report.changed = true;
	} catch (error) {
		options.logger?.info("supermemory: capability doc migration failed: " + String(error).slice(0, 160));
	}
	try {
		const versions = await reconcileCapabilityVersions(store, {
			now,
			...options.capabilityRoot ? { capabilityRoot: options.capabilityRoot } : {},
			...options.root ? { skillsRoot: options.root } : {},
			...options.logger ? { logger: options.logger } : {}
		});
		report.versionsReconciled = versions.reconciled;
		if (versions.changed) report.changed = true;
	} catch (error) {
		options.logger?.info("supermemory: capability version reconcile failed: " + String(error).slice(0, 160));
	}
	for (const entry of capabilityRows(store)) {
		if (entry.record.kind === "proposal" || entry.row.status === "retired") continue;
		const health = reconcileCapabilityHealth(entry.record);
		if (!health.changed) continue;
		await saveCapabilityRecord(store, health.record, {
			id: entry.id,
			workspaceKey: entry.row.workspaceKey,
			createdAt: entry.row.createdAt
		});
		report.healthReconciled += 1;
		report.changed = true;
	}
	const capabilityPaths = /* @__PURE__ */ new Map();
	for (const entry of capabilityRows(store)) {
		if (entry.record.kind !== "capability" || !entry.record.skillPath) continue;
		capabilityPaths.set(normalizePathKey(entry.record.skillPath), entry.record.name);
	}
	for (const entry of capabilityRows(store)) {
		if (entry.record.kind !== "knowledge" || entry.row.status === "retired" || !entry.record.skillPath) continue;
		if (!capabilityPaths.has(normalizePathKey(entry.record.skillPath))) continue;
		await retireUnitRow(store, entry.id);
		report.dedupedKnowledge += 1;
		report.changed = true;
	}
	for (const entry of capabilityRows(store)) {
		if (entry.record.kind === "proposal") continue;
		if (entry.row.status === "retired") continue;
		if (isShellUnit(entry.record)) {
			await retireUnitRow(store, entry.id);
			report.retiredShellUnits += 1;
			report.changed = true;
			continue;
		}
		let root = options.capabilityRoot;
		const owned = entry.row.workspaceKey;
		if (!root && owned && owned !== "unknown" && isAbsolute(owned) && existsSync(owned)) try {
			root = resolveCapabilityRoot(owned).root;
		} catch {
			root = void 0;
		}
		if (!root) continue;
		try {
			const result = await syncCapabilitySkill(store, entry, root, { now });
			if (result && result.status === "created") report.generatedSkills += 1;
			if (result && result.status !== "unchanged") report.changed = true;
		} catch {}
	}
	return report;
}
// src/capability/executor.ts
/**
* Capability execution engine, live tool handle registry, visibility gates,
* run/load counters, and health snapshot projection.
* @module supermemory/capability/executor
*/
/** Live registrations of the execution face (tool name / row id -> disposer). */
const liveCapabilities = /* @__PURE__ */ new Map();
const liveCapabilitiesByRow = /* @__PURE__ */ new Map();
const liveCapabilityToolNames = /* @__PURE__ */ new Set();
function syncLiveCapabilityNames() {
	liveCapabilityToolNames.clear();
	for (const toolName of liveCapabilities.keys()) liveCapabilityToolNames.add(toolName);
	for (const entry of liveCapabilitiesByRow.values()) liveCapabilityToolNames.add(entry.toolName);
}
function liveCapabilityNames() {
	return [...liveCapabilityToolNames];
}
function trackLiveCapability(toolName, disposer, rowId) {
	if (rowId) liveCapabilitiesByRow.set(rowId, {
		toolName,
		dispose: disposer
	});
	else liveCapabilities.set(toolName, disposer);
	syncLiveCapabilityNames();
}
function disposeCapabilityTool(toolName, rowId) {
	if (rowId) {
		const entry = liveCapabilitiesByRow.get(rowId);
		if (entry) {
			try {
				entry.dispose();
			} catch {}
			liveCapabilitiesByRow.delete(rowId);
			syncLiveCapabilityNames();
			return;
		}
		const fallback = liveCapabilities.get(toolName);
		if (fallback) {
			try {
				fallback();
			} catch {}
			liveCapabilities.delete(toolName);
		}
		syncLiveCapabilityNames();
		return;
	}
	const dispose = liveCapabilities.get(toolName);
	if (dispose) try {
		dispose();
	} catch {}
	liveCapabilities.delete(toolName);
	for (const [id, entry] of [...liveCapabilitiesByRow.entries()]) {
		if (entry.toolName !== toolName) continue;
		try {
			entry.dispose();
		} catch {}
		liveCapabilitiesByRow.delete(id);
	}
	syncLiveCapabilityNames();
}
const OUTPUT_CLIP = 8e3;
const TIMEOUT_MS = 12e4;
const PATH_SEP = process.platform === "win32" ? ";" : ":";
function clipOutput(text) {
	return text.length > OUTPUT_CLIP ? text.slice(0, OUTPUT_CLIP) + "\n…（输出过长已截断，原 " + text.length + " 字符）" : text;
}
/** PATH fallback so node/pnpm resolve even when the host inherited a stripped PATH. */
function capabilityExecEnv(base = process.env) {
	const env = { ...base };
	const variants = Object.keys(env).filter((name) => name.toLowerCase() === "path");
	const key = variants[0] ?? "PATH";
	for (const variant of variants.slice(1)) delete env[variant];
	const parts = String(env[key] ?? "").split(PATH_SEP).map((part) => part.trim()).filter(Boolean);
	const seen = new Set(parts.map((part) => process.platform === "win32" ? part.toLowerCase() : part));
	const candidates = [];
	const add = (dir) => {
		if (dir && isAbsolute(dir)) candidates.push(dir);
	};
	add(dirname(process.execPath));
	add(env.PNPM_HOME);
	if (process.platform === "win32") {
		if (env.APPDATA) add(join(env.APPDATA, "npm"));
		if (env.LOCALAPPDATA) add(join(env.LOCALAPPDATA, "pnpm"));
		if (env.ProgramFiles) add(join(env.ProgramFiles, "nodejs"));
		if (env["ProgramFiles(x86)"]) add(join(env["ProgramFiles(x86)"], "nodejs"));
	}
	for (const dir of candidates) {
		const dedupe = process.platform === "win32" ? dir.toLowerCase() : dir;
		if (seen.has(dedupe) || !existsSync(dir)) continue;
		seen.add(dedupe);
		parts.push(dir);
	}
	env[key] = parts.join(PATH_SEP);
	return env;
}
/** Execute one capability entry inside its scope (default dry-run; writeConfirm gate). */
function runCapability(record, options = {}) {
	if (record.kind !== "capability" || !record.entry) return {
		status: "failed",
		stdout: "",
		stderr: "",
		durationMs: 0,
		dryRun: Boolean(options.dryRun),
		command: "",
		summary: "不是可执行的能力（缺少入口命令）。"
	};
	if (record.runnable === false || record.enabled === false) return {
		status: "failed",
		stdout: "",
		stderr: "",
		durationMs: 0,
		dryRun: Boolean(options.dryRun),
		command: record.entry,
		summary: "该能力未开放执行（runnable/enabled=false）。"
	};
	const dryRun = options.dryRun !== void 0 ? Boolean(options.dryRun) : options.confirm === true ? false : Boolean(record.dryRunArg);
	const command = dryRun && record.dryRunArg ? record.entry + " " + record.dryRunArg : record.entry;
	if (dryRun && record.writeConfirm && !record.dryRunArg) return {
		status: "failed",
		stdout: "",
		stderr: "",
		durationMs: 0,
		dryRun,
		command,
		summary: "该能力标记了写操作确认但未定义预演参数，无法预演；确认执行请显式传 confirm=true。"
	};
	if (!dryRun && record.writeConfirm && options.confirm !== true) return {
		status: "needs-confirm",
		stdout: "",
		stderr: "",
		durationMs: 0,
		dryRun,
		command,
		summary: "该能力真实执行可能写远端/改状态：确认执行请显式传 confirm=true；只要预演可保持缺省。"
	};
	const started = Date.now();
	const child = spawnSync(command, {
		shell: true,
		cwd: record.scope && record.scope.trim() ? record.scope : process.cwd(),
		encoding: "utf8",
		timeout: TIMEOUT_MS,
		maxBuffer: 16777216,
		env: capabilityExecEnv()
	});
	const durationMs = Date.now() - started;
	const exitCode = typeof child.status === "number" ? child.status : void 0;
	return {
		status: Boolean(child.error) || exitCode === void 0 ? "failed" : exitCode === 0 ? "completed" : "failed",
		exitCode,
		stdout: clipOutput(String(child.stdout ?? "")),
		stderr: clipOutput(String(child.stderr ?? "")),
		durationMs,
		dryRun,
		command,
		summary: command + " → " + (child.error ? "启动失败：" + String(child.error).slice(0, 120) : "exit " + exitCode) + "（" + (dryRun ? "预演" : "实跑") + "，" + durationMs + "ms）"
	};
}
/** Model-visible description of one capability (routing note + semantics + rules). */
function capabilityToolDescription(record) {
	const semantics = "（能力：在适用范围 " + (record.scope || "当前目录") + " 内执行入口命令 " + record.entry + " 的固定入口；" + (record.dryRunArg ? "默认追加预演参数 " + record.dryRunArg + "（只读不改）；" : "") + (record.writeConfirm ? "真实执行可能写远端/改状态：confirm=true 表示确认真实执行；" : "") + (record.doc ? "详细流程见 " + record.doc + "；" : "") + "返回 exitCode/stdout/stderr/durationMs。）";
	return record.description + (record.routeNote ? "。" + record.routeNote : "") + semantics + "\n固化能力（capability）路由规则：① 在能力适用范围（scope）内遇到高频事务（git 同步/提交/推送、构建、验证、测试、发布等）时，优先调用已固化能力（sm_cap_*，默认预演、写操作 confirm=true 确认真实执行），不要每次现敲命令；② 重复工作先沉淀经验：判断型、易变的流程用 memory_toolize register 产出/更新能力知识面（描述写「何时用」，正文写触发条件/步骤/关键坑/验证；模型用 sm_cap_doc 按需读取，不要用宿主 skill 工具加载能力），不要满足于一次性工作；确实需要固定入口命令时才固化能力（入口命令 + 文档 + 适用范围）；③ 能力执行连续失败、或文档与现状不符时，必须用 memory_toolize register 同名更新能力（version+1、changelog 记录原因），不要绕过它手敲命令；④ 用 memory_toolize refresh-builtin 刷新内置能力并查看差异报告与健康度（使用次数、成败分列、连续失败、文档/适用范围缺失、零使用），按信号决定更新还是停用；⑤ 职责边界（R55）：中枢只能只读检查——用 sm_cap_doc 读知识面判断是否适用，执行必须 memory_dispatch 派发到分支（sm_cap_* 在中枢被 HUB_CAPABILITY_EXEC_DENIED 拒绝）；分支才是执行者（默认预演，写操作 confirm=true）。";
}
function callerCwdOf(agent) {
	const record = agent;
	const candidates = [
		record?.session?.header?.cwd,
		record?.session?.cwd,
		record?.cwd
	];
	for (const candidate of candidates) if (typeof candidate === "string" && candidate.trim().length > 0) return candidate;
}
function callerCwd(exec) {
	return callerCwdOf(exec.agent);
}
/** The single model-visible tool of one capability (fixed entry, dry_run/confirm only). */
function capabilityToolDef(store, record, rowId, workspaceKey) {
	return {
		name: capabilityToolName(record.name),
		description: capabilityToolDescription(record),
		parameters: {
			dry_run: {
				type: "boolean",
				description: "true=强制预演；缺省时若能力定义了预演参数则自动预演"
			},
			confirm: {
				type: "boolean",
				description: "真实执行写操作能力（writeConfirm）时的二次确认，必须为 true"
			}
		},
		output: {
			schema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: [
							"completed",
							"failed",
							"needs-confirm"
						],
						required: true
					},
					exitCode: { type: "integer" },
					stdout: { type: "string" },
					stderr: { type: "string" },
					durationMs: { type: "integer" },
					dryRun: { type: "boolean" },
					command: { type: "string" },
					summary: {
						type: "string",
						required: true
					}
				},
				additionalProperties: false
			},
			render: (_args, value) => {
				const v = value;
				return [{
					type: "text",
					text: (v.status === "needs-confirm" ? "需要确认：" : "") + String(v.summary ?? "")
				}];
			}
		},
		async execute(args, exec) {
			const parsed = readCapabilityRow(store.toolMemory.get(rowId), rowId);
			if (!parsed || !isExecutable(parsed.record)) return {
				status: "failed",
				stdout: "",
				stderr: "",
				durationMs: 0,
				dryRun: false,
				command: "",
				summary: "能力不存在或已停用。"
			};
			const recordNow = parsed.record;
			const effectiveWs = (parsed.row.workspaceKey && parsed.row.workspaceKey !== "unknown" ? parsed.row.workspaceKey : void 0) ?? (workspaceKey && workspaceKey !== "unknown" ? workspaceKey : void 0);
			const hasBoundWorkspace = Boolean(effectiveWs || recordNow.scope && recordNow.scope.trim());
			const cwd = callerCwd(exec);
			if (exec.agent && !cwd && hasBoundWorkspace) return {
				status: "failed",
				stdout: "",
				stderr: "",
				durationMs: 0,
				dryRun: false,
				command: recordNow.entry,
				summary: "无法确定当前会话工作区，拒绝执行工作区限定能力（工作区隔离）。"
			};
			if (cwd && recordNow.scope && !scopeContains(recordNow.scope, cwd)) return {
				status: "failed",
				stdout: "",
				stderr: "",
				durationMs: 0,
				dryRun: false,
				command: recordNow.entry,
				summary: "当前目录不在能力适用范围 " + recordNow.scope + " 内：不执行（scope 外拒绝）。"
			};
			if (cwd && hasBoundWorkspace && !capabilityAppliesToWorkspace(recordNow, workspaceKeyOf(cwd), effectiveWs)) return {
				status: "failed",
				stdout: "",
				stderr: "",
				durationMs: 0,
				dryRun: false,
				command: recordNow.entry,
				summary: "该能力适用于其他工作区：不执行（工作区隔离）。"
			};
			const result = runCapability(recordNow, {
				...typeof args.dry_run === "boolean" ? { dryRun: args.dry_run } : {},
				...typeof args.dryRun === "boolean" ? { dryRun: args.dryRun } : {},
				...typeof args.confirm === "boolean" ? { confirm: args.confirm } : {}
			});
			if (result.status !== "needs-confirm") await bumpCapabilityRun(store, rowId, result);
			if (result.status === "failed") {
				const failures = readCapabilityRow(store.toolMemory.get(rowId), rowId)?.record.consecutiveFailures ?? 0;
				if (failures >= 2) return {
					...result,
					summary: result.summary + "\n连续失败 " + failures + " 次：请更新本能力的事实块/文档（version+1、changelog 记录原因），不要绕过闸门。"
				};
			}
			return result;
		}
	};
}
/** R55: a hub never SEES the execution surface (`sm_cap_*`) in its tool list. */
function capabilityVisibleToCaller(store, context) {
	const agent = context?.agent;
	if (!agent) return true;
	try {
		return resolveRole(store, agent).role !== "hub";
	} catch {
		return true;
	}
}
/** Registration-side visibility gate (same semantics as execute). */
function capabilityWhenGate(record, rowWorkspaceKey) {
	return (context) => {
		try {
			const agent = context?.agent;
			if (!agent) return true;
			const cwd = callerCwdOf(agent);
			const effectiveWs = rowWorkspaceKey && rowWorkspaceKey !== "unknown" ? rowWorkspaceKey : void 0;
			const hasBoundWorkspace = Boolean(effectiveWs || record.scope && record.scope.trim());
			if (!cwd) return !hasBoundWorkspace;
			if (record.scope && !scopeContains(record.scope, cwd)) return false;
			return capabilityAppliesToWorkspace(record, workspaceKeyOf(cwd), effectiveWs);
		} catch {
			return false;
		}
	};
}
/** Record one actual execution (needs-confirm does not count). */
async function bumpCapabilityRun(store, id, result) {
	const parsed = readCapabilityRow(store.toolMemory.get(id), id);
	if (!parsed) return;
	const record = parsed.record;
	const succeeded = result.status === "completed";
	const next = {
		...record,
		runCount: record.runCount + 1,
		successCount: succeeded ? record.successCount + 1 : record.successCount,
		failCount: succeeded ? record.failCount : record.failCount + 1,
		consecutiveFailures: succeeded ? 0 : record.consecutiveFailures + 1,
		lastUsedAt: Date.now(),
		lastStatus: succeeded ? "completed" : "failed",
		lastDryRun: result.dryRun,
		...typeof result.exitCode === "number" ? { lastExitCode: result.exitCode } : {},
		...result.summary ? { lastSummary: result.summary.slice(0, 200) } : {}
	};
	try {
		await saveCapabilityRecord(store, next, {
			id,
			workspaceKey: parsed.row.workspaceKey,
			createdAt: parsed.row.createdAt
		});
	} catch {}
}
/** Record one model-side skill load (knowledge face). */
async function bumpCapabilityLoad(store, callerWorkspaceKey, skillName) {
	for (const entry of capabilityRows(store)) {
		if (entry.record.kind === "proposal") continue;
		if (capabilitySkillName(entry.record.name) !== skillName) continue;
		if (callerWorkspaceKey && entry.row.workspaceKey && callerWorkspaceKey !== entry.row.workspaceKey) continue;
		const next = {
			...entry.record,
			loadCount: entry.record.loadCount + 1
		};
		try {
			await saveCapabilityRecord(store, next, {
				id: entry.id,
				workspaceKey: entry.row.workspaceKey,
				createdAt: entry.row.createdAt
			});
			return true;
		} catch {
			return false;
		}
	}
	return false;
}
function capabilityHealthOf(store, workspaceKey) {
	const out = [];
	for (const entry of capabilityRows(store, workspaceKey)) {
		if (entry.record.kind === "proposal") continue;
		const health = reconcileCapabilityHealth(entry.record);
		const record = health.record;
		if (record.kind === "proposal") continue;
		const builtin = BUILTIN_CAPABILITIES.find((candidate) => capabilityLogicalName(candidate.name) === record.name);
		const scopeMissing = Boolean(record.scope && !existsSync(record.scope));
		const docMissing = Boolean(record.doc && record.scope && !scopeMissing && !existsSync(join(record.scope, record.doc)));
		const notes = [];
		if (record.consecutiveFailures >= 2) notes.push("连续失败 " + record.consecutiveFailures + " 次：更新能力定义/事实块/文档（version+1、changelog 记录原因），不要绕过");
		if (record.runCount > 0 && record.successCount === 0 && record.failCount > 0) notes.push("从未成功执行过：入口命令或适用范围需要修订");
		if (scopeMissing) notes.push("适用范围目录不存在：" + record.scope);
		if (docMissing) notes.push("文档缺失：" + record.doc);
		if (record.runCount === 0 && record.loadCount === 0) notes.push("零使用/零加载：确认路由描述是否说清何时用它");
		if (record.loadCount > 0 && record.runCount === 0) notes.push("有加载无执行：检查知识面是否说清执行面入口");
		if (record.kind === "capability" && !liveCapabilityToolNames.has(capabilityToolName(record.name))) notes.push("执行面未注册（重启或 refresh-builtin 后生效）");
		if (record.entryDraft && !record.entryVerified) notes.push("入口草稿未验证：人工在面板点「启用执行」后才会 runnable=true");
		if (health.changed) notes.push("历史统计已校正（R54：runCount=success+fail，lastStatus 与最近结果一致）");
		const builtinSeen = record.builtinVersion;
		if (builtin && (builtinSeen !== void 0 ? builtinSeen < builtin.version : record.version < builtin.version)) notes.push("现场版本旧于内置 v" + builtin.version + "：memory_toolize refresh-builtin 可升级");
		if (builtin && builtinSeen === void 0 && record.version > builtin.version) notes.push("现场版本新于内置 v" + builtin.version + "（本地维护中）");
		const successRate = record.runCount > 0 ? record.successCount / record.runCount : 0;
		const loadsToRuns = record.loadCount > 0 ? record.runCount / record.loadCount : 0;
		out.push({
			id: entry.id,
			name: record.name,
			...record.title ? { title: record.title } : {},
			kind: record.kind,
			entry: record.entry,
			...record.entryDraft ? { entryDraft: record.entryDraft } : {},
			entryVerified: record.entryVerified,
			...record.doc ? { doc: record.doc } : {},
			...record.scope ? { scope: record.scope } : {},
			status: entry.row.status,
			enabled: record.enabled !== false,
			live: liveCapabilityToolNames.has(capabilityToolName(record.name)),
			builtin: Boolean(builtin),
			...builtin ? { builtinVersion: builtin.version } : {},
			version: record.version,
			loadCount: record.loadCount,
			runCount: record.runCount,
			loadsToRuns,
			successRate,
			successCount: record.successCount,
			failCount: record.failCount,
			consecutiveFailures: record.consecutiveFailures,
			...record.lastUsedAt !== void 0 ? { lastUsedAt: record.lastUsedAt } : {},
			...record.lastStatus ? { lastStatus: record.lastStatus } : {},
			...record.lastDryRun !== void 0 ? { lastDryRun: record.lastDryRun } : {},
			...record.lastSummary ? { lastSummary: record.lastSummary } : {},
			...record.skillPath ? { skillPath: record.skillPath } : {},
			...record.bodyHash ? { bodyHash: record.bodyHash } : {},
			...record.factsHash ? { factsHash: record.factsHash } : {},
			docMissing,
			scopeMissing,
			notes
		});
	}
	return out;
}
function specificQueryTokens(query) {
	const out = /* @__PURE__ */ new Set();
	for (const token of tokenize(String(query ?? ""))) if (!isGenericTerm(token)) out.add(token);
	return out;
}
/** P0-2: capability relevance by query, never alphabetical order. */
function capabilityIndexRelevance(row, query) {
	const tokens = specificQueryTokens(query);
	if (tokens.size === 0) return 0;
	const titleBag = new Set(tokenize(row.title ?? ""));
	const nameBag = new Set(tokenize((row.name ?? "").replace(/[-_]/g, " ")));
	const descBag = new Set(tokenize(row.description ?? ""));
	const scopeBag = new Set(tokenize(row.scope ?? ""));
	let score = 0;
	for (const token of tokens) if (titleBag.has(token)) score += 4;
	else if (nameBag.has(token)) score += 3;
	else if (scopeBag.has(token)) score += 2;
	else if (descBag.has(token)) score += 1;
	return score;
}
/**
* P0-2 / Q11: sort by query relevance, then executable-first and recent use.
*/
function sortCapabilityIndexRows(rows, query) {
	const tokens = specificQueryTokens(query);
	return [...rows].sort((left, right) => {
		const leftScore = capabilityIndexRelevance(left, query);
		const rightScore = capabilityIndexRelevance(right, query);
		if (leftScore !== rightScore) return rightScore - leftScore;
		const executable = (row) => row.entry && row.runnable !== false ? 1 : 0;
		if (executable(left) !== executable(right)) return executable(right) - executable(left);
		const usage = (row) => (row.runCount ?? 0) * 2 + (row.loadCount ?? 0);
		if (usage(left) !== usage(right)) return usage(right) - usage(left);
		if (tokens.size === 0) return left.name.localeCompare(right.name);
		return left.name.localeCompare(right.name);
	});
}
/** R54: the index line's「何时用」sentence prefers the human TITLE. */
function capabilityIndexHint(row) {
	const title = String(row.title ?? "").trim();
	const name = String(row.name ?? "").trim();
	const supplied = String(row.whenToUse ?? "").replace(/\s+/g, " ").trim();
	if (title && title !== name) {
		if (supplied && supplied.includes(title)) return supplied;
		const scope = String(row.scope ?? "").trim();
		return scope ? "在 " + scope + " 内遇到「" + title + "」类任务时加载。" : "遇到「" + title + "」类任务时加载。";
	}
	return supplied || String(row.description ?? "").replace(/\s+/g, " ").trim();
}
/** 徽标：可执行 / 仅知识 / 入口待验证。 */
function capabilityIndexBadge(row) {
	if (row.entryDraft && !row.entryVerified) return "入口待验证";
	if (row.entry && row.runnable !== false) return "可执行";
	return "仅知识";
}
/**
* R52: the compact capability index injected into hub/branch sessions.
*/
function renderCapabilityIndex(rows, options = {}) {
	const maxItems = Math.max(1, Math.min(options.maxItems ?? 8, 8));
	const budget = Math.max(160, options.budget ?? 1600);
	const eligible = sortCapabilityIndexRows(rows.filter((row) => row.enabled !== false && row.status !== "retired" && row.kind !== "proposal"), options.query);
	if (eligible.length === 0) return {
		text: "",
		included: 0,
		omitted: 0,
		truncated: false
	};
	const header = injectionTitle("capability") + "（仅中枢/分支会话注入；正文按需读取）";
	const footer = "正文用 sm_cap_doc 加载：sm_cap_doc { name: \"<能力名>\" }；中枢只读，执行需派发分支；第三方 skill 仍走宿主 skill 目录。";
	const lines = eligible.map((row) => {
		const hint = capabilityIndexHint(row);
		const clipped = clipAtBoundary(hint, 80) || hint.slice(0, 80);
		return "- " + row.name + " [" + capabilityIndexBadge(row) + "]：" + clipped;
	});
	let kept = lines.slice(0, maxItems);
	let omitted = lines.length - kept.length;
	const build = () => [
		header,
		...kept,
		...omitted > 0 ? ["… 省略 " + omitted + " 条（sm_cap_doc 可逐个读取）"] : [],
		footer
	].join("\n");
	while (kept.length > 0 && charCount(build()) > budget) {
		kept = kept.slice(0, -1);
		omitted += 1;
	}
	const text = build();
	if (kept.length === 0 && charCount(text) > budget) return {
		text: clipAtBoundary(header + "…（预算不足，正文用 sm_cap_doc 读取）", budget),
		included: 0,
		omitted: lines.length,
		truncated: true
	};
	return {
		text,
		included: kept.length,
		omitted,
		truncated: omitted > 0
	};
}
/** Derive the "when to use" sentence for one capability. */
function capabilityWhenToUse(record) {
	if (record.scope) return "在 " + record.scope + " 内遇到「" + record.title + "」类任务时加载。";
	return record.description;
}
/** Extract one `## <section>` block from a capability body. */
function extractCapabilitySection(body, section) {
	const wanted = String(section ?? "").trim().replace(/^#+\s*/, "").toLowerCase();
	if (!wanted) return void 0;
	const lines = String(body ?? "").split(/\r?\n/);
	const headings = [];
	let start = -1;
	for (let index = 0; index < lines.length; index += 1) {
		const match = /^##\s+(.+?)\s*$/.exec(lines[index] ?? "");
		if (!match) continue;
		headings.push(match[1]);
		if (start < 0 && match[1].toLowerCase() === wanted) start = index;
	}
	if (start < 0) return {
		text: "",
		headings
	};
	let end = lines.length;
	for (let index = start + 1; index < lines.length; index += 1) if (/^##\s+/.test(lines[index] ?? "")) {
		end = index;
		break;
	}
	return {
		text: lines.slice(start, end).join("\n").trim(),
		headings
	};
}
/**
* R52: load one capability knowledge body on demand (the `sm_cap_doc` tool's
* single source of truth).
*/
async function loadCapabilityDoc(store, workspaceKey, rawName, section) {
	const raw = String(rawName ?? "").trim();
	if (!raw) return {
		status: "error",
		message: "缺少能力名。"
	};
	const logical = capabilityLogicalName(raw);
	const rows = capabilityRows(store, workspaceKey);
	const entry = rows.find((row) => row.record.name === logical) ?? rows.find((row) => capabilityToolName(row.record.name) === raw) ?? rows.find((row) => capabilitySkillName(row.record.name) === raw);
	if (!entry) {
		if (workspaceKey !== void 0) {
			const other = capabilityRows(store).find((row) => row.record.name === logical || capabilityToolName(row.record.name) === raw || capabilitySkillName(row.record.name) === raw);
			if (other) return {
				status: "error",
				message: "能力「" + raw + "」属于其他工作区（" + (other.row.workspaceKey || other.record.scope || "其他目录") + "），当前工作区不可读取（工作区隔离）。"
			};
		}
		return {
			status: "error",
			message: "能力不存在：" + raw + "（可在「固化能力」面板查看可用能力）。"
		};
	}
	const record = entry.record;
	if (record.kind === "proposal") return {
		status: "error",
		message: "能力「" + record.name + "」还是待接受提案，尚未生成知识面。"
	};
	if (record.enabled === false || entry.row.status === "retired") return {
		status: "error",
		message: "能力「" + record.name + "」已停用：不加载知识面。"
	};
	if (record.kind === "capability" && record.runnable === false) return {
		status: "error",
		message: "能力「" + record.name + "」的执行面尚未启用（入口待验证）：先人工启用执行。"
	};
	const path = String(record.skillPath ?? "").trim();
	if (!path || !existsSync(path)) return {
		status: "error",
		message: "能力「" + record.name + "」的知识面文件缺失：" + (path || "（未生成）") + "；在面板保存正文可重建。"
	};
	let parsed;
	try {
		parsed = parseSkillMarkdown(readFileSync(path, "utf8"), capabilitySkillName(record.name));
	} catch {
		parsed = void 0;
	}
	if (!parsed) return {
		status: "error",
		message: "能力「" + record.name + "」的知识面文件解析失败：" + path
	};
	const fullBody = parsed.body;
	let body = fullBody;
	let headings;
	if (section !== void 0 && String(section).trim() !== "") {
		const found = extractCapabilitySection(fullBody, section);
		if (!found) {
			headings = extractCapabilitySection(fullBody, "__none__")?.headings ?? [];
			return {
				status: "error",
				message: "知识面没有小节「" + String(section).trim() + "」；可用小节：" + (headings.join("、") || "（无二级标题）"),
				headings
			};
		}
		if (!found.text) {
			headings = found.headings;
			return {
				status: "error",
				message: "知识面没有小节「" + String(section).trim() + "」；可用小节：" + (found.headings.join("、") || "（无二级标题）"),
				headings: found.headings
			};
		}
		body = found.text;
		headings = found.headings;
	}
	const next = {
		...record,
		loadCount: record.loadCount + 1
	};
	try {
		await saveCapabilityRecord(store, next, {
			id: entry.id,
			workspaceKey: entry.row.workspaceKey,
			createdAt: entry.row.createdAt
		});
	} catch {}
	return {
		status: "ok",
		message: "已加载能力「" + record.name + "」的知识面（sm_cap_doc）。",
		name: record.name,
		title: record.title,
		body,
		factsBlock: splitFactsBlock(fullBody).facts,
		entry: record.entry,
		scope: record.scope,
		dryRunArg: record.dryRunArg,
		writeConfirm: Boolean(record.writeConfirm),
		whenToUse: capabilityWhenToUse(record),
		...headings ? { headings } : {},
		loadCount: next.loadCount
	};
}
/** R52: current knowledge-face body (frontmatter stripped) for the panel editor. */
function capabilityBodyOf(record) {
	const path = String(record.skillPath ?? "").trim();
	if (!path || !existsSync(path)) return "";
	try {
		return parseSkillMarkdown(readFileSync(path, "utf8"), capabilitySkillName(record.name))?.body ?? "";
	} catch {
		return "";
	}
}
// src/capability/proposals.ts
/**
* Auto knowledge proposals and high-confidence entry draft evaluation.
* @module supermemory/capability/proposals
*/
function pendingProposalsOf(store, workspaceKey) {
	return capabilityRows(store).filter((entry) => entry.record.kind === "proposal" && entry.record.proposalStatus === "pending" && (!workspaceKey || !entry.row.workspaceKey || entry.row.workspaceKey === workspaceKey));
}
/** Create/update one pending proposal. Pending proposals never consume the 8-skill cap. */
async function createProposal(store, input) {
	const now = input.now ?? Date.now();
	const logical = capabilityLogicalName(input.name);
	if (!isValidCapabilityName(logical)) return {
		status: "rejected",
		name: logical,
		message: "提案名称不合法：" + logical
	};
	const existing = capabilityRows(store).find((entry) => entry.record.kind === "proposal" && entry.record.name === logical && (entry.row.workspaceKey ?? "") === (input.workspaceKey ?? ""));
	const record = normalizeCapabilityRecord({
		schema: CAPABILITY_SCHEMA,
		name: logical,
		kind: "proposal",
		title: input.title,
		description: input.description,
		entry: "",
		entryDraft: input.entryDraft ?? "",
		entryVerified: false,
		runnable: false,
		scope: input.scope ?? "",
		source: input.source ?? "auto",
		taskKey: input.taskKey ?? "",
		version: 1,
		updatedAt: now,
		changelog: ["自动知识草稿（待接受）"],
		draftBody: input.body,
		facts: input.facts ?? {},
		proposalStatus: "pending",
		expiresAt: now + PROPOSAL_TTL_MS
	});
	record.kind = "proposal";
	if (existing) {
		await saveCapabilityRecord(store, {
			...record,
			version: existing.record.version,
			changelog: existing.record.changelog
		}, {
			id: existing.id,
			workspaceKey: input.workspaceKey,
			createdAt: existing.row.createdAt
		});
		return {
			status: "updated",
			id: existing.id,
			name: logical,
			message: "已刷新待接受的知识草稿。"
		};
	}
	if (pendingProposalsOf(store, input.workspaceKey).length >= 20) return {
		status: "rejected",
		name: logical,
		message: "待处理提案已达上限 20 条：先接受/拒绝或清空。"
	};
	return {
		status: "created",
		id: await saveCapabilityRecord(store, record, { workspaceKey: input.workspaceKey }),
		name: logical,
		message: "已写入待接受提案（知识草稿，无执行面）。"
	};
}
/** Accept a pending proposal -> a real capability (knowledge only, or entryDraft pending verification). */
async function acceptProposal(_ctx, store, id, options = {}) {
	const proposal = readCapabilityRow(store.toolMemory.get(id), id);
	if (!proposal || proposal.record.kind !== "proposal") return {
		status: "error",
		message: "提案不存在。"
	};
	if (proposal.record.proposalStatus !== "pending") return {
		status: "error",
		message: "提案已处理（不是待接受状态）。"
	};
	const workspaceKey = proposal.row.workspaceKey ?? "unknown";
	let root = options.root;
	if (!root && workspaceKey !== "unknown") try {
		root = resolveCapabilityRoot(workspaceKey).root;
	} catch {
		root = void 0;
	}
	if (root) {
		if (capabilityRows(store).filter((entry) => entry.record.source === "auto" && entry.record.kind !== "proposal" && Boolean(entry.record.skillPath) && resolve(entry.record.skillPath).toLowerCase().startsWith(resolve(root).toLowerCase())).length >= 8) return {
			status: "error",
			message: "该 skills 根自动生成上限 8 个已满：先停用/删除一个再接受。"
		};
	}
	const now = options.now ?? Date.now();
	const record = proposal.record;
	const kind = record.entryDraft ? "capability" : "knowledge";
	const capId = await saveCapabilityRecord(store, {
		...record,
		kind,
		version: 1,
		updatedAt: now,
		changelog: ["接受自动提案（" + (record.entryDraft ? "入口草稿待人工验证" : "仅知识") + "）", ...record.changelog].slice(0, 20),
		proposalStatus: "accepted",
		entry: "",
		entryVerified: false,
		runnable: false,
		enabled: true,
		source: record.source === "manual" ? "manual" : "auto"
	}, { workspaceKey });
	const entry = readCapabilityRow(store.toolMemory.get(capId), capId);
	let synced = entry;
	if (root) {
		try {
			await syncCapabilitySkill(store, entry, root, {
				draftBody: record.draftBody,
				now,
				changelog: "接受自动提案：生成知识面"
			});
		} catch {}
		synced = readCapabilityRow(store.toolMemory.get(capId), capId);
	}
	await saveCapabilityRecord(store, {
		...record,
		proposalStatus: "accepted",
		acceptedId: capId
	}, {
		id,
		workspaceKey,
		createdAt: proposal.row.createdAt
	});
	return {
		status: "ok",
		message: "已接受提案：创建" + (kind === "capability" ? "可执行能力（入口草稿待人工「启用执行」）" : "仅知识能力") + " " + synced.record.name + "。",
		id: capId,
		name: synced.record.name,
		entryDraft: kind === "capability"
	};
}
async function declineProposal(store, id) {
	const proposal = readCapabilityRow(store.toolMemory.get(id), id);
	if (!proposal || proposal.record.kind !== "proposal") return {
		status: "error",
		message: "提案不存在。"
	};
	const record = {
		...proposal.record,
		proposalStatus: "declined",
		updatedAt: Date.now()
	};
	await saveCapabilityRecord(store, record, {
		id,
		workspaceKey: proposal.row.workspaceKey,
		createdAt: proposal.row.createdAt
	});
	return {
		status: "ok",
		message: "已拒绝提案 " + record.name + "。"
	};
}
/** Expire stale pending proposals (30 days). Idempotent. */
async function expireProposals(store, now = Date.now()) {
	let expired = 0;
	for (const entry of capabilityRows(store)) {
		if (entry.record.kind !== "proposal" || entry.record.proposalStatus !== "pending") continue;
		if (entry.record.expiresAt !== void 0 && entry.record.expiresAt >= now) continue;
		await saveCapabilityRecord(store, {
			...entry.record,
			proposalStatus: "declined",
			updatedAt: now,
			changelog: ["提案超 30 天未处理：自动过期", ...entry.record.changelog].slice(0, 20)
		}, {
			id: entry.id,
			workspaceKey: entry.row.workspaceKey,
			createdAt: entry.row.createdAt
		});
		expired += 1;
	}
	return expired;
}
/** Collapse whitespace and strip the dry-run suffix so samples group together. */
function normalizeCommand(command) {
	let value = String(command ?? "").replace(/\s+/g, " ").trim();
	let dryRunArg;
	const match = /\s(--dry-run|--preview|-n)$/.exec(value);
	if (match) {
		dryRunArg = match[1];
		value = value.slice(0, match.index).trim();
	}
	value = value.replace(/^pnpm\s+run\s+/, "pnpm ").replace(/^npm\s+run\s+/, "npm run ");
	return {
		command: value,
		...dryRunArg ? { dryRunArg } : {}
	};
}
function isInteractive(command) {
	if (/(^|\s)-[a-z]*i[a-z]*(\s|$)/.test(command)) return true;
	if (/\b(vim?|nvim|nano|notepad|code|emacs)\b/.test(command)) return true;
	if (/(^|\s)(read|select|pause)(\s|$)/.test(command)) return true;
	if (/set\s+\/p/i.test(command)) return true;
	if (/[<>]/.test(command)) return true;
	return false;
}
function hasPlaceholderOrTemp(command) {
	if (/[{}]/.test(command)) return true;
	if (/\$\{/.test(command)) return true;
	if (/(^|[\s/"'])(\/tmp|%temp%|\$tmp|c:\\users\\[^\\]+\\appdata\\local\\temp)/i.test(command)) return true;
	if (/\.tmp\b|\.temp\b|mkdtemp/i.test(command)) return true;
	return false;
}
function allowedCommandFamily(command, scriptNames) {
	if (/^pnpm\s+git:sync(\s|$)/.test(command)) return true;
	const script = /^(?:pnpm|npm)(?:\s+run)?\s+([a-zA-Z0-9:_.-]+)(?:\s|$)/.exec(command);
	if (script) return scriptNames.includes(script[1]);
	if (/^(?:node\s+)?(?:\.\/)?scripts\/[A-Za-z0-9._-]+\.(?:mjs|cjs|js|sh)(?:\s|$)/.test(command)) return true;
	if (/^bash\s+(?:\.\/)?scripts\/[A-Za-z0-9._-]+\.sh(?:\s|$)/.test(command)) return true;
	return false;
}
function readScriptNames(scope) {
	if (!scope) return [];
	try {
		const pkg = JSON.parse(readFileSync(join(scope, "package.json"), "utf8"));
		return Object.keys(pkg.scripts ?? {});
	} catch {
		return [];
	}
}
/** Decide whether the samples justify one auto-drafted entry command. */
function highConfidenceEntryDraft(samples, options = {}) {
	const scope = options.scope ? resolve(options.scope) : void 0;
	if (scope && options.workspaceRoot && resolve(options.workspaceRoot).toLowerCase() !== scope.toLowerCase()) return {
		status: "none",
		reason: "scope 不是仓库根（" + scope + " ≠ " + resolve(options.workspaceRoot) + "）"
	};
	const scriptNames = options.scriptNames ?? readScriptNames(scope);
	const stats = /* @__PURE__ */ new Map();
	for (const [index, sample] of samples.entries()) {
		if (sample.ok !== true) continue;
		const session = sample.sessionId ?? "sample-" + index;
		for (const arg of sample.args) {
			const raw = typeof arg.command === "string" ? arg.command : "";
			if (!raw) continue;
			const normalized = normalizeCommand(raw);
			const bucket = stats.get(normalized.command) ?? {
				samples: 0,
				sessions: /* @__PURE__ */ new Set(),
				...normalized.dryRunArg ? { dryRunArg: normalized.dryRunArg } : {}
			};
			bucket.samples += 1;
			bucket.sessions.add(session);
			if (normalized.dryRunArg && !bucket.dryRunArg) bucket.dryRunArg = normalized.dryRunArg;
			stats.set(normalized.command, bucket);
		}
	}
	const candidates = [...stats.entries()].filter(([command, bucket]) => bucket.samples >= 3 && bucket.sessions.size >= 2 && allowedCommandFamily(command, scriptNames) && !isInteractive(command) && !hasPlaceholderOrTemp(command)).sort((left, right) => right[1].samples - left[1].samples);
	if (candidates.length === 0) return {
		status: "none",
		reason: "没有满足高置信条件的命令（≥3 样本、≥2 会话、全部 exit 0、非交互、允许的命令家族、无占位符/临时路径）"
	};
	const [command, bucket] = candidates[0];
	const readOnly = /(?:^|\s)(typecheck|smoke|test|lint|check|status|log|diff|verify)(?:\s|$)/.test(command);
	return {
		status: "ok",
		reason: "高置信候选：" + bucket.samples + " 个样本、" + bucket.sessions.size + " 个会话、全部 exit 0；命令家族在允许列表",
		entry: command,
		...bucket.dryRunArg ? { dryRunArg: bucket.dryRunArg } : {},
		writeConfirm: !readOnly,
		samples: bucket.samples,
		sessions: bucket.sessions.size
	};
}
// src/capability.ts
/**
* Unified capability (R50 / R52 / R54 / R55): public facade + lifecycle mutations.
*
* Subdomain layout under `src/capability/`:
* - `records.ts`   — schema, naming, workspace/scope predicates, store CRUD
* - `migration.ts` — lazy migration, doc move, version monotonicity, health reconcile
* - `index-doc.ts` — pre-step compact index card & `sm_cap_doc` on-demand loader
* - `executor.ts`  — execution engine, tool def, visibility gates, counters & health
* - `proposals.ts` — pending knowledge proposals & high-confidence entry draft
*
* @module supermemory/capability
*/
var capability_exports = /* @__PURE__ */ __exportAll({
	acceptProposal: () => acceptProposal,
	bumpCapabilityLoad: () => bumpCapabilityLoad,
	callerCwdOf: () => callerCwdOf,
	capabilityHealthOf: () => capabilityHealthOf,
	capabilityLogicalName: () => capabilityLogicalName,
	capabilityRows: () => capabilityRows,
	capabilityToolName: () => capabilityToolName,
	declineProposal: () => declineProposal,
	isShellUnit: () => isShellUnit,
	liveCapabilityNames: () => liveCapabilityNames,
	loadCapabilityDoc: () => loadCapabilityDoc,
	mergeBuiltinCapabilities: () => mergeBuiltinCapabilities,
	pendingProposalsOf: () => pendingProposalsOf,
	rebuildCapabilities: () => rebuildCapabilities,
	registerCapability: () => registerCapability,
	registerCapabilityTool: () => registerCapabilityTool,
	setCapabilityEnabled: () => setCapabilityEnabled
});
const scopedCapabilityHosts = /* @__PURE__ */ new WeakMap();
function getScopedCapabilityHost(toolsService) {
	const existing = scopedCapabilityHosts.get(toolsService);
	if (existing) return existing;
	const entries = /* @__PURE__ */ new Map();
	const visibleFor = (scope) => {
		const out = [];
		const seenNames = /* @__PURE__ */ new Set();
		for (const item of entries.values()) {
			if (scope !== void 0 && !item.gate({ agent: scope })) continue;
			if (seenNames.has(item.toolName)) continue;
			seenNames.add(item.toolName);
			out.push(item);
		}
		return out;
	};
	const source = {
		get(name, scope) {
			for (const item of entries.values()) {
				if (item.toolName !== name) continue;
				if (scope !== void 0 && !item.gate({ agent: scope })) continue;
				return item.definition;
			}
		},
		getAll(scope) {
			return visibleFor(scope).map((item) => item.definition);
		}
	};
	const host = {
		entries,
		source,
		sync() {
			if (host.includeDisposer) {
				try {
					host.includeDisposer();
				} catch {}
				host.includeDisposer = void 0;
			}
			if (entries.size > 0 && typeof toolsService.include === "function") host.includeDisposer = toolsService.include(source);
		}
	};
	scopedCapabilityHosts.set(toolsService, host);
	return host;
}
/** Register one capability tool; returns its disposer. Replaces a previous handle. */
async function registerCapabilityTool(ctx, store, entry, workspaceKey) {
	const toolName = capabilityToolName(entry.record.name);
	const effectiveWs = workspaceKey ?? entry.row.workspaceKey;
	disposeCapabilityTool(toolName, entry.id);
	const tools = await loadHostModule("@deepseek-ai/dsh-tools");
	const workspaceGate = capabilityWhenGate(entry.record, effectiveWs);
	const gate = (context) => capabilityVisibleToCaller(store, context) && workspaceGate(context);
	const definition = tools.defineTool(capabilityToolDef(store, entry.record, entry.id, effectiveWs));
	const toolsService = ctx.tools;
	if (toolsService && typeof toolsService.include === "function") {
		const host = getScopedCapabilityHost(toolsService);
		host.entries.set(entry.id, {
			rowId: entry.id,
			toolName,
			definition,
			gate
		});
		host.sync();
		const disposer = () => {
			if (host.entries.delete(entry.id)) host.sync();
		};
		trackLiveCapability(toolName, disposer, entry.id);
		return disposer;
	}
	disposeCapabilityTool(toolName);
	const disposer = ctx.tools.register(definition, { when: gate });
	trackLiveCapability(toolName, disposer, entry.id);
	return disposer;
}
function defaultCapabilityDeps() {
	return { register: registerCapabilityTool };
}
async function ensureSkillFor(store, entry, workspaceKey, options = {}) {
	if (!workspaceKey || workspaceKey === "unknown" || !isAbsolute(workspaceKey) || !existsSync(workspaceKey)) return entry;
	let root;
	try {
		root = resolveCapabilityRoot(workspaceKey).root;
	} catch {
		return entry;
	}
	try {
		await syncCapabilitySkill(store, entry, root, options);
	} catch {}
	return readCapabilityRow(store.toolMemory.get(entry.id), entry.id) ?? entry;
}
async function registerIfExecutable(ctx, store, entry, workspaceKey, deps) {
	if (!ctx) return;
	if (!isExecutable(entry.record)) {
		disposeCapabilityTool(capabilityToolName(entry.record.name), entry.id);
		return;
	}
	const toolsService = ctx.tools;
	if (!(typeof toolsService?.include === "function" || typeof toolsService?.register === "function")) return;
	try {
		await (deps ?? defaultCapabilityDeps()).register(ctx, store, entry, workspaceKey);
	} catch {}
}
/** Register one capability (manual path and builtin seed). */
async function registerCapability(ctx, store, input, workspaceKey, deps) {
	const built = buildCapabilityRecord(input);
	if (built.status === "error") return {
		status: "error",
		message: built.message
	};
	const record = built.record;
	const own = workspaceKey ?? (record.scope ? workspaceKeyOf(record.scope) : void 0);
	const existing = findCapabilityRow(store, {
		name: record.name,
		...own ? { workspaceKey: own } : {}
	});
	let id;
	let next;
	if (existing) {
		const changeLine = String(input.changelog ?? "").trim().slice(0, 200) || "更新能力定义（入口 " + (record.entry || "无") + (record.doc ? "，文档 " + record.doc : "") + "）";
		next = {
			...record,
			loadCount: existing.record.loadCount,
			runCount: existing.record.runCount,
			successCount: existing.record.successCount,
			failCount: existing.record.failCount,
			consecutiveFailures: existing.record.consecutiveFailures,
			...existing.record.lastUsedAt !== void 0 ? { lastUsedAt: existing.record.lastUsedAt } : {},
			...existing.record.lastStatus ? { lastStatus: existing.record.lastStatus } : {},
			...existing.record.lastDryRun !== void 0 ? { lastDryRun: existing.record.lastDryRun } : {},
			...existing.record.lastExitCode !== void 0 ? { lastExitCode: existing.record.lastExitCode } : {},
			...existing.record.lastSummary ? { lastSummary: existing.record.lastSummary } : {},
			version: existing.record.version + 1,
			updatedAt: Date.now(),
			changelog: [changeLine, ...existing.record.changelog].slice(0, 20)
		};
		id = await saveCapabilityRecord(store, next, {
			id: existing.id,
			workspaceKey: own ?? existing.row.workspaceKey,
			createdAt: existing.row.createdAt
		});
	} else {
		next = {
			...record,
			version: 1,
			updatedAt: Date.now(),
			changelog: [String(input.changelog ?? "").trim().slice(0, 200) || "注册能力（入口 " + (record.entry || "仅知识") + "）"]
		};
		id = await saveCapabilityRecord(store, next, { workspaceKey: own });
	}
	let entry = readCapabilityRow(store.toolMemory.get(id), id);
	entry = await ensureSkillFor(store, entry, own ?? entry.row.workspaceKey, {
		...input.body ? { draftBody: input.body } : {},
		...input.changelog ? { changelog: input.changelog } : {}
	});
	await registerIfExecutable(ctx, store, entry, own ?? entry.row.workspaceKey, deps);
	const toolName = capabilityToolName(entry.record.name);
	return {
		status: "ok",
		id,
		name: entry.record.name,
		tool: entry.record.kind === "capability" ? toolName : capabilitySkillName(entry.record.name),
		message: (existing ? "已更新能力 " : "已注册能力 ") + entry.record.name + "（v" + entry.record.version + "，" + (entry.record.entry ? "入口 " + entry.record.entry : "仅知识") + "；" + (entry.record.kind === "capability" ? "执行面工具 " + toolName : "无执行面") + "；知识面 " + (entry.record.skillPath || "待生成") + "）。"
	};
}
/** Enable/disable BOTH faces of one capability. */
async function setCapabilityEnabled(ctx, store, id, enabled) {
	const entry = readCapabilityRow(store.toolMemory.get(id), id);
	if (!entry) return {
		status: "error",
		message: "能力不存在。"
	};
	const next = {
		...entry.record,
		enabled,
		updatedAt: Date.now(),
		version: entry.record.version + 1,
		changelog: [(enabled ? "启用" : "停用") + "（知识面与执行面同时生效）", ...entry.record.changelog].slice(0, 20)
	};
	const row = rowOfRecord(next, entry.row.workspaceKey, entry.row.createdAt);
	row.status = enabled ? "active" : "retired";
	await store.toolMemory.update(id, () => row);
	if (next.skillPath) try {
		const { writeFileSync } = await import("node:fs");
		const text = readFileSync(next.skillPath, "utf8").replace(/disable-model-invocation: (true|false)/, "disable-model-invocation: " + String(!enabled));
		writeFileSync(next.skillPath, text, "utf8");
	} catch {}
	const updated = readCapabilityRow(store.toolMemory.get(id), id) ?? entry;
	if (enabled) await registerIfExecutable(ctx, store, updated, entry.row.workspaceKey);
	else disposeCapabilityTool(capabilityToolName(entry.record.name), entry.id);
	return {
		status: "ok",
		message: (enabled ? "已启用 " : "已停用 ") + entry.record.name + "（知识面与执行面已同步）。",
		name: entry.record.name
	};
}
/** Human gate for an auto-drafted entry: draft becomes the verified entry. */
async function enableCapabilityEntryDraft(ctx, store, id) {
	const entry = readCapabilityRow(store.toolMemory.get(id), id);
	if (!entry) return {
		status: "error",
		message: "能力不存在。"
	};
	if (!entry.record.entryDraft) return {
		status: "error",
		message: "该能力没有待启用的入口草稿。"
	};
	const row = rowOfRecord({
		...entry.record,
		kind: "capability",
		entry: entry.record.entryDraft,
		entryDraft: "",
		entryVerified: true,
		runnable: true,
		version: entry.record.version + 1,
		updatedAt: Date.now(),
		changelog: ["人工启用执行：入口草稿已确认为入口命令（entryVerified=true）", ...entry.record.changelog].slice(0, 20)
	}, entry.row.workspaceKey, entry.row.createdAt);
	await store.toolMemory.update(id, () => row);
	let updated = readCapabilityRow(store.toolMemory.get(id), id);
	updated = await ensureSkillFor(store, updated, entry.row.workspaceKey, { changelog: "人工启用执行（入口草稿已验证）" });
	await registerIfExecutable(ctx, store, updated, entry.row.workspaceKey);
	return {
		status: "ok",
		message: "已启用执行：" + updated.record.name + " → " + updated.record.entry + "。",
		name: updated.record.name
	};
}
/** Edit one capability definition (panel / memory_toolize). */
async function editCapability(ctx, store, id, patch) {
	const entry = readCapabilityRow(store.toolMemory.get(id), id);
	if (!entry) return {
		status: "error",
		message: "能力不存在。"
	};
	const record = { ...entry.record };
	if (patch.title !== void 0) record.title = String(patch.title).slice(0, 80);
	if (patch.tags !== void 0) record.tags = patch.tags.map((tag) => String(tag)).slice(0, 8);
	if (patch.description !== void 0) record.description = String(patch.description).slice(0, 500);
	if (patch.entry !== void 0) {
		record.entry = String(patch.entry).slice(0, 300);
		if (record.entry) {
			record.entryVerified = true;
			record.kind = "capability";
		}
		record.runnable = Boolean(record.entry);
	}
	if (patch.doc !== void 0) record.doc = String(patch.doc).slice(0, 300);
	if (patch.scope !== void 0) record.scope = String(patch.scope).slice(0, 300);
	if (patch.runnable !== void 0) record.runnable = Boolean(patch.runnable) && Boolean(record.entry);
	if (patch.dryRunArg !== void 0) record.dryRunArg = String(patch.dryRunArg).slice(0, 80);
	if (patch.writeConfirm !== void 0) record.writeConfirm = Boolean(patch.writeConfirm);
	if (patch.routeNote !== void 0) record.routeNote = String(patch.routeNote).slice(0, 500);
	if (patch.status !== void 0 && patch.status !== "active" && patch.status !== "retired") return {
		status: "error",
		message: "status 仅支持 active / retired。"
	};
	if (patch.enabled !== void 0) record.enabled = Boolean(patch.enabled);
	if (patch.status !== void 0) record.enabled = patch.status === "active";
	record.version = record.version + 1;
	record.updatedAt = Date.now();
	record.changelog = [String(patch.changelog ?? "").trim().slice(0, 200) || "更新能力定义", ...record.changelog].slice(0, 20);
	const row = rowOfRecord(record, entry.row.workspaceKey, entry.row.createdAt);
	await store.toolMemory.update(id, () => row);
	let updated = readCapabilityRow(store.toolMemory.get(id), id);
	updated = await ensureSkillFor(store, updated, entry.row.workspaceKey, {
		...patch.changelog ? { changelog: patch.changelog } : {},
		...patch.body ? { draftBody: patch.body } : {}
	});
	if (updated.record.enabled === false || !isExecutable(updated.record)) disposeCapabilityTool(capabilityToolName(updated.record.name), updated.id);
	else await registerIfExecutable(ctx, store, updated, entry.row.workspaceKey);
	return {
		status: "ok",
		message: "已更新能力 " + updated.record.name + "（v" + updated.record.version + "）。",
		id
	};
}
/** Edit the human prose of one capability's knowledge face (facts block preserved). */
async function updateCapabilitySkillBody(store, id, body) {
	const entry = readCapabilityRow(store.toolMemory.get(id), id);
	if (!entry) return {
		status: "error",
		message: "能力不存在。"
	};
	if (!entry.record.skillPath) return {
		status: "error",
		message: "该能力还没有知识面文件。"
	};
	try {
		const { writeFileSync } = await import("node:fs");
		const text = readFileSync(entry.record.skillPath, "utf8");
		const parsed = parseSkillMarkdown(text, capabilitySkillName(entry.record.name));
		if (!parsed) return {
			status: "error",
			message: "知识面文件解析失败，未修改。"
		};
		const endOfFrontmatter = text.indexOf(parsed.body);
		const frontmatter = endOfFrontmatter >= 0 ? text.slice(0, endOfFrontmatter) : "";
		const split = splitFactsBlock(parsed.body);
		const nextBody = (String(body).trim() + (split.hasBlock ? "\n\n" + split.facts : "")).trim();
		writeFileSync(entry.record.skillPath, frontmatter + nextBody + "\n", "utf8");
		await saveCapabilityRecord(store, {
			...entry.record,
			bodyHash: bodyHashOf(nextBody),
			version: entry.record.version + 1,
			updatedAt: Date.now(),
			changelog: ["人工编辑知识面正文（事实块保留）", ...entry.record.changelog].slice(0, 20)
		}, {
			id,
			workspaceKey: entry.row.workspaceKey,
			createdAt: entry.row.createdAt
		});
		return {
			status: "ok",
			message: "正文已保存（事实块保留）。"
		};
	} catch (error) {
		return {
			status: "error",
			message: "保存正文失败：" + String(error).slice(0, 160)
		};
	}
}
/** Delete one capability: archive its knowledge file (never hard-delete), unregister, drop row. */
async function deleteCapability(ctx, store, id) {
	const entry = readCapabilityRow(store.toolMemory.get(id), id);
	if (!entry) return {
		status: "error",
		message: "能力不存在。"
	};
	disposeCapabilityTool(capabilityToolName(entry.record.name), entry.id);
	let archivePath;
	if (entry.record.skillPath) {
		if (/\.md$/i.test(entry.record.skillPath)) archivePath = (await archiveCapabilityDoc(dirname(entry.record.skillPath), entry.record.name, { reason: "能力删除：知识面归档" }))?.archivePath;
		else {
			const root = dirname(dirname(entry.record.skillPath));
			archivePath = (await archiveCapabilitySkill(root, capabilitySkillName(entry.record.name), { reason: "能力删除：知识面归档" }))?.archivePath;
		}
	}
	await store.toolMemory.delete(id);
	return {
		status: "ok",
		message: "已删除能力 " + entry.record.name + (archivePath ? "（知识面已归档到 " + archivePath + "，可回滚）" : "") + "。",
		...archivePath ? { archivePath } : {}
	};
}
async function mergeBuiltinCapabilities(store, _options = {}) {
	const report = {
		seeded: [],
		upgraded: [],
		current: [],
		localNewer: [],
		changed: []
	};
	for (const builtin of BUILTIN_CAPABILITIES) {
		const target = capabilityLogicalName(builtin.name);
		const existing = capabilityRows(store).find((entry) => entry.record.name === target);
		if (!existing) {
			const { changelog: builtinChangelog, ...builtinBase } = builtin;
			const built = buildCapabilityRecord({
				...builtinBase,
				source: "builtin",
				...builtinChangelog?.[0] ? { changelog: builtinChangelog[0] } : {}
			});
			if (built.status === "error") continue;
			built.record.version = builtin.version;
			built.record.changelog = [...builtin.changelog ?? []];
			built.record.builtin = true;
			built.record.builtinVersion = builtin.version;
			built.record.entryVerified = true;
			built.record.source = "builtin";
			const id = await saveCapabilityRecord(store, built.record, { workspaceKey: builtin.scope ? workspaceKeyOf(builtin.scope) : void 0 });
			const entry = readCapabilityRow(store.toolMemory.get(id), id);
			const synced = await ensureSkillFor(store, entry, entry.row.workspaceKey, { changelog: "内置能力播种：生成知识面" });
			report.seeded.push(synced.record.name);
			report.changed.push(synced);
			continue;
		}
		const builtinSeen = existing.record.builtinVersion;
		if (!(existing.record.version < builtin.version || builtinSeen !== void 0 && builtinSeen < builtin.version)) {
			if (builtinSeen === void 0 && existing.record.version > builtin.version) report.localNewer.push(existing.record.name);
			else report.current.push(existing.record.name);
			continue;
		}
		const { changelog: upgradeChangelog, ...upgradeBase } = builtin;
		const built = buildCapabilityRecord({
			...upgradeBase,
			source: "builtin",
			...upgradeChangelog?.[0] ? { changelog: upgradeChangelog[0] } : {}
		});
		if (built.status === "error") continue;
		const next = {
			...existing.record,
			...built.record,
			loadCount: existing.record.loadCount,
			runCount: existing.record.runCount,
			successCount: existing.record.successCount,
			failCount: existing.record.failCount,
			consecutiveFailures: existing.record.consecutiveFailures,
			...existing.record.lastUsedAt !== void 0 ? { lastUsedAt: existing.record.lastUsedAt } : {},
			...existing.record.lastStatus ? { lastStatus: existing.record.lastStatus } : {},
			version: Math.max(existing.record.version, builtin.version),
			updatedAt: Date.now(),
			changelog: [...builtin.changelog ?? [], ...existing.record.changelog].slice(0, 20),
			builtin: true,
			builtinVersion: builtin.version,
			entryVerified: true
		};
		const previousScopeKey = existing.record.scope ? workspaceKeyOf(existing.record.scope) : void 0;
		const nextScopeKey = next.scope ? workspaceKeyOf(next.scope) : void 0;
		const workspaceKey = Boolean(existing.row.workspaceKey && previousScopeKey && existing.row.workspaceKey === previousScopeKey) && nextScopeKey ? nextScopeKey : existing.row.workspaceKey;
		await saveCapabilityRecord(store, next, {
			id: existing.id,
			workspaceKey,
			createdAt: existing.row.createdAt
		});
		const synced = await ensureSkillFor(store, readCapabilityRow(store.toolMemory.get(existing.id), existing.id), workspaceKey, { changelog: "内置能力升级：刷新知识面事实块" });
		report.upgraded.push(synced.record.name);
		report.changed.push(synced);
	}
	return report;
}
/** Boot/refresh rebuild: migrate, merge builtins, register every executable face. */
async function rebuildCapabilities(ctx, store, deps) {
	try {
		const migration = await migrateCapabilities(store, { ...deps?.logger ? { logger: deps.logger } : {} });
		if (migration.changed) deps?.logger?.info("supermemory: capability migration — caps " + migration.migratedCapabilities + ", knowledge " + migration.migratedKnowledge + ", retired sequences " + migration.retiredComposites + ", linked skills " + migration.linkedSkills + ", archived shells " + migration.archivedShells + ", retired shell units " + migration.retiredShellUnits + ", deduped knowledge " + migration.dedupedKnowledge);
	} catch (error) {
		deps?.logger?.warn?.("supermemory: capability migration failed: " + String(error).slice(0, 160));
	}
	try {
		const merged = await mergeBuiltinCapabilities(store, { ...deps?.logger ? { logger: deps.logger } : {} });
		if (merged.seeded.length > 0 || merged.upgraded.length > 0) deps?.logger?.info("supermemory: builtin capabilities — seeded " + merged.seeded.join(",") + "; upgraded " + merged.upgraded.join(","));
	} catch {}
	const seam = deps?.register ?? registerCapabilityTool;
	let registered = 0;
	for (const entry of capabilityRows(store)) {
		if (!isExecutable(entry.record)) {
			disposeCapabilityTool(capabilityToolName(entry.record.name), entry.id);
			continue;
		}
		try {
			await seam(ctx, store, entry, entry.row.workspaceKey);
			registered += 1;
		} catch {}
	}
	return registered;
}
export { resolveTopicName as $, readCapabilityRow as A, agentWorkspaceKey as B, syncCapabilitySkill as C, capabilityToolName as D, capabilitySkillName as E, TOPIC_ACTIVE_CARD_NOTE as F, fillTopicShapeOnCreate as G, recordHubSession as H, attachRoute as I, autoTopicCandidateItems as J, noteTopicSetActivated as K, renderCard as L, scopeContains as M, PLUGIN_REPO_ROOT as N, isExecutable as O, CAPABILITY_ROUTING_RULES as P, rerenderTopicCard as Q, createTopicTurnResolver as R, retireShellUnits as S, capabilityRows as T, resolveRole as U, backfillHubRecords as V, injectionSource as W, planTopicSets as X, normalizeTopicKey as Y, rankTopicSetsForRecall as Z, bumpCapabilityRun as _, registerCapability as a, liveCapabilityToolNames as b, acceptProposal as c, expireProposals as d, allocateSharedBudget as et, highConfidenceEntryDraft as f, sortCapabilityIndexRows as g, renderCapabilityIndex as h, enableCapabilityEntryDraft as i, shadowCompare as it, saveCapabilityRecord as j, isShellUnit as k, createProposal as l, capabilityIndexRelevance as m, deleteCapability as n, planRecall as nt, setCapabilityEnabled as o, capabilityBodyOf as p, DEFAULT_TOPIC_POLICY_MODE as q, editCapability as r, renderDiagnosticLine as rt, updateCapabilitySkillBody as s, capability_exports as t, createRerankCache as tt, declineProposal as u, callerCwdOf as v, capabilityAppliesToWorkspace as w, runCapability as x, capabilityHealthOf as y, resolveTopicTurnOnce as z };
