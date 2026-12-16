/**
 * WorkBuddy lifecycle Hook engine (Phase 2).
 *
 * Runs inside the single-owner Local Daemon and reuses SuperMemory's core
 * engines with zero duplication:
 * - `SessionStart`: injects concise WorkBuddy memory usage rules
 * - `UserPromptSubmit`: D1–D7 `resolveTopicTurnOnce` + R63 `planRecall` +
 *   shared token budget (`allocateSharedBudget`) → `additionalContext`
 * - `PostToolUse`: `inrequest.ts` tracker (`observe` / `triggerOf` / `freshItems`)
 *   for in-request repeat recall (`memoryRepeat` card via `injection-titles.ts`)
 * - `Stop` / `SessionEnd` / `PreCompact`: non-blocking async background queue
 *   extracting facts (`extractFacts` + R63 collections + R30 versioning) and
 *   requirements (`extractRequirements` + `rememberRequirements`)
 * @module supermemory/adapters/workbuddy/hooks
 */
import type { Context } from '@deepseek-ai/cordis'
import {
  capabilityIndexRelevance,
  capabilityRows,
  renderCapabilityIndex,
  sortCapabilityIndexRows,
  type CapabilityIndexInput,
} from '../../capability.ts'
import { charCount, clipAtBoundary } from '../../clip.ts'
import { extractFacts } from '../../extract.ts'
import { listWorkspaceBranches, renderHubBranchesCard } from '../../hub-branches.ts'
import { injectionTitle } from '../../injection-titles.ts'
import {
  buildRetrievalQuery,
  canInjectCard,
  commitCard,
  commitScan,
  createTracker,
  freshItems,
  looksLikeError,
  observe,
  remainingChars,
  renderRepeatCard,
  triggerOf,
} from '../../inrequest.ts'
import {
  collectionWritePolicy,
  resolveCollectionForEntry,
  touchCollection,
} from '../../memory-collections.ts'
import { createMemoryVersioned } from '../../memory-versions.ts'
import { renderRecallCard } from '../../recall.ts'
import { extractRequirements, rememberRequirements } from '../../requirements.ts'
import { deriveTitle, mergeTags } from '../../retrieval.ts'
import { createRerankCache, allocateSharedBudget, planRecall, type RerankCache } from '../../retrieval-plan.ts'
import { createModelRerankRunner } from '../../rerank-model.ts'
import { estimateTokens } from '../../retrieval-vocab.ts'
import { newId, workspaceKeyOf, type Store } from '../../store.ts'
import { fillTopicShapeOnCreate } from '../../topic-shape.ts'
import { autoTopicSetTitle, matchTopicSetForTask } from '../../topicset-match.ts'
import {
  TOPIC_PLAN_LIMITS,
  autoTopicCandidateItems,
  rerenderTopicCard,
  type TopicPlanResult,
  type TopicSetLike,
} from '../../topicset-plan.ts'
import { resolveTopicTurnOnce } from '../../topicset-turn.ts'
import { addMember, createTopicSet, getRouting, listTopicSets, touchTopicSet } from '../../topicsets.ts'
import { recordTurnSequences, type ToolizeConfig } from '../../toolize.ts'
import { getWebui } from '../../webui.ts'
import { normalizeWorkbuddyCwd, type WorkbuddyConfig } from './config.ts'
import { createWorkbuddyLlmContext } from './llm.ts'
import { openUrlInBrowser } from './open-browser.ts'
import { extractWorkbuddyUserText, readWorkbuddyTranscriptIncremental } from './transcript.ts'

export interface WorkbuddyHookPayload {
  hook_event_name?: string
  session_id?: string
  cwd?: string
  transcript_path?: string
  agent_transcript_path?: string
  prompt?: string
  source?: string
  tool_name?: string
  tool_input?: unknown
  tool_response?: unknown
  tool_output?: unknown
  tool_result?: unknown
  agent_id?: string
  agent_type?: string
  last_assistant_message?: string
  stop_reason?: string
  reason?: string
  model?: string
  [key: string]: unknown
}

export interface WorkbuddyHookOutput {
  hookSpecificOutput?: {
    hookEventName: string
    additionalContext?: string
    permissionDecision?: 'allow' | 'deny' | 'ask'
    permissionDecisionReason?: string
  }
}

