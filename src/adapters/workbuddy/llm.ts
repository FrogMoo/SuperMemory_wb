/**
 * WorkBuddy external LLM bridge (OpenAI-compatible chat completions).
 *
 * The shared SuperMemory core expects a DSH-like `ctx.get('llm')` runtime
 * (`listProviders` / `listModels` / `stream`) for LLM-assisted features:
 * collection assignment, atomic memory splitting, topic-set shape generation
 * and optional retrieval rerank. WorkBuddy has no such host service, so this
 * adapter projects `config.llm` into that exact minimal seam. Configuration is
 * read live on every call so saving settings in the Web console takes effect
 * without restarting the daemon.
 *
 * It deliberately exposes NO `ctx.tools` registry and NO live agents: host-side
 * tool registration / session lookups remain inert in WorkBuddy, while pure
 * LLM callers keep working. When the setting is disabled or incomplete, the
 * runtime reports no providers/models so every core caller degrades silently
 * to its deterministic heuristic path.
 * @module supermemory/adapters/workbuddy/llm
 */
import type { Context } from '@deepseek-ai/cordis'
import type { WorkbuddyConfig } from './config.ts'

interface ChatTextPart { type?: unknown; text?: unknown }
interface ChatMessageLike { role?: unknown; content?: unknown }
interface StreamChunk { type: 'text-delta'; text: string }
interface StreamOptions {
  system?: unknown
  messages?: unknown
  maxTokens?: unknown
  temperature?: unknown
  signal?: AbortSignal
  [key: string]: unknown
}

function configured(config: WorkbuddyConfig): boolean {
  return Boolean(config.llm.enabled && config.llm.baseUrl.trim() && config.llm.model.trim())
}

/** Append the OpenAI chat-completions path unless the URL already names it. */
export function openAiChatEndpoint(baseUrl: string): string {
  const clean = String(baseUrl ?? '').trim().replace(/\/+$/, '')
  if (!clean) return ''
  if (/\/chat\/completions$/i.test(clean)) return clean
  return `${clean}/chat/completions`
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return content === undefined || content === null ? '' : String(content)
  const parts: string[] = []
  for (const part of content) {
    if (typeof part === 'string') { parts.push(part); continue }
    if (!part || typeof part !== 'object') continue
    const p = part as ChatTextPart
    if (typeof p.text === 'string' && (p.type === undefined || p.type === 'text' || p.type === 'input_text' || p.type === 'output_text')) {
      parts.push(p.text)
    }
  }
  return parts.join('\n')
}

function toOpenAiMessages(options: StreamOptions): Array<{ role: string; content: string }> {
  const out: Array<{ role: string; content: string }> = []
  const system = contentText(options.system)
  if (system.trim()) out.push({ role: 'system', content: system })
  const rawMessages = Array.isArray(options.messages) ? options.messages : []
  for (const raw of rawMessages) {
    if (!raw || typeof raw !== 'object') continue
    const msg = raw as ChatMessageLike
    const role = typeof msg.role === 'string' && msg.role.trim() ? msg.role : 'user'
    const text = contentText(msg.content)
    if (text) out.push({ role, content: text })
  }
  return out
}

function responseText(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const first = choices[0] as { message?: { content?: unknown }; text?: unknown }
  const fromMessage = contentText(first?.message?.content)
  if (fromMessage) return fromMessage
  return typeof first?.text === 'string' ? first.text : ''
}

/**
 * Build the minimal DSH-compatible context expected by shared core modules.
 * A fresh `config` object reference is retained; settings updates mutate it in
 * place, so no restart is required for LLM changes.
 */
export function createWorkbuddyLlmContext(config: WorkbuddyConfig): Context {
  const providerId = 'workbuddy-llm'
  const runtime = {
    listProviders(): Array<{ id: string; name: string }> {
      return configured(config) ? [{ id: providerId, name: 'WorkBuddy 外部轻量模型' }] : []
    },
    async listModels(provider: string): Promise<Array<{ provider: string; id: string; name: string }>> {
      if (provider !== providerId || !configured(config)) return []
      const model = config.llm.model.trim()
      return [{ provider: providerId, id: model, name: model }]
    },
    stream(options: StreamOptions): AsyncIterable<StreamChunk> {
      return (async function* streamChat(): AsyncGenerator<StreamChunk> {
        if (!configured(config)) return
        const endpoint = openAiChatEndpoint(config.llm.baseUrl)
        if (!endpoint) return
        const body: Record<string, unknown> = {
          model: config.llm.model.trim(),
          messages: toOpenAiMessages(options),
          stream: false,
          temperature: typeof options.temperature === 'number' ? options.temperature : 0.2,
        }
        if (typeof options.maxTokens === 'number' && Number.isFinite(options.maxTokens)) {
          body.max_tokens = Math.max(1, Math.min(8192, Math.round(options.maxTokens)))
        }
        const headers: Record<string, string> = { 'content-type': 'application/json' }
        if (config.llm.apiKey.trim()) headers.authorization = `Bearer ${config.llm.apiKey.trim()}`
        let response: Response
        try {
          response = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            ...(options.signal ? { signal: options.signal } : {}),
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          throw new Error(`WorkBuddy LLM request failed: ${message.slice(0, 180)}`)
        }
        if (!response.ok) {
          let detail = ''
          try { detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 240) } catch { /* ignore */ }
          throw new Error(`WorkBuddy LLM HTTP ${response.status}${detail ? `: ${detail}` : ''}`)
        }
        let payload: unknown
        try {
          payload = await response.json()
        } catch {
          throw new Error('WorkBuddy LLM response is not valid JSON')
        }
        const text = responseText(payload)
        if (text) yield { type: 'text-delta', text }
      })()
    },
  }
  const ctx = {
    get(name: string): unknown {
      return name === 'llm' ? runtime : undefined
    },
    // Intentionally empty: shared host-registration helpers treat this as a
    // registry-less host and keep capability definitions durable-only.
    tools: {},
  }
  return ctx as unknown as Context
}
