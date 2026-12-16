/**
 * WorkBuddy tool execution dispatcher — routes MCP tool calls directly onto
 * the shared domain handlers in `src/tools/*-handlers.ts`.
 * @module supermemory/adapters/workbuddy/tool-runner
 */
import type { Context } from '@deepseek-ai/cordis'
import {
  bumpCapabilityRun,
  capabilityAppliesToWorkspace,
  capabilityLogicalName,
  capabilityRows,
  capabilitySkillName,
  capabilityToolName,
  loadCapabilityDoc,
  runCapability,
  scopeContains,
} from '../../capability.ts'
import { filemapEntries } from '../../filemap.ts'
import { collectionWritePolicy } from '../../memory-collections.ts'
import { applyMemoryOrganize, previewMemoryOrganize, renderMemoryOrganizeReport } from '../../memory-organize.ts'
import { openRequirements, rememberRequirements } from '../../requirements.ts'
import { createRerankCache, type RerankCache } from '../../retrieval-plan.ts'
import { normalizeTags } from '../../retrieval.ts'
import { workspaceKeyOf, type Store } from '../../store.ts'
import type { ToolExec, ToolsConfig, ToolsDeps } from '../../tools.ts'
import { executeExport, executeScan, executeToolize, executeUi } from '../../tools/capability-handlers.ts'
import { executeHistory, executeRecall, executeRemember } from '../../tools/memory-handlers.ts'
import { executeNewTopicset, executeTopicsets } from '../../tools/topicset-handlers.ts'
import { diagnoseTopicSets, renderTopicSetDoctorText } from '../../topicset-doctor.ts'
import { mergeTopicSets, renderMergeReport } from '../../topicset-merge.ts'
import { getRouting, getTopicSet, listTopicSets, stickySuspension, updateTopicSetSummary } from '../../topicsets.ts'
import { getWebui } from '../../webui.ts'
import { normalizeWorkbuddyCwd, type WorkbuddyConfig } from './config.ts'
import { createWorkbuddyLlmContext } from './llm.ts'
import { openUrlInBrowser } from './open-browser.ts'

export interface WorkbuddyToolCallContext {
  cwd?: string
  sessionId?: string
}

export interface WorkbuddyToolDefinition {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
  }
}

