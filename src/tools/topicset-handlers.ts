/**
 * Execution handlers for `memory_topicsets`, `memory_new_topicset`, and
 * `memory_set_model`.
 * @module supermemory/tools/topicset-handlers
 */
import type { Context } from '@deepseek-ai/cordis'
import { applyModelSelection, askDefaultModel, enumerateModels } from '../model.ts'
import { mergeTags, normalizeTags, tagsOfBody } from '../retrieval.ts'
import { workspaceKeyOf } from '../store.ts'
import { TOPIC_SET_TITLE_MAX_CHARS, clipEllipsis } from '../title.ts'
import { fillTopicShapeOnCreate, noteTopicSetActivated } from '../topic-shape.ts'
import { deactivateTopicSet, switchTopicSet } from '../topicset-actions.ts'
import { createTopicSet, getRouting, listTopicSets, setRouting } from '../topicsets.ts'
import type { ToolExec, ToolsDeps } from '../tools.ts'

export async function executeTopicsets(
  ctx: Context,
  deps: ToolsDeps,
  args: { topicSetId?: string; action?: 'list' | 'activate' | 'deactivate'; topicSet?: string },
  exec: ToolExec,
) {
  const { store } = deps
  const cwd = exec.agent?.session?.header?.cwd
  if (!cwd) return { items: [], total: 0, status: 'error' as const, message: '无法确定当前工作区。' }
  const workspaceKey = workspaceKeyOf(cwd)
  const sessionId = String(exec.agent?.id ?? '')
  const action = args.action ?? 'list'
  if (action !== 'list' && !sessionId) {
    return { items: [], total: 0, status: 'error' as const, message: '无法确定当前会话，显式激活/取消未执行。' }
  }
  if (action === 'deactivate') {
    const result = await deactivateTopicSet(store, sessionId)
    return { items: [], total: 0, status: 'ok' as const, message: result.message }
  }
  if (action === 'activate') {
    if (!String(args.topicSet ?? '').trim()) {
      return { items: [], total: 0, status: 'error' as const, message: 'action=activate 需要 topicSet=<话题集名称>；未改变激活集。' }
    }
    const result = await switchTopicSet(
      store,
      { sessionId, workspaceKey, name: String(args.topicSet).trim() },
      { ctx, logger: deps.logger },
    )
    const active = getRouting(store, sessionId)?.activeTopicSetId
    return {
      items: [], total: 0,
      status: result.ok ? 'ok' as const : 'error' as const,
      message: result.message,
      ...(active ? { activeTopicSetId: active } : {}),
    }
  }
  const toItem = (id: string, topicSet: {
    title: string
    summary: string
    keywords: string[]
    members: unknown[]
    defaultModel?: { provider: string; model: string }
  }) => ({
    id,
    title: topicSet.title,
    tags: topicSet.keywords,
    summary: topicSet.summary,
    sessions: topicSet.members.length,
    branches: topicSet.members.length,
    ...(topicSet.defaultModel ? { model: `${topicSet.defaultModel.provider}/${topicSet.defaultModel.model}` } : {}),
  })
  if (args.topicSetId) {
    const topicSet = store.topicsets.get(String(args.topicSetId))
    // Explicit-id lookup is still workspace-scoped: a caller must not be able
    // to read a topic set that belongs to another workspace by guessing its id.
    if (!topicSet || topicSet.workspaceKey !== workspaceKey) return { items: [], total: 0 }
    return { items: [toItem(String(args.topicSetId), topicSet)], total: 1 }
  }
  const items = listTopicSets(store, workspaceKey).map(([id, topicSet]) => toItem(id, topicSet))
  return { items, total: items.length }
}

export async function executeNewTopicset(
  deps: ToolsDeps,
  args: { title: string; tags?: string[] | string; summary?: string; askModel?: boolean },
  exec: ToolExec,
) {
  const { store } = deps
  const cwd = exec.agent?.session?.header?.cwd
  const sessionId = String(exec.agent?.id ?? '')
  if (!cwd || !sessionId) return { status: 'error' as const, message: '无法确定当前会话。' }
  const workspaceKey = workspaceKeyOf(cwd)
  let model
  if (args.askModel !== false) {
    model = await askDefaultModel(deps.model, exec.agent)
  }
  const title = clipEllipsis(String(args.title ?? '').trim(), TOPIC_SET_TITLE_MAX_CHARS)
  if (!title.trim()) return { status: 'error' as const, message: '标题不能为空。' }
  const tags = mergeTags(normalizeTags(args.tags), tagsOfBody(`${title} ${args.summary ?? ''}`, { shortFactGuard: false }))
  const topicSetId = await createTopicSet(store, {
    workspaceKey,
    title,
    keywords: tags,
    summary: String(args.summary ?? '').slice(0, 500),
    ...(model ? { defaultModel: model } : {}),
  })
  await setRouting(store, sessionId, { activeTopicSetId: topicSetId, driftCount: 0 })
  const explicitTags = normalizeTags(args.tags)
  if (explicitTags.length === 0 || !String(args.summary ?? '').trim()) {
    try {
      await fillTopicShapeOnCreate(
        { ctx: deps.ctx, store, logger: deps.logger },
        topicSetId,
        '',
        { tags: explicitTags.length === 0, summary: !String(args.summary ?? '').trim() },
      )
    } catch (error) {
      deps.logger.warn('supermemory: topic-set shape generation skipped: ' + String(error).slice(0, 160))
    }
  }
  noteTopicSetActivated({ ctx: deps.ctx, store, logger: deps.logger }, topicSetId)
  const stored = store.topicsets.get(topicSetId)
  return {
    status: 'created' as const,
    topicSetId,
    title: stored?.title ?? title,
    tags: stored?.keywords ?? tags,
    ...(model ? { model: `${model.provider}/${model.model}` } : {}),
  }
}

export async function executeSetModel(
  deps: ToolsDeps,
  args: { topicSetId?: string; branchSessionId?: string; provider?: string; model?: string; reasoningEffort?: string },
) {
  if (!args.provider || !args.model) {
    const { models } = await enumerateModels(deps.ctx)
    return { status: 'catalog' as const, catalog: models.slice(0, 40) }
  }
  if (!args.topicSetId && !args.branchSessionId) {
    return { status: 'error' as const, message: '必须指定 topicSetId 或 branchSessionId。' }
  }
  const result = await applyModelSelection(deps.model, { topicSetId: args.topicSetId, branchSessionId: args.branchSessionId }, {
    provider: String(args.provider),
    model: String(args.model),
    ...(args.reasoningEffort ? { reasoningEffort: String(args.reasoningEffort) } : {}),
  })
  if (result.error) return { status: 'error' as const, message: result.error }
  if (!result.applied) return { status: 'error' as const, message: '未找到目标。' }
  return { status: 'applied' as const, applied: result.applied, live: result.live }
}
