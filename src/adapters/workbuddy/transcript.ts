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
import { existsSync, readFileSync } from 'node:fs'
import { INJECTION_TITLES, injectionTitle, type InjectionKind } from '../../injection-titles.ts'

const INJECTED_PREFIXES = (Object.keys(INJECTION_TITLES) as InjectionKind[]).map((kind) =>
  injectionTitle(kind).toLowerCase(),
)

export interface TranscriptUserMessage {
  seq: number
  text: string
  cwd?: string
}

export interface TranscriptReadResult {
  messages: TranscriptUserMessage[]
  lastLine: number
  cwd?: string
}

const USER_QUERY_TAG_RE = /<user_query\b[^>]*>([\s\S]*?)<\/user_query>/gi
const SYSTEM_REMINDER_BLOCK_RE = /<system[-_]reminder\b[^>]*>[\s\S]*?<\/system[-_]reminder>/gi
const SYSTEM_REMINDER_OPEN_RE = /^\s*<system[-_]reminder\b/i

/**
 * Extract the genuine user text from a WorkBuddy prompt or message string.
 * - If `<user_query>...</user_query>` tags are present, returns only their
 *   joined inner text (completely ignoring surrounding `<system-reminder>`).
 * - Otherwise strips `<system-reminder>...</system-reminder>` blocks.
 * - Returns empty string if only system reminders or SuperMemory cards remain.
 */
export function extractWorkbuddyUserText(raw: string): string {
  const input = String(raw ?? '')
  if (!input.trim()) return ''

  const queryMatches: string[] = []
  for (const match of input.matchAll(USER_QUERY_TAG_RE)) {
    const inner = String(match[1] ?? '').trim()
    if (inner) queryMatches.push(inner)
  }
  let cleaned = queryMatches.length > 0
    ? queryMatches.join('\n')
    : input.replace(SYSTEM_REMINDER_BLOCK_RE, ' ').trim()

  // If an unclosed system-reminder tag dominated the string, drop it completely.
  if (queryMatches.length === 0 && SYSTEM_REMINDER_OPEN_RE.test(cleaned)) {
    return ''
  }

  cleaned = cleaned.trim()
  if (!cleaned) return ''
  const lower = cleaned.toLowerCase()
  if (INJECTED_PREFIXES.some((prefix) => lower.startsWith(prefix))) return ''
  return cleaned
}

function extractTextContent(content: unknown): string {
  if (typeof content === 'string') return extractWorkbuddyUserText(content)
  if (Array.isArray(content)) {
    const rawParts: string[] = []
    for (const block of content) {
      if (typeof block === 'string') {
        if (block.trim()) rawParts.push(block)
      } else if (block && typeof block === 'object') {
        const rec = block as { type?: unknown; text?: unknown }
        if ((rec.type === 'text' || rec.type === 'input_text' || rec.type === undefined) && typeof rec.text === 'string') {
          if (rec.text.trim()) rawParts.push(rec.text)
        }
      }
    }
    if (rawParts.length === 0) return ''

    // First check if any block contains explicit <user_query>...</user_query> tags.
    const joined = rawParts.join('\n')
    if (/<user_query\b/i.test(joined)) {
      return extractWorkbuddyUserText(joined)
    }

    // Otherwise drop pure system-reminder blocks and clean remaining text blocks.
    const userParts = rawParts
      .filter((part) => !SYSTEM_REMINDER_OPEN_RE.test(part))
      .map((part) => extractWorkbuddyUserText(part))
      .filter(Boolean)
    return userParts.join('\n').trim()
  }
  return ''
}

function isUserRecord(obj: Record<string, unknown>): { ok: boolean; text: string } {
  const topRole = typeof obj.role === 'string' ? obj.role.toLowerCase() : ''
  const topType = typeof obj.type === 'string' ? obj.type.toLowerCase() : ''
  const msg = obj.message && typeof obj.message === 'object'
    ? (obj.message as Record<string, unknown>)
    : undefined
  const msgRole = typeof msg?.role === 'string' ? msg.role.toLowerCase() : ''

  const isUser = topRole === 'user' || msgRole === 'user' || topType === 'user' || topType === 'user/message'
  if (!isUser) return { ok: false, text: '' }

  // Skip tool_result user turns (Anthropic/Claude message format carries tool_result blocks under role=user).
  const rawContent = obj.content !== undefined ? obj.content : msg?.content
  if (Array.isArray(rawContent) && rawContent.length > 0) {
    const allToolResults = rawContent.every(
      (b) => b && typeof b === 'object' && (b as { type?: unknown }).type === 'tool_result',
    )
    if (allToolResults) return { ok: false, text: '' }
  }

  const text = extractTextContent(rawContent)
  if (!text) return { ok: false, text: '' }
  return { ok: true, text }
}

/**
 * Read user messages added after 1-based line number `afterLine`.
 * Never throws on missing/malformed files — degrades cleanly to empty result.
 */
export function readWorkbuddyTranscriptIncremental(
  transcriptPath: string | undefined,
  afterLine = 0,
): TranscriptReadResult {
  if (!transcriptPath || !existsSync(transcriptPath)) {
    return { messages: [], lastLine: afterLine }
  }
  try {
    const raw = readFileSync(transcriptPath, 'utf8')
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0)
    const messages: TranscriptUserMessage[] = []
    let latestCwd: string | undefined

    for (let i = 0; i < lines.length; i += 1) {
      const lineNo = i + 1
      if (lineNo <= afterLine) continue
      let obj: unknown
      try {
        obj = JSON.parse(lines[i])
      } catch {
        continue
      }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue
      const rec = obj as Record<string, unknown>
      if (typeof rec.cwd === 'string' && rec.cwd.trim()) {
        latestCwd = rec.cwd.trim()
      }
      const parsed = isUserRecord(rec)
      if (parsed.ok) {
        messages.push({
          seq: lineNo,
          text: parsed.text.slice(0, 2000),
          ...(latestCwd ? { cwd: latestCwd } : {}),
        })
      }
    }

    return {
      messages,
      lastLine: Math.max(afterLine, lines.length),
      ...(latestCwd ? { cwd: latestCwd } : {}),
    }
  } catch {
    return { messages: [], lastLine: afterLine }
  }
}