export interface WorkbuddyHookEngine {
  handle(eventName: string, payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput>
  /** Last known workspace cwd observed for a session (used as MCP fallback). */
  getSessionCwd(sessionId: string): string | undefined
  /** Wait until all queued background maintenance tasks finish (for tests & shutdown). */
  flushMaintenance(): Promise<void>
}

interface MaintenanceJob {
  kind: 'transcript' | 'subagent'
  sessionId: string
  cwd?: string
  transcriptPath?: string
  agentId?: string
  agentType?: string
  agentTranscriptPath?: string
  lastAssistantMessage?: string
  model?: string
}

const HUB_MUTATING_TOOL_RE = /^(?:Write|Edit|MultiEdit|Bash|NotebookEdit|(?:mcp__[^_]+__)?sm_cap_run)$/i

const SESSION_PROMPT_TEXT = [
  injectionTitle('pluginPrompt'),
  '- 涉及历史结论、约定、构建命令、文件用途或“之前说过/做过什么”时，先调用 memory_recall 检索再作答。',
  '- 用户明确要求记住某事、或本轮得出值得跨会话保留的可复用结论时，调用 memory_remember 写入（title + tags + 正文；同 key 自动升版；禁止写过程流水账）。',
  '- 保持对话连续性：不要自行切换话题集，仅在用户显式 @话题集名、执行 /memory-switch 或要求切换时调用 memory_topicsets。',
  '- 遇到固化能力范围内的重复事务时，优先用 sm_cap_doc 按需读取知识面，再用 sm_cap_run 执行（默认预演，写操作需 confirm=true）。',
  '- 用户要求打开记忆管理台/可视化面板时，调用 memory_ui 返回本地管理台链接。',
  `- 对话中可能出现 ${injectionTitle('memory')} / ${injectionTitle('memoryRepeat')} / ${injectionTitle('topic')} / ${injectionTitle('topicCandidate')} / ${injectionTitle('capability')} 注入卡片：仅供参考，与用户当前指令冲突时以当前指令为准。`,
].join('\n')

const BUFFER_CAP = 50
const TURN_TOOL_CAP = 30
const WORKBUDDY_TOOLIZE_CONFIG: ToolizeConfig = {
  enabled: true,
  threshold: 3,
  cooldownMs: 0,
  maxActive: 8,
  minSteps: 2,
  minDistinctTools: 1,
  nearMissHint: false,
  recycleIdleDays: 30,
  autoSkill: true,
  skillMinSessions: 2,
  skillRecencyDays: 30,
}

function clipQueryHint(userText: string): string {
  const clean = String(userText ?? '').replace(/\s+/g, ' ').trim()
  const clipped = clipAtBoundary(clean, 24) || clean.slice(0, 24)
  return '「' + clipped + '」'
}

function relevance01(value: number): number {
  if (!(value > 0)) return 0
  return value / (value + 10)
}

function serializeToolOutput(raw: unknown): string {
  if (typeof raw === 'string') return raw
  if (raw === undefined || raw === null) return ''
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>
    const parts: string[] = []
    for (const k of ['error', 'stderr', 'message', 'text', 'stdout', 'output', 'content']) {
      if (typeof rec[k] === 'string' && rec[k].trim()) parts.push(rec[k].trim())
    }
    if (parts.length > 0) return parts.join('\n')
  }
  try {
    return JSON.stringify(raw)
  } catch {
    return String(raw)
  }
}

const TRIVIAL_TOPIC_RE = /^(?:你好|您好|哈喽|嗨|hi|hello|hey|ok|okay|好的|好|行|嗯|嗯嗯|收到|谢谢|感谢|thanks|thank you|继续|开始|测试|test|yes|no|1|\d+)[！!。.?？,，\s]*$/i

function isSubstantiveTopicSeed(text: string): boolean {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (clean.length < 6) return false
  if (clean.startsWith('/') || clean.includes('<!-- supermemory:')) return false
  if (TRIVIAL_TOPIC_RE.test(clean)) return false
  const title = autoTopicSetTitle(clean)
  return Boolean(title && title !== '未命名任务' && charCount(title) >= 4)
}

function isSupermemorySelfTool(toolName: string): boolean {
  return /^(?:mcp__[^_]+__)?(?:memory_|sm_cap_)/i.test(toolName)
}