export const WORKBUDDY_TOOL_DEFINITIONS: readonly WorkbuddyToolDefinition[] = [
  {
    name: 'memory_remember',
    description:
      '将一条【结论性】事实记忆写入 SuperMemory：跨会话持久、按工作区隔离。只记结论——可复用的事实、决策、约定、构建命令、文件用途；'
      + '禁止记录过程流水账或工具调用日志。必须同时给出 title（≤48字结论标题）+ tags（3–8个短词）+ text（自包含正文）。'
      + '记忆按「记忆集合 + 条目」组织：有外部模型时由模型判定集合归属与原子拆分；无模型时退化为启发式（标题/标签/正文相似度）。'
      + '同 key 内容不同则就地升版并归档历史（memory_history 可溯源），同 key 内容相同则幂等返回。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '结论标题（≤48字）：一句可扫读的话，检索权重最高' },
        tags: { type: 'array', items: { type: 'string' }, description: '标签（3–8个短词）：检索索引' },
        text: { type: 'string', description: '结论正文（自包含、可复用的事实/决策；禁止过程流水账）' },
        key: { type: 'string', description: '可选稳定键；更新同一事实时传相同 key 触发版本升级' },
        collection: { type: 'string', description: '可选：目标记忆集合标题' },
        collectionId: { type: 'string', description: '可选：目标记忆集合 ID' },
        workspace: { type: 'string', description: '可选：工作区绝对路径（省略时默认使用当前会话 cwd）' },
      },
      required: ['title', 'tags', 'text'],
    },
  },
  {
    name: 'memory_recall',
    description:
      '按工作区从 SuperMemory 检索跨会话记忆（两级检索：L0 清洗 + CJK bigram + BM25 + 集合重排，可选外部模型精排；'
      + '返回结论、版本号、命中的记忆集合与相关话题集候选）。回答“之前说过/做过什么”、历史约定、构建命令、文件用途前优先调用。'
      + '返回的 topicSets 是显式查询候选，不代表激活或归属。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索关键词或问题' },
        limit: { type: 'number', description: '返回条数上限（默认 5）' },
        minScore: { type: 'number', description: '最低相关分阈值' },
        workspace: { type: 'string', description: '可选：工作区绝对路径（省略时默认使用当前会话 cwd）' },
      },
      required: ['query'],
    },
  },
  {
    name: 'memory_history',
    description: '查询某条记忆的版本演进历史（支持按 memoryId 或稳定 key 查询，按版本倒序展示全部快照）。',
    inputSchema: {
      type: 'object',
      properties: {
        memoryId: { type: 'string', description: '记忆 ID' },
        key: { type: 'string', description: '记忆稳定键（与 memoryId 二选一）' },
        limit: { type: 'number', description: '返回版本数上限（默认 20，最大 50）' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_topicsets',
    description:
      '查看当前工作区话题集列表，或显式激活/取消激活话题集（action=list|activate|deactivate）。'
      + '注意：普通对话中不要自行切换话题集，仅在用户明确要求切换或取消时调用 activate/deactivate。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'activate', 'deactivate'], description: '动作类型，默认 list' },
        topicSetId: { type: 'string', description: 'list 时可选：只查指定话题集 ID' },
        topicSet: { type: 'string', description: 'activate 时必填：目标话题集名称' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_new_topicset',
    description: '在当前工作区创建一个新话题集并设为当前会话的激活话题集。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '话题集标题' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选：话题集关键词标签' },
        summary: { type: 'string', description: '可选：话题集简介（≤500字）' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
      required: ['title'],
    },
  },
  {
    name: 'memory_scan',
    description: '扫描当前工作区源码与文档，刷新 SuperMemory 的文件地图索引（filemap）。',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_export',
    description: '将当前工作区的记忆、需求与文件地图导出为工作区根目录下的 .supermemory-export.md。',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_ui',
    description: '打开并获取 SuperMemory 本地 Web 可视化管理台（默认自动在系统浏览器打开，并返回带访问令牌的完整链接）。',
    inputSchema: {
      type: 'object',
      properties: {
        open: { type: 'boolean', description: '是否自动在系统默认浏览器打开（默认 true）' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_status',
    description: '查看当前工作区 SuperMemory 状态总览：记忆数、集合数、话题集数、当前会话激活话题集、待处理需求、文件地图与 Web 管理台状态。',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_doctor',
    description: '运行只读话题集体检（D1–D7）：检查重复/空/碎片化话题集、悬挂路由与质量问题，不写库，返回可读诊断报告。',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_organize',
    description: '记忆集合整理（默认 apply=false 仅只读预演，apply=true 才执行真实整理并带备份与哈希守卫）。',
    inputSchema: {
      type: 'object',
      properties: {
        apply: { type: 'boolean', description: '是否真实执行整理（默认 false 仅预演）' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_merge',
    description: '话题集合并治理（R23）：按标题相似度聚类碎片话题集并归档空集。默认仅只读预演（apply=false），传入 apply=true 才落库；可选 rename 修改合并后主集标题。',
    inputSchema: {
      type: 'object',
      properties: {
        apply: { type: 'boolean', description: '是否真实执行合并并写库（默认 false 仅预演）' },
        rename: { type: 'string', description: '可选：仅修改「已有主集」簇的目标标题' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_reqs',
    description: '查看或管理当前工作区的长期约束与待办需求：列出未完成/全部需求（list）、新增需求（add）或标记完成/重新打开（close/reopen）。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add', 'close', 'reopen'], description: '操作类型（默认 list）' },
        includeClosed: { type: 'boolean', description: 'list 时是否包含已完成需求（默认 false）' },
        text: { type: 'string', description: 'add 时的需求正文' },
        id: { type: 'string', description: 'close / reopen 时的需求 ID' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'memory_wrap',
    description: '更新当前激活（或指定）话题集的梗概 summary 与可选关键词 keywords，便于跨会话快速恢复上下文。',
    inputSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: '新的话题集梗概（必填，简洁结论性描述）' },
        keywords: { type: 'array', items: { type: 'string' }, description: '可选：覆盖更新关键词列表' },
        topicSetId: { type: 'string', description: '可选：指定话题集 ID（默认使用当前会话激活话题集）' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
      required: ['summary'],
    },
  },
  {
    name: 'memory_toolize',
    description:
      '管理当前工作区的统一能力（知识面 .workbuddy/capabilities/<name>.md + 执行面 sm_cap_run）：'
      + '查看能力列表与待接受提案、手工登记/更新能力（register=true）、接受/拒绝提案（accept/decline）、启停（enabled）、刷新内置能力（refreshBuiltin）或清理（cleanup）。',
    inputSchema: {
      type: 'object',
      properties: {
        register: { type: 'boolean', description: '登记或更新一条能力' },
        accept: { type: 'boolean', description: '接受待处理知识提案' },
        decline: { type: 'boolean', description: '拒绝待处理知识提案' },
        refreshBuiltin: { type: 'boolean', description: '刷新内置能力并查看健康度' },
        cleanup: { type: 'boolean', description: '清理遗留壳子与过期提案' },
        enabled: { type: 'boolean', description: '启用或停用指定能力（需配合 name）' },
        name: { type: 'string', description: '能力逻辑名（kebab-case，如 git-sync）' },
        title: { type: 'string', description: '人类可读标题' },
        description: { type: 'string', description: '何时使用该能力（路由依据）' },
        entry: { type: 'string', description: '可选：可执行入口命令（留空则为仅知识能力）' },
        doc: { type: 'string', description: '可选：文档路径（相对仓库根，如 docs/git-sync.md）' },
        scope: { type: 'string', description: '可选：适用目录范围（默认当前工作区）' },
        dryRunArg: { type: 'string', description: '可选：预演参数（如 --dry-run）' },
        writeConfirm: { type: 'boolean', description: '真实执行是否需要 confirm=true 确认' },
        skill: { type: 'boolean', description: '显式声明为仅知识能力' },
        runnable: { type: 'boolean', description: '是否允许执行（默认 true）' },
        body: { type: 'string', description: '可选：能力知识面 Markdown 正文（触发条件/步骤/坑/验证）' },
        whenToUse: { type: 'string', description: '可选：兼容旧参数的适用时机说明（路由描述仍以 description 为准）' },
        changelog: { type: 'string', description: '可选：本次更新说明' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选：标签' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
    },
  },
  {
    name: 'sm_cap_doc',
    description:
      '按需读取当前工作区某项统一能力的知识面正文（.workbuddy/capabilities/<name>.md，只读不执行）。'
      + '支持按逻辑名（如 git-sync）读取，也可传 section 只读某个二级标题小节。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '能力名称（逻辑名或 sm_cap_<name>）' },
        section: { type: 'string', description: '可选：只读取指定二级标题小节' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
      required: ['name'],
    },
  },
  {
    name: 'sm_cap_run',
    description:
      '在工作区与 scope 安全门禁内执行一项已启用的统一能力。默认走预演模式（如定义了 dryRunArg）；'
      + '带 writeConfirm 的写操作能力必须显式传 confirm=true 才会真实执行。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '能力名称（逻辑名或 sm_cap_<name>）' },
        dryRun: { type: 'boolean', description: '是否预演（缺省时若能力有 dryRunArg 且未传 confirm=true 则默认预演）' },
        confirm: { type: 'boolean', description: '对 writeConfirm 能力的真实执行确认开关（必须显式传 true）' },
        workspace: { type: 'string', description: '可选：工作区绝对路径' },
      },
      required: ['name'],
    },
  },
]

export interface WorkbuddyToolRunner {
  execute(toolName: string, rawArgs: Record<string, unknown>, callCtx: WorkbuddyToolCallContext): Promise<unknown>
}

export function createWorkbuddyToolRunner(
  store: Store,
  config: WorkbuddyConfig,
  logger: { info: (msg: string) => void; warn: (msg: string) => void },
  providedCtx?: Context,
): WorkbuddyToolRunner {
  const rerankCache: RerankCache | undefined = config.recall.rerank.enabled ? createRerankCache() : undefined
  const writePolicy = collectionWritePolicy(config.recall.profile)

  const toolsConfig: ToolsConfig = {
    rememberEnabled: true,
    recall: {
      maxItems: config.recall.maxItems,
      minScore: config.recall.minScore,
      halfLifeDays: config.recall.halfLifeDays,
      profile: config.recall.profile,
      shadow: config.recall.shadow,
      rerank: config.recall.rerank,
    },
  }

  // Shared core expects a Cordis-shaped ctx. The WorkBuddy LLM bridge projects
  // config.llm into ctx.get('llm'); host-only seams (tool registry / live agents)
  // stay inert. Keep a separate undefined host ctx for DSH-native host actions
  // (e.g. topic-set merge host title renames) that must not run in WorkBuddy.
  const coreCtx: Context = providedCtx ?? createWorkbuddyLlmContext(config)
  const noCtx = undefined as unknown as Context
  const deps: ToolsDeps = {
    ctx: coreCtx,
    store,
    dispatch: {
      ctx: coreCtx,
      store,
      logger,
      planMode: config.route.planProfile,
      driftTurns: config.route.driftTurns,
    },
    model: { ctx: coreCtx, store, logger },
    logger,
  }

  const makeExec = (args: Record<string, unknown>, callCtx: WorkbuddyToolCallContext): ToolExec => {
    const rawWorkspace = typeof args.workspace === 'string' && args.workspace.trim()
      ? args.workspace.trim()
      : (callCtx.cwd || process.env.CODEBUDDY_PROJECT_DIR || process.cwd())
    const workspace = normalizeWorkbuddyCwd(rawWorkspace) ?? rawWorkspace
    const sessionId = callCtx.sessionId || 'wb-default'
    return {
      agent: {
        id: sessionId,
        session: { header: { cwd: workspace } },
      },
    }
  }

  return {
    async execute(toolName: string, rawArgs: Record<string, unknown>, callCtx: WorkbuddyToolCallContext) {
      const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {}
      const exec = makeExec(args, callCtx)

      switch (toolName) {
        case 'memory_remember':
          return executeRemember(deps, writePolicy, {
            text: String(args.text ?? ''),
            ...(typeof args.key === 'string' ? { key: args.key } : {}),
            ...(typeof args.title === 'string' ? { title: args.title } : {}),
            ...(Array.isArray(args.tags) || typeof args.tags === 'string' ? { tags: args.tags as string[] | string } : {}),
            ...(typeof args.collection === 'string' ? { collection: args.collection } : {}),
            ...(typeof args.collectionId === 'string' ? { collectionId: args.collectionId } : {}),
          }, exec)

        case 'memory_recall':
          return executeRecall(deps, toolsConfig, rerankCache, {
            query: String(args.query ?? ''),
            ...(typeof args.limit === 'number' ? { limit: args.limit } : {}),
            ...(typeof args.minScore === 'number' ? { minScore: args.minScore } : {}),
          }, exec)

        case 'memory_history':
          return executeHistory(deps, {
            ...(typeof args.memoryId === 'string' ? { memoryId: args.memoryId } : {}),
            ...(typeof args.key === 'string' ? { key: args.key } : {}),
            ...(typeof args.limit === 'number' ? { limit: args.limit } : {}),
          }, exec)

        case 'memory_topicsets':
          return executeTopicsets(coreCtx, deps, {
            ...(typeof args.topicSetId === 'string' ? { topicSetId: args.topicSetId } : {}),
            ...(typeof args.action === 'string' ? { action: args.action as 'list' | 'activate' | 'deactivate' } : {}),
            ...(typeof args.topicSet === 'string' ? { topicSet: args.topicSet } : {}),
          }, exec)

        case 'memory_new_topicset':
          return executeNewTopicset(deps, {
            title: String(args.title ?? ''),
            ...(Array.isArray(args.tags) || typeof args.tags === 'string' ? { tags: args.tags as string[] | string } : {}),
            ...(typeof args.summary === 'string' ? { summary: args.summary } : {}),
            // WorkBuddy does not expose DSH userQuestions modal for model selection.
            askModel: false,
          }, exec)

        case 'memory_scan':
          return executeScan(deps, exec)

        case 'memory_export':
          return executeExport(deps, exec)

        case 'memory_ui': {
          const result = await executeUi(exec)
          if (result.status === 'ready' && result.url && args.open !== false) {
            const launch = openUrlInBrowser(result.url)
            return { ...result, browserOpened: launch.opened }
          }
          return result
        }

        case 'memory_status': {
          const cwd = exec.agent?.session?.header?.cwd
          const workspaceKey = workspaceKeyOf(cwd)
          const sessionId = String(exec.agent?.id ?? '')
          let memories = 0
          let collections = 0
          for (const [, m] of store.memories.entries()) {
            if (m.workspaceKey === workspaceKey && m.status === 'active') memories += 1
          }
          for (const [, c] of store.memoryCollections.entries()) {
            if (c.workspaceKey === workspaceKey && c.status === 'active') collections += 1
          }
          const topicSets = listTopicSets(store, workspaceKey)
          const routing = sessionId ? getRouting(store, sessionId) : undefined
          const activeCandidate = routing?.activeTopicSetId
            ? store.topicsets.get(routing.activeTopicSetId)
            : undefined
          // Routing is keyed by session id, while status is queried per
          // workspace. Never present another workspace's active set as this
          // workspace's active TopicSet.
          const activeTopic = activeCandidate && activeCandidate.workspaceKey === workspaceKey
            ? activeCandidate
            : undefined
          const suspension = sessionId
            ? stickySuspension(store, sessionId, config.route.driftTurns)
            : undefined
          const requirements = openRequirements(store, workspaceKey).length
          const totalRequirements = [...store.requirements.entries()]
            .filter(([, r]) => r.workspaceKey === workspaceKey).length
          const files = filemapEntries(store, workspaceKey).length
          const capabilities = capabilityRows(store, workspaceKey).filter((e) => e.record.kind !== 'proposal' && e.record.enabled !== false).length
          const wsTopicIds = new Set(topicSets.map(([id]) => id))
          const wsDispatchIds = new Set<string>()
          const wsBranchIds = new Set<string>()
          let subagentDispatches = 0
          for (const [dispatchId, d] of store.dispatches.entries()) {
            if ((d.topicSetId && wsTopicIds.has(d.topicSetId)) || d.tags.includes('ws:' + workspaceKey)) {
              subagentDispatches += 1
              wsDispatchIds.add(dispatchId)
              if (d.branchSessionId) wsBranchIds.add(d.branchSessionId)
            }
          }
          const episodes = [...store.episodes.entries()]
            .filter(([, ep]) => ep.topicSetId !== undefined && wsTopicIds.has(ep.topicSetId)).length
          const signals = [...store.signals.entries()]
            .filter(([, row]) => row.workspaceKey === workspaceKey).length
          const openQuestions = [...store.questions.entries()]
            .filter(([, row]) => row.status === 'open'
              && ((row.topicSetId !== undefined && wsTopicIds.has(row.topicSetId))
                || (row.dispatchId !== undefined && wsDispatchIds.has(row.dispatchId))
                || wsBranchIds.has(row.branchSessionId))).length
          const hot = sessionId ? store.hotcache.get(sessionId) : undefined
          const webui = getWebui()
          return {
            status: 'ok' as const,
            workspaceKey,
            storePath: config.storePath,
            memories,
            collections,
            topicSets: topicSets.length,
            activeTopicSet: routing?.activeTopicSetId && activeTopic
              ? {
                  id: routing.activeTopicSetId,
                  title: activeTopic?.title ?? '',
                  driftCount: routing.driftCount ?? 0,
                  suspended: Boolean(suspension?.suspended),
                }
              : null,
            openRequirements: requirements,
            totalRequirements,
            episodes,
            signals,
            openQuestions,
            lastMaintainedSeq: hot?.lastMaintainedSeq ?? null,
            filemapEntries: files,
            capabilities,
            subagentDispatches,
            guardHubReadonly: config.guard.hubReadonly,
            recallProfile: config.recall.profile,
            topicPlanProfile: config.route.planProfile,
            llm: {
              enabled: config.llm.enabled,
              configured: Boolean(config.llm.enabled && config.llm.baseUrl.trim() && config.llm.model.trim()),
              model: config.llm.model,
              hasApiKey: Boolean(config.llm.apiKey),
            },
            webui: webui?.enabled
              ? { enabled: true, url: webui.url(sessionId || undefined, workspaceKey) }
              : { enabled: false },
          }
        }

        case 'memory_doctor': {
          const cwd = exec.agent?.session?.header?.cwd
          const workspaceKey = workspaceKeyOf(cwd)
          const report = diagnoseTopicSets(store, { workspaceKey })
          return {
            status: 'ok' as const,
            workspaceKey,
            findingCount: report.findings.length,
            reportText: renderTopicSetDoctorText(report),
          }
        }

        case 'memory_organize': {
          const cwd = exec.agent?.session?.header?.cwd
          const workspaceKey = workspaceKeyOf(cwd)
          const doApply = args.apply === true
          const result = doApply
            ? await applyMemoryOrganize(store, workspaceKey, { logger })
            : await previewMemoryOrganize(store, workspaceKey)
          return {
            status: 'ok' as const,
            mode: doApply ? 'apply' : 'preview',
            reportText: renderMemoryOrganizeReport(result),
            result,
          }
        }

        case 'memory_merge': {
          const doApply = args.apply === true
          const rename = typeof args.rename === 'string' && args.rename.trim() ? args.rename.trim() : undefined
          const result = await mergeTopicSets(
            { ctx: noCtx, store, logger },
            { dryRun: !doApply, ...(rename ? { rename } : {}) },
          )
          return {
            status: result.status,
            mode: doApply ? 'apply' : 'dry-run',
            reportText: renderMergeReport(result),
            totals: result.totals,
            clusters: result.clusters.length,
            emptySets: result.emptySets.length,
            applied: result.applied,
          }
        }

        case 'memory_reqs': {
          const cwd = exec.agent?.session?.header?.cwd
          const workspaceKey = workspaceKeyOf(cwd)
          const sessionId = String(exec.agent?.id ?? 'wb-default')
          const action = String(args.action ?? 'list').toLowerCase()
          if (action === 'add') {
            const reqText = String(args.text ?? '').trim()
            if (!reqText) return { status: 'error' as const, message: 'text 不能为空' }
            const created = await rememberRequirements(store, workspaceKey, [reqText], sessionId, 0, Date.now())
            return {
              status: 'ok' as const,
              action: 'add',
              createdIds: created,
              message: created.length > 0 ? `已登记需求 ${created[0]}` : '当前工作区已存在相同未完成需求，未重复添加。',
            }
          }
          if (action === 'close' || action === 'reopen') {
            const reqId = String(args.id ?? '').trim()
            if (!reqId) return { status: 'error' as const, message: 'id 不能为空' }
            const existing = store.requirements.get(reqId)
            if (!existing || existing.workspaceKey !== workspaceKey) {
              return { status: 'error' as const, message: `当前工作区找不到需求：${reqId}` }
            }
            const nextStatus = action === 'close' ? 'closed' : 'open'
            await store.requirements.update(reqId, (cur) => ({
              ...cur,
              status: nextStatus,
              ...(nextStatus === 'closed' ? { closedAt: Date.now() } : { closedAt: undefined }),
            }))
            return { status: 'ok' as const, action, id: reqId, nextStatus }
          }
          const includeClosed = args.includeClosed === true
          const items = includeClosed
            ? [...store.requirements.entries()]
                .filter(([, r]) => r.workspaceKey === workspaceKey)
                .map(([id, r]) => ({ id, ...r }))
                .sort((a, b) => b.createdAt - a.createdAt)
            : openRequirements(store, workspaceKey).map(([id, r]) => ({ id, ...r }))
          return {
            status: 'ok' as const,
            workspaceKey,
            total: items.length,
            items,
          }
        }

        case 'memory_wrap': {
          const cwd = exec.agent?.session?.header?.cwd
          const workspaceKey = workspaceKeyOf(cwd)
          const sessionId = String(exec.agent?.id ?? 'wb-default')
          const summary = String(args.summary ?? '').trim().slice(0, 1000)
          if (!summary) return { status: 'error' as const, message: 'summary 不能为空' }
          const requestedId = typeof args.topicSetId === 'string' && args.topicSetId.trim() ? args.topicSetId.trim() : undefined
          const targetId = requestedId || getRouting(store, sessionId)?.activeTopicSetId
          if (!targetId) {
            return { status: 'error' as const, message: '当前没有激活的话题集；请先显式激活（@话题集名 / memory_topicsets activate）或传入 topicSetId。' }
          }
          const ts = getTopicSet(store, targetId)
          if (!ts || ts.workspaceKey !== workspaceKey) {
            return { status: 'error' as const, message: `当前工作区找不到话题集：${targetId}` }
          }
          const kw = Array.isArray(args.keywords) ? normalizeTags(args.keywords.map(String)) : undefined
          await updateTopicSetSummary(store, targetId, summary, kw && kw.length > 0 ? kw : undefined)
          return {
            status: 'ok' as const,
            topicSetId: targetId,
            title: ts.title,
            summary,
            ...(kw && kw.length > 0 ? { keywords: kw } : {}),
          }
        }

        case 'memory_toolize': {
          const cwd = exec.agent?.session?.header?.cwd
          return executeToolize(coreCtx, deps, {
            ...(typeof args.accept === 'boolean' ? { accept: args.accept } : {}),
            ...(typeof args.decline === 'boolean' ? { decline: args.decline } : {}),
            ...(typeof args.cleanup === 'boolean' ? { cleanup: args.cleanup } : {}),
            ...(typeof args.refreshBuiltin === 'boolean' ? { refreshBuiltin: args.refreshBuiltin } : {}),
            ...(typeof args.register === 'boolean' ? { register: args.register } : {}),
            ...(typeof args.skill === 'boolean' ? { skill: args.skill } : {}),
            ...(typeof args.enabled === 'boolean' ? { enabled: args.enabled } : {}),
            ...(typeof args.name === 'string' ? { name: args.name } : {}),
            ...(typeof args.title === 'string' ? { title: args.title } : {}),
            ...(typeof args.description === 'string' ? { description: args.description } : {}),
            ...(typeof args.entry === 'string' ? { entry: args.entry } : {}),
            ...(typeof args.doc === 'string' ? { doc: args.doc } : {}),
            ...(typeof args.scope === 'string' ? { scope: args.scope } : (args.register && cwd ? { scope: cwd } : {})),
            ...(typeof args.runnable === 'boolean' ? { runnable: args.runnable } : {}),
            ...(typeof args.dryRunArg === 'string' ? { dryRunArg: args.dryRunArg } : {}),
            ...(typeof args.writeConfirm === 'boolean' ? { writeConfirm: args.writeConfirm } : {}),
            ...(typeof args.body === 'string' ? { body: args.body } : {}),
            ...(typeof args.whenToUse === 'string' ? { whenToUse: args.whenToUse } : {}),
            ...(typeof args.changelog === 'string' ? { changelog: args.changelog } : {}),
            ...(Array.isArray(args.tags) ? { tags: args.tags.map(String) } : {}),
          }, exec)
        }

        case 'sm_cap_doc': {
          const cwd = exec.agent?.session?.header?.cwd
          const workspaceKey = cwd ? workspaceKeyOf(cwd) : undefined
          return loadCapabilityDoc(
            store,
            workspaceKey,
            String(args.name ?? ''),
            typeof args.section === 'string' ? args.section : undefined,
          )
        }

        case 'sm_cap_run': {
          const cwd = exec.agent?.session?.header?.cwd
          if (!cwd) {
            return { status: 'failed' as const, summary: '无法确定当前工作区（缺少 cwd），已拒绝执行能力。' }
          }
          const workspaceKey = workspaceKeyOf(cwd)
          const rawName = String(args.name ?? '').trim()
          if (!rawName) return { status: 'failed' as const, summary: '缺少能力名称 name。' }
          const logical = capabilityLogicalName(rawName)
          const entry = capabilityRows(store, workspaceKey).find((row) =>
            row.record.name === logical
            || capabilityToolName(row.record.name) === rawName
            || capabilitySkillName(row.record.name) === rawName)
          if (!entry) {
            const other = capabilityRows(store).find((row) =>
              row.record.name === logical || capabilityToolName(row.record.name) === rawName)
            if (other) {
              return {
                status: 'failed' as const,
                code: 'CAPABILITY_WORKSPACE_DENIED',
                summary: `能力「${rawName}」属于其他工作区，当前工作区拒绝执行（工作区隔离）。`,
              }
            }
            return { status: 'failed' as const, summary: `当前工作区找不到能力：${rawName}` }
          }
          if (!capabilityAppliesToWorkspace(entry.record, workspaceKey, entry.row.workspaceKey)) {
            return {
              status: 'failed' as const,
              code: 'CAPABILITY_WORKSPACE_DENIED',
              summary: `能力「${entry.record.name}」不属于当前工作区，已拒绝执行。`,
            }
          }
          if (entry.record.scope && !scopeContains(entry.record.scope, cwd)) {
            return {
              status: 'failed' as const,
              code: 'CAPABILITY_SCOPE_DENIED',
              summary: `当前目录不在能力「${entry.record.name}」的适用范围（${entry.record.scope}）内，已拒绝执行。`,
            }
          }
          const runResult = runCapability(entry.record, {
            ...(typeof args.dryRun === 'boolean' ? { dryRun: args.dryRun } : {}),
            ...(typeof args.confirm === 'boolean' ? { confirm: args.confirm } : {}),
          })
          if (runResult.status !== 'needs-confirm') {
            await bumpCapabilityRun(store, entry.id, runResult).catch(() => {})
          }
          return {
            name: entry.record.name,
            title: entry.record.title,
            ...runResult,
          }
        }

        default:
          throw new Error(`Unknown SuperMemory WorkBuddy tool: ${toolName}`)
      }
    },
  }
}