export function createWorkbuddyHookEngine(
  store: Store,
  config: WorkbuddyConfig,
  logger: { info: (msg: string) => void; warn: (msg: string) => void },
  providedCtx?: Context,
): WorkbuddyHookEngine {
  const llmCtx = providedCtx ?? createWorkbuddyLlmContext(config)
  const rerankCache: RerankCache | undefined = config.recall.rerank.enabled ? createRerankCache() : undefined
  const rerankRunnerFor = (sessionId: string) => config.recall.rerank.enabled
    ? createModelRerankRunner({
        ctx: llmCtx,
        logger,
        sessionId,
        timeoutMs: config.recall.rerank.timeoutMs,
      })
    : undefined
  const tracker = createTracker()
  const sessionTurns = new Map<string, number>()
  const sessionCwds = new Map<string, string>()
  const promptBuffers = new Map<string, Array<{ seq: number; text: string }>>()
  const promptSeq = new Map<string, number>()
  const cursors = new Map<string, number>()
  const turnToolLogs = new Map<string, Array<{ tool: string; args: Record<string, unknown>; ok: boolean }>>()
  const latestTurnPrompt = new Map<string, string>()
  const collectionPolicy = collectionWritePolicy(config.recall.profile)

  // Seed durable maintenance cursors from hotcache so daemon restarts never replay.
  for (const [sessionId, entry] of store.hotcache.entries()) {
    if (entry.lastMaintainedSeq !== undefined) {
      cursors.set(sessionId, entry.lastMaintainedSeq)
    }
  }

  const maintQueue: MaintenanceJob[] = []
  let pumping = false
  let idleResolvers: Array<() => void> = []

  const resolveIdle = () => {
    const waiting = idleResolvers
    idleResolvers = []
    for (const fn of waiting) fn()
  }

  async function ensureSessionTopicSet(
    sessionId: string,
    workspaceKey: string,
    seedText: string,
    opts: {
      memberId?: string
      memberKind?: 'root' | 'fork'
      memberTitle?: string
      model?: string
      forceAllow?: boolean
    } = {},
  ): Promise<string | undefined> {
    if (!config.route.enabled) return undefined
    const memberId = opts.memberId || sessionId
    const memberKind = opts.memberKind ?? 'root'

    // 1. Respect an already-active TopicSet in the same workspace.
    const routing = getRouting(store, sessionId)
    if (routing?.activeTopicSetId) {
      const existing = store.topicsets.get(routing.activeTopicSetId)
      if (existing && existing.status === 'active' && existing.workspaceKey === workspaceKey) {
        if (memberId) {
          await addMember(store, routing.activeTopicSetId, {
            sessionId: memberId,
            kind: memberKind,
            ...(opts.memberTitle ? { title: opts.memberTitle } : {}),
            ...(opts.model ? { model: opts.model } : {}),
          })
        }
        await touchTopicSet(store, routing.activeTopicSetId)
        return routing.activeTopicSetId
      }
    }

    const cleanSeed = String(seedText ?? '').trim()
    if (!cleanSeed) return undefined
    if (!opts.forceAllow && !isSubstantiveTopicSeed(cleanSeed)) return undefined

    // 2. Reuse a high-similarity active TopicSet in the same workspace (R23 / D1–D7).
    const match = matchTopicSetForTask(store, {
      task: cleanSeed,
      workspaceKey,
      mode: config.route.planProfile,
    })
    if (match.tier === 'high' && match.topicSetId) {
      if (memberId) {
        await addMember(store, match.topicSetId, {
          sessionId: memberId,
          kind: memberKind,
          ...(opts.memberTitle ? { title: opts.memberTitle } : {}),
          ...(opts.model ? { model: opts.model } : {}),
        })
      }
      await touchTopicSet(store, match.topicSetId)
      return match.topicSetId
    }

    // 3. Auto-create a new TopicSet for this conversation/subagent task.
    // D2/D7: never activate it and never write the raw prompt into its summary.
    // Title only by default; an enabled external LLM fills tags/summary via
    // fillTopicShapeOnCreate (heuristic stays empty when no model is configured).
    const title = autoTopicSetTitle(cleanSeed)
    const topicSetId = await createTopicSet(store, {
      workspaceKey,
      title,
    })
    try {
      await fillTopicShapeOnCreate({ ctx: llmCtx, store, logger }, topicSetId, cleanSeed, { tags: true, summary: true })
    } catch (error) {
      logger.warn(`supermemory: workbuddy auto topic shape skipped: ${String(error).slice(0, 160)}`)
    }
    const shaped = store.topicsets.get(topicSetId)
    if (memberId) {
      await addMember(store, topicSetId, {
        sessionId: memberId,
        kind: memberKind,
        title: opts.memberTitle || shaped?.title || title,
        ...(opts.model ? { model: opts.model } : {}),
      })
    }
    await touchTopicSet(store, topicSetId)
    logger.info(`supermemory: workbuddy auto-created topic set ${topicSetId} (${title})`)
    return topicSetId
  }

  async function processSubagentArchive(job: MaintenanceJob): Promise<void> {
    const agentId = job.agentId?.trim()
    if (!agentId) return
    const effectiveCwd = job.cwd || sessionCwds.get(job.sessionId)
    if (!effectiveCwd) return
    const workspaceKey = workspaceKeyOf(effectiveCwd)

    // Idempotent: skip if this subagent id has already been archived.
    for (const [, existing] of store.dispatches.entries()) {
      if (existing.branchSessionId === agentId && existing.hubSessionId === job.sessionId) {
        return
      }
    }

    const fromTranscript = readWorkbuddyTranscriptIncremental(job.agentTranscriptPath, 0)
    const taskRaw = fromTranscript.messages[0]?.text || `Subagent (${job.agentType || 'general-purpose'})`
    const task = taskRaw.slice(0, 600)
    const title = clipAtBoundary(task.split(/\r?\n/)[0] || task, 48) || task.slice(0, 48)
    const result = String(job.lastAssistantMessage ?? '').trim().slice(0, 8000)
    const summary = result ? (clipAtBoundary(result, 360) || result.slice(0, 360)) : ''
    const now = Date.now()
    const agentType = job.agentType?.trim() || 'general-purpose'
    const topicSetId = await ensureSessionTopicSet(job.sessionId, workspaceKey, task, {
      memberId: agentId,
      memberKind: 'fork',
      memberTitle: title,
      ...(job.model ? { model: job.model } : {}),
      forceAllow: true,
    })

    const dispatchId = newId('dsp')
    await store.dispatches.put(dispatchId, {
      ...(topicSetId ? { topicSetId } : {}),
      branchSessionId: agentId,
      task,
      hubSessionId: job.sessionId,
      startSeq: 0,
      turnEndReason: 'completed',
      status: 'delivered',
      lastActivityAt: now,
      title,
      tags: ['workbuddy-subagent', agentType, `ws:${workspaceKey}`],
      capability: agentType === 'sm-reviewer' ? 'read' : 'full',
      ...(job.model ? { model: job.model } : {}),
      ...(job.agentTranscriptPath ? { transcriptPath: job.agentTranscriptPath } : {}),
      handoff: summary,
      createdAt: now,
      updatedAt: now,
    })

    if (result) {
      const episodeId = newId('ep')
      await store.episodes.put(episodeId, {
        ...(topicSetId ? { topicSetId } : {}),
        branchSessionId: agentId,
        timeStart: now,
        timeEnd: now,
        summary: summary || title,
        result,
        decisions: [],
        files: [],
        nextSteps: [],
        reqIds: [],
        sourceSessionId: job.sessionId,
        sourceSeqStart: 0,
        sourceSeqEnd: 0,
      })
    }
  }

  async function processMaintenanceJob(job: MaintenanceJob): Promise<void> {
    if (job.kind === 'subagent') {
      await processSubagentArchive(job)
      return
    }
    if (!config.maintenance.enabled) return
    const { sessionId } = job
    const afterSeq = cursors.get(sessionId) ?? store.hotcache.get(sessionId)?.lastMaintainedSeq ?? 0

    // Prefer incremental JSONL transcript; fall back to in-memory UserPromptSubmit buffer.
    const fromTranscript = readWorkbuddyTranscriptIncremental(job.transcriptPath, afterSeq)
    let messages = fromTranscript.messages
    let nextCursor = fromTranscript.lastLine
    let effectiveCwd = fromTranscript.cwd || job.cwd || sessionCwds.get(sessionId)

    if (messages.length === 0) {
      const buffered = promptBuffers.get(sessionId) ?? []
      const fresh = buffered.filter((item) => item.seq > afterSeq)
      if (fresh.length > 0) {
        messages = fresh.map((item) => ({ seq: item.seq, text: item.text }))
        nextCursor = Math.max(afterSeq, fresh[fresh.length - 1].seq)
      }
    }

    if (messages.length === 0 || !effectiveCwd) {
      if (nextCursor > afterSeq) {
        cursors.set(sessionId, nextCursor)
        const prev = store.hotcache.get(sessionId)
        await store.hotcache.put(sessionId, {
          recentRelevant: prev?.recentRelevant ?? { episodes: [], reqIds: [], memoryIds: [], toolNames: [] },
          lastMaintainedSeq: nextCursor,
          updatedAt: Date.now(),
        })
      }
      return
    }

    const workspaceKey = workspaceKeyOf(effectiveCwd)
    const now = Date.now()

    // Ensure this WorkBuddy conversation is grouped into a TopicSet (reuse active
    // routing or high-similarity TopicSet in the same workspace, otherwise create).
    const topicSeed = messages.find((m) => isSubstantiveTopicSeed(m.text))
    let resolvedTopicSetId = getRouting(store, sessionId)?.activeTopicSetId
    if (topicSeed) {
      resolvedTopicSetId = await ensureSessionTopicSet(sessionId, workspaceKey, topicSeed.text, {
        memberId: sessionId,
        memberKind: 'root',
      }) ?? resolvedTopicSetId
    }

    // Record turn tool sequence for R50 task-signal detection & auto-proposals.
    const toolTrace = turnToolLogs.get(sessionId)
    turnToolLogs.delete(sessionId)
    if (toolTrace && toolTrace.length >= 2) {
      const taskText = topicSeed?.text || latestTurnPrompt.get(sessionId) || messages[0]?.text || ''
      if (taskText) {
        await recordTurnSequences(
          llmCtx,
          store,
          workspaceKey,
          toolTrace.map((t) => t.tool),
          toolTrace.map((t) => t.args),
          WORKBUDDY_TOOLIZE_CONFIG,
          logger,
          undefined,
          {
            sessionId,
            task: taskText,
            ...(resolvedTopicSetId ? { topicSetId: resolvedTopicSetId } : {}),
            now,
            successes: toolTrace.map((t) => t.ok),
          },
        )
      }
    }

    for (const msg of messages) {
      // 1. Conservative rule-based fact extraction (deduped against existing workspace memories)
      const facts = extractFacts(msg.text)
      for (const fact of facts) {
        const normalized = fact.text.trim().toLowerCase()
        let duplicate = false
        for (const [, existing] of store.memories.entries()) {
          if (existing.workspaceKey === workspaceKey && existing.status === 'active'
            && existing.text.trim().toLowerCase() === normalized) {
            duplicate = true
            break
          }
        }
        if (duplicate) continue

        const title = deriveTitle(fact.text)
        const keywords = mergeTags(fact.keywords, [])
        const assignment = await resolveCollectionForEntry(
          store,
          workspaceKey,
          { title, keywords, text: fact.text },
          { now, ...collectionPolicy, deps: { ctx: llmCtx, logger } },
        )
        const collectionId = 'error' in assignment ? undefined : assignment.collectionId
        await createMemoryVersioned(store, workspaceKey, {
          title,
          text: fact.text,
          tags: keywords,
          ...(collectionId ? { collectionId } : {}),
          sourceSessionId: sessionId,
          sourceSeq: msg.seq,
        }, now)
        if (collectionId) await touchCollection(store, collectionId, now)
      }

      // 2. Conservative standing requirement extraction
      const reqs = extractRequirements(msg.text)
      if (reqs.length > 0) {
        await rememberRequirements(store, workspaceKey, reqs, sessionId, msg.seq, now)
      }
    }

    cursors.set(sessionId, nextCursor)
    const prev = store.hotcache.get(sessionId)
    await store.hotcache.put(sessionId, {
      recentRelevant: prev?.recentRelevant ?? { episodes: [], reqIds: [], memoryIds: [], toolNames: [] },
      lastMaintainedSeq: nextCursor,
      updatedAt: Date.now(),
    })

    // Prune processed entries from in-memory backup buffer
    const buffered = promptBuffers.get(sessionId)
    if (buffered) {
      const remaining = buffered.filter((item) => item.seq > nextCursor)
      if (remaining.length === 0) promptBuffers.delete(sessionId)
      else promptBuffers.set(sessionId, remaining)
    }
  }

  async function pumpMaintenance(): Promise<void> {
    if (pumping) return
    pumping = true
    try {
      while (maintQueue.length > 0) {
        const job = maintQueue.shift()!
        try {
          await processMaintenanceJob(job)
        } catch (err) {
          logger.warn(`supermemory: workbuddy maintenance failed: ${String(err).slice(0, 200)}`)
        }
      }
    } finally {
      pumping = false
      resolveIdle()
    }
  }

  function enqueueMaintenance(job: MaintenanceJob): void {
    if (job.kind === 'transcript' && !config.maintenance.enabled) return
    maintQueue.push(job)
    void pumpMaintenance()
  }

  function rememberSessionCwd(sessionId: string, cwd: string | undefined): string | undefined {
    const clean = normalizeWorkbuddyCwd(cwd)
    if (sessionId && clean) sessionCwds.set(sessionId, clean)
    return clean ?? (sessionId ? sessionCwds.get(sessionId) : undefined)
  }

  async function handleSessionStart(payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput> {
    const sessionId = String(payload.session_id ?? '').trim()
    rememberSessionCwd(sessionId, payload.cwd)
    return {
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: SESSION_PROMPT_TEXT,
      },
    }
  }

  async function handleUserPromptSubmit(payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput> {
    const sessionId = String(payload.session_id ?? 'wb-default').trim() || 'wb-default'
    const cwd = rememberSessionCwd(sessionId, payload.cwd)
    const rawPrompt = String(payload.prompt ?? '')
    const userText = extractWorkbuddyUserText(rawPrompt).slice(0, 2000)
    if (!userText || !cwd) return {}

    // Fast path for `/memory-ui`: open the system default browser directly from
    // the live daemon before the LLM even starts, eliminating AI latency and
    // preventing LLM URL/token copy errors.
    const isUiShortcut =
      /^\/(?:[a-z0-9_-]+:)*memory-ui(?:\s|$)/i.test(userText)
      || rawPrompt.includes('<!-- supermemory:open-ui -->')
    if (isUiShortcut) {
      const webui = getWebui()
      if (webui?.enabled) {
        const url = webui.url(sessionId, workspaceKeyOf(cwd))
        const launch = openUrlInBrowser(url)
        return {
          hookSpecificOutput: {
            hookEventName: 'UserPromptSubmit',
            additionalContext: [
              `SuperMemory 本地管理台已${launch.opened ? '在系统默认浏览器自动打开' : '就绪'}（端口 ${webui.port}）。`,
              `准确 URL（请原样复制，禁止改写任何字符）：${url}`,
              '请直接用一句话回复“已打开 SuperMemory 管理面板”并原样附上上面的 URL，无需再调用 memory_ui 或其他工具。',
            ].join('\n'),
          },
        }
      }
    }

    const workspaceKey = workspaceKeyOf(cwd)
    const turn = (sessionTurns.get(sessionId) ?? 0) + 1
    sessionTurns.set(sessionId, turn)
    turnToolLogs.set(sessionId, [])
    latestTurnPrompt.set(sessionId, userText)

    // Buffer prompt for maintenance fallback in case transcript_path is absent.
    const nextSeq = (promptSeq.get(sessionId) ?? 0) + 1
    promptSeq.set(sessionId, nextSeq)
    const buf = promptBuffers.get(sessionId) ?? []
    buf.push({ seq: nextSeq, text: userText })
    if (buf.length > BUFFER_CAP) buf.splice(0, buf.length - BUFFER_CAP)
    promptBuffers.set(sessionId, buf)

    const state = tracker.begin(sessionId, turn, 0, userText)
    const recentIds = [...state.injectedHistory.keys()]

    // 1. Unified TopicSet planning (D1–D7: explicit @ activation, drift suspension, candidate hint)
    let topicPlan: TopicPlanResult | undefined
    if (config.route.enabled) {
      const pool: TopicSetLike[] = listTopicSets(store, workspaceKey).map(([id, ts]) => ({
        id,
        title: ts.title,
        summary: ts.summary,
        keywords: ts.keywords,
        status: ts.status,
        workspaceKey: ts.workspaceKey,
        lastActiveAt: ts.lastActiveAt,
        ...(ts.defaultModel ? { defaultModel: ts.defaultModel } : {}),
        members: ts.members,
      }))
      try {
        const resolved = await resolveTopicTurnOnce(
          {
            store,
            logger,
            mode: config.route.planProfile,
            driftTurns: config.route.driftTurns,
            shadow: config.route.topicShadow,
            maxCardTokens: config.route.topicMaxTokens,
          },
          {
            sessionId,
            turn,
            step: 0,
            entry: 'prestep',
            query: userText,
            pool,
            workspaceKey,
            mode: config.route.planProfile,
            driftTurns: config.route.driftTurns,
            maxCardTokens: config.route.topicMaxTokens,
          },
        )
        topicPlan = resolved.plan
      } catch (err) {
        logger.warn(`supermemory: workbuddy topic plan skipped: ${String(err).slice(0, 160)}`)
      }
    }

    const topicSets = (topicPlan ? autoTopicCandidateItems(topicPlan) : []).map((item) => ({
      id: item.topicSetId,
      title: item.title,
      tags: [] as string[],
      score: item.normalized,
    }))

    const topicCardAllowed = topicPlan !== undefined
      && topicPlan.card.injected
      && topicPlan.decision.kind !== 'none'
      && topicPlan.decision.kind !== 'reuse'
      && topicPlan.decision.kind !== 'create-new'
      && (topicPlan.decision.kind === 'inject-active' || topicPlan.decision.kind === 'activate-explicit' || config.route.hint)

    const topicDemand = topicCardAllowed && topicPlan
      ? Math.max(TOPIC_PLAN_LIMITS.minCardTokens, estimateTokens(topicPlan.card.text))
      : 0
    const topicRelevance = topicPlan
      ? (topicPlan.decision.kind === 'inject-active' || topicPlan.decision.kind === 'activate-explicit'
          ? 0.6
          : (topicPlan.items[0]?.normalized ?? 0))
      : 0

    // 2. Compact capability index card (workspace-scoped, shares the same budget pool)
    let capabilityRowsForCard: CapabilityIndexInput[] = []
    let capabilityRelevance = 0
    let capabilityFull = ''
    if (config.recall.capabilityIndex.enabled) {
      try {
        const rows = capabilityRows(store, workspaceKey)
        capabilityRowsForCard = rows.map((entry) => ({
          name: entry.record.name,
          title: entry.record.title,
          description: entry.record.description,
          ...(entry.record.scope ? { scope: entry.record.scope } : {}),
          ...(entry.record.scope ? { whenToUse: '在 ' + entry.record.scope + ' 内遇到「' + entry.record.title + '」类任务时加载。' } : {}),
          entry: entry.record.entry,
          runnable: entry.record.runnable,
          entryDraft: entry.record.entryDraft,
          entryVerified: entry.record.entryVerified,
          enabled: entry.record.enabled,
          kind: entry.record.kind,
          status: entry.row.status,
          loadCount: entry.record.loadCount,
          runCount: entry.record.runCount,
          ...(entry.record.lastUsedAt !== undefined ? { lastUsedAt: entry.record.lastUsedAt } : {}),
        }))
        capabilityRowsForCard = sortCapabilityIndexRows(capabilityRowsForCard, userText)
        capabilityRelevance = Math.min(1, (capabilityRowsForCard[0] ? capabilityIndexRelevance(capabilityRowsForCard[0], userText) : 0) / 12)
        if (capabilityRowsForCard.length > 0) {
          capabilityFull = renderCapabilityIndex(capabilityRowsForCard, {
            maxItems: config.recall.capabilityIndex.maxItems,
            budget: Math.max(config.recall.capabilityIndex.maxChars, config.recall.maxChars),
            query: userText,
          }).text
        }
      } catch (err) {
        logger.warn(`supermemory: workbuddy capability index skipped: ${String(err).slice(0, 160)}`)
      }
    }

    // 3. R63 layered memory recall + shared budget pool (memory + topic + capability)
    const recallHint = '复取：memory_recall ' + clipQueryHint(userText)
    const openingRerankRunner = rerankRunnerFor(sessionId)
    const plan = await planRecall(store, workspaceKey, userText, {
      profile: config.recall.profile,
      scenario: 'prestep',
      limit: config.recall.maxItems,
      halfLifeDays: config.recall.halfLifeDays,
      now: Date.now(),
      recentIds,
      rerankPolicy: config.recall.rerank,
      ...(openingRerankRunner ? { rerankRunner: openingRerankRunner } : {}),
      ...(openingRerankRunner && rerankCache ? { rerankCache } : {}),
    })

    const memoryFull = plan.items.length > 0
      ? renderRecallCard(plan.items, config.recall.injectStyle, topicSets)
      : ''
    const wsBranches = listWorkspaceBranches(store, workspaceKey, 6)
    const branchFull = wsBranches.length > 0
      ? renderHubBranchesCard(wsBranches, { maxItems: 5 })
      : ''
    const memoryDemand = memoryFull ? Math.max(160, charCount(memoryFull) + 96) : 0
    const capDemand = capabilityFull ? Math.max(160, charCount(capabilityFull)) : 0
    const branchDemand = branchFull ? Math.min(600, Math.max(140, charCount(branchFull))) : 0

    const budgets = allocateSharedBudget(config.recall.maxChars, [
      { key: 'memory', demand: memoryDemand, relevance: plan.items[0] ? relevance01(plan.items[0].score) : 0 },
      { key: 'capability', demand: capDemand, relevance: Math.max(0.2, capabilityRelevance) },
      { key: 'topic', demand: topicDemand, relevance: topicRelevance },
      { key: 'branch', demand: branchDemand, relevance: 0.2 },
    ])

    const memBudget = budgets.get('memory') ?? 0
    const capBudget = budgets.get('capability') ?? 0
    const topicBudget = budgets.get('topic') ?? 0
    const branchBudget = budgets.get('branch') ?? 0

    let topicCardText = ''
    if (topicPlan && topicCardAllowed && topicBudget > 0) {
      if (topicPlan.card.tokens > 0 && topicPlan.card.tokens <= topicBudget) {
        topicCardText = topicPlan.card.text
      } else if (topicBudget >= TOPIC_PLAN_LIMITS.minCardTokens) {
        const card = rerenderTopicCard(topicPlan, topicBudget, config.recall.maxChars, config.route.topicMaxTokens)
        if (card.injected) topicCardText = card.text
      }
    }

    let memoryCardText = ''
    if (memoryFull && memBudget >= 160) {
      memoryCardText = renderRecallCard(plan.items, config.recall.injectStyle, topicSets, {
        budget: memBudget,
        hint: recallHint,
      })
    }

    let capabilityCardText = ''
    if (capabilityFull && capBudget >= 160) {
      capabilityCardText = renderCapabilityIndex(capabilityRowsForCard, {
        maxItems: config.recall.capabilityIndex.maxItems,
        budget: Math.min(capBudget, config.recall.capabilityIndex.maxChars),
        query: userText,
      }).text
    }

    const branchCardText = branchFull && branchBudget >= 140
      ? clipAtBoundary(branchFull, branchBudget)
      : ''

    if (memoryCardText) {
      commitCard(state, 0, plan.items, memoryCardText.length)
    }

    const blocks = [topicCardText, memoryCardText, branchCardText, capabilityCardText].filter(Boolean)
    if (blocks.length === 0) return {}

    return {
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: blocks.join('\n\n'),
      },
    }
  }

  async function handlePostToolUse(payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput> {
    const sessionId = String(payload.session_id ?? 'wb-default').trim() || 'wb-default'
    const cwd = rememberSessionCwd(sessionId, payload.cwd)
    if (!cwd) return {}

    const toolName = String(payload.tool_name ?? '').trim()
    if (!toolName || isSupermemorySelfTool(toolName)) return {}

    const rawOut = payload.tool_response ?? payload.tool_output ?? payload.tool_result
    const outText = serializeToolOutput(rawOut)
    const isErr = Boolean((rawOut as { isError?: unknown; error?: unknown } | null)?.isError)
      || Boolean((rawOut as { error?: unknown } | null)?.error)
      || looksLikeError(outText)

    const toolInput = payload.tool_input && typeof payload.tool_input === 'object' && !Array.isArray(payload.tool_input)
      ? (payload.tool_input as Record<string, unknown>)
      : {}
    const trace = turnToolLogs.get(sessionId) ?? []
    if (trace.length < TURN_TOOL_CAP) {
      trace.push({ tool: toolName, args: toolInput, ok: !isErr })
      turnToolLogs.set(sessionId, trace)
    }

    if (!config.recall.repeat.enabled) return {}

    const state = tracker.get(sessionId)
    if (!state) return {}

    const workspaceKey = workspaceKeyOf(cwd)

    const wsMemories: Array<[string, import('../../schema.ts').Memory]> = []
    for (const entry of store.memories.entries()) {
      if (entry[1].workspaceKey === workspaceKey && entry[1].status === 'active') {
        wsMemories.push(entry)
      }
    }

    observe(
      state,
      {
        name: toolName,
        args: (payload.tool_input && typeof payload.tool_input === 'object'
          ? payload.tool_input
          : {}) as Record<string, unknown>,
        text: outText,
        isError: isErr,
      },
      config.recall.repeat,
      wsMemories,
      200,
    )

    const nextStep = state.step + 1
    const trigger = triggerOf(state, nextStep, config.recall.repeat)
    if (!trigger || !canInjectCard(state, config.recall.repeat)) return {}

    const budget = remainingChars(state, config.recall.repeat)
    if (budget < 160) {
      commitScan(state, nextStep)
      return {}
    }

    const structured = buildRetrievalQuery(state)
    const queryText = structured.intent || structured.evidence
    if (!queryText) {
      commitScan(state, nextStep)
      return {}
    }

    const repeatRerankRunner = rerankRunnerFor(sessionId)
    let plan = await planRecall(store, workspaceKey, queryText, {
      profile: config.recall.profile,
      scenario: 'prestep',
      limit: config.recall.maxItems,
      halfLifeDays: config.recall.halfLifeDays,
      now: Date.now(),
      budgetTokens: Math.min(budget, config.recall.maxChars),
      excludeIds: state.injectedIds,
      evidence: structured.evidence,
      evidenceWeight: trigger === 'hot' ? 0.6 : 0.35,
      recentIds: [...state.injectedHistory.keys()],
      rerankPolicy: config.recall.rerank,
      ...(repeatRerankRunner ? { rerankRunner: repeatRerankRunner } : {}),
      ...(repeatRerankRunner && rerankCache ? { rerankCache } : {}),
    })

    // On a hot tool error unrelated to the opening intent, also probe directly
    // with the tool evidence so troubleshooting memories still surface.
    if (plan.items.length === 0 && trigger === 'hot' && structured.evidence) {
      plan = await planRecall(store, workspaceKey, structured.evidence, {
        profile: config.recall.profile,
        scenario: 'prestep',
        limit: config.recall.maxItems,
        halfLifeDays: config.recall.halfLifeDays,
        now: Date.now(),
        budgetTokens: Math.min(budget, config.recall.maxChars),
        excludeIds: state.injectedIds,
        recentIds: [...state.injectedHistory.keys()],
        rerankPolicy: config.recall.rerank,
        ...(repeatRerankRunner ? { rerankRunner: repeatRerankRunner } : {}),
        ...(repeatRerankRunner && rerankCache ? { rerankCache } : {}),
      })
    }

    const fresh = freshItems(plan.items, state, config.recall.repeat)
    if (fresh.length === 0) {
      commitScan(state, nextStep)
      return {}
    }

    const repeatCard = renderRepeatCard(fresh, config.recall.injectStyle, '', {
      budget: Math.min(budget, config.recall.maxChars),
      hint: '复取：memory_recall ' + clipQueryHint(structured.intent || structured.evidence),
    })
    if (!repeatCard) {
      commitScan(state, nextStep)
      return {}
    }

    commitCard(state, nextStep, fresh, repeatCard.length)
    return {
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext: repeatCard,
      },
    }
  }

  async function handlePreToolUse(payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput> {
    // Optional hub-readonly guard (default false; configured via guard.hubReadonly).
    if (!config.guard.hubReadonly) return {}
    // Subagents carry a non-empty agent_id (verified on WorkBuddy v5.7.7/v5.13.1) and are allowed to execute.
    const agentId = typeof payload.agent_id === 'string' ? payload.agent_id.trim() : ''
    if (agentId) return {}

    const toolName = String(payload.tool_name ?? '').trim()
    if (!toolName || !HUB_MUTATING_TOOL_RE.test(toolName)) return {}

    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          `SuperMemory 中枢只读护栏已开启（guard.hubReadonly=true）：主会话禁止直接调用实操工具 ${toolName}，`
          + '请通过 Agent 工具委派给 sm-executor 子代理执行（只读检查仍可使用 Read/Glob/Grep/memory_recall/sm_cap_doc）。',
      },
    }
  }

  async function handleSubagentStop(payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput> {
    const sessionId = String(payload.session_id ?? '').trim()
    const agentId = typeof payload.agent_id === 'string' ? payload.agent_id.trim() : ''
    if (!sessionId || !agentId) return {}
    const cwd = rememberSessionCwd(sessionId, payload.cwd)
    enqueueMaintenance({
      kind: 'subagent',
      sessionId,
      ...(cwd ? { cwd } : {}),
      agentId,
      ...(typeof payload.agent_type === 'string' ? { agentType: payload.agent_type } : {}),
      ...(typeof payload.agent_transcript_path === 'string' ? { agentTranscriptPath: payload.agent_transcript_path } : {}),
      ...(typeof payload.last_assistant_message === 'string' ? { lastAssistantMessage: payload.last_assistant_message } : {}),
      ...(typeof payload.model === 'string' ? { model: payload.model } : {}),
    })
    return {}
  }

  async function handleStopLike(payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput> {
    const sessionId = String(payload.session_id ?? '').trim()
    if (!sessionId) return {}
    const cwd = rememberSessionCwd(sessionId, payload.cwd)
    enqueueMaintenance({
      kind: 'transcript',
      sessionId,
      ...(cwd ? { cwd } : {}),
      ...(typeof payload.transcript_path === 'string' && payload.transcript_path
        ? { transcriptPath: payload.transcript_path }
        : {}),
    })
    return {}
  }

  return {
    async handle(eventName: string, payload: WorkbuddyHookPayload): Promise<WorkbuddyHookOutput> {
      const effective = (typeof payload.hook_event_name === 'string' && payload.hook_event_name)
        ? payload.hook_event_name
        : eventName

      switch (effective) {
        case 'SessionStart':
          return handleSessionStart(payload)
        case 'UserPromptSubmit':
          return handleUserPromptSubmit(payload)
        case 'PreToolUse':
          return handlePreToolUse(payload)
        case 'PostToolUse':
          return handlePostToolUse(payload)
        case 'SubagentStop':
          return handleSubagentStop(payload)
        case 'Stop':
        case 'SessionEnd':
        case 'PreCompact':
          return handleStopLike(payload)
        default:
          return {}
      }
    },

    getSessionCwd(sessionId: string): string | undefined {
      return sessionCwds.get(sessionId)
    },

    async flushMaintenance(): Promise<void> {
      if (!pumping && maintQueue.length === 0) return
      await new Promise<void>((resolve) => {
        idleResolvers.push(resolve)
        if (!pumping && maintQueue.length === 0) resolveIdle()
      })
    },
  }
}
