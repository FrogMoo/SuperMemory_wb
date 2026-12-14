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
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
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

export interface TranscriptEntry {
  seq: number
  role: 'user' | 'assistant' | 'tool' | 'reasoning'
  kind?: 'call' | 'result'
  name?: string
  status?: string
  timestamp?: string
  text: string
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

const MAX_TOOL_TEXT_CHARS = 8000

function clipToolText(raw: string): string {
  const s = String(raw ?? '').trim()
  if (s.length <= MAX_TOOL_TEXT_CHARS) return s
  return `${s.slice(0, MAX_TOOL_TEXT_CHARS)}\n…（已截断，原文共 ${s.length} 字符）`
}

function stringifyPayload(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2)
      } catch {
        return trimmed
      }
    }
    return trimmed
  }
  if (raw === undefined || raw === null) return ''
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>
    if (typeof rec.text === 'string' && Object.keys(rec).length <= 2) return rec.text
  }
  try {
    return JSON.stringify(raw, null, 2)
  } catch {
    return String(raw)
  }
}

function extractPlainBlocks(content: unknown, isUser: boolean): string {
  if (isUser) return extractTextContent(content)
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    const parts: string[] = []
    for (const block of content) {
      if (typeof block === 'string') {
        if (block.trim()) parts.push(block.trim())
      } else if (block && typeof block === 'object') {
        const rec = block as { type?: unknown; text?: unknown }
        if ((rec.type === 'text' || rec.type === 'output_text' || rec.type === 'input_text' || rec.type === undefined) && typeof rec.text === 'string') {
          if (rec.text.trim()) parts.push(rec.text.trim())
        }
      }
    }
    return parts.join('\n').trim()
  }
  return ''
}

function isSafeSessionSegment(value: string): boolean {
  return Boolean(value) && !value.includes('/') && !value.includes('\\') && !value.includes('..')
}

function isReadableJsonl(filePath: string | undefined): filePath is string {
  if (!filePath || !filePath.toLowerCase().endsWith('.jsonl')) return false
  try {
    return existsSync(filePath) && statSync(filePath).isFile()
  } catch {
    return false
  }
}

/**
 * Locate a WorkBuddy branch/subagent `.jsonl` transcript file on disk.
 * Checks an explicitly recorded `storedPath` first, then scans
 * `~/.workbuddy/projects/<proj>/<hubSessionId>/subagents/<branchSessionId>.jsonl`
 * and `<proj>/* /subagents/<branchSessionId>.jsonl` so already-archived branches
 * work without backfilling.
 */
export function findWorkbuddyBranchTranscript(
  branchSessionId: string,
  opts?: { storedPath?: string; hubSessionId?: string; wbHome?: string },
): string | undefined {
  if (isReadableJsonl(opts?.storedPath)) {
    const base = basename(opts.storedPath)
    if (!branchSessionId || base.includes(branchSessionId) || base.endsWith('.jsonl')) {
      return opts.storedPath
    }
  }
  const cleanBranch = String(branchSessionId ?? '').trim()
  if (!isSafeSessionSegment(cleanBranch)) return undefined
  const targetFile = `${cleanBranch}.jsonl`
  const wbHome = opts?.wbHome?.trim() || process.env.SUPERMEMORY_WB_HOME?.trim() || join(homedir(), '.workbuddy')
  const projectsDir = join(wbHome, 'projects')
  if (!existsSync(projectsDir)) return undefined

  const cleanHub = opts?.hubSessionId?.trim()
  let projDirs: string[] = []
  try {
    projDirs = readdirSync(projectsDir)
  } catch {
    return undefined
  }

  // Fast pass: check direct hub subagents path and top-level project transcript
  for (const proj of projDirs) {
    const projPath = join(projectsDir, proj)
    if (cleanHub && isSafeSessionSegment(cleanHub)) {
      const direct = join(projPath, cleanHub, 'subagents', targetFile)
      if (isReadableJsonl(direct)) return direct
    }
    const topLevel = join(projPath, targetFile)
    if (isReadableJsonl(topLevel)) return topLevel
  }

  // Fallback pass: check all `<proj>/<any-session>/subagents/<branchSessionId>.jsonl`
  for (const proj of projDirs) {
    const projPath = join(projectsDir, proj)
    let sessionDirs: string[] = []
    try {
      sessionDirs = readdirSync(projPath)
    } catch {
      continue
    }
    for (const sess of sessionDirs) {
      const candidate = join(projPath, sess, 'subagents', targetFile)
      if (isReadableJsonl(candidate)) return candidate
    }
  }
  return undefined
}

/**
 * Parse a WorkBuddy session/subagent `.jsonl` transcript into a full
 * chronological conversation timeline (user, assistant, tool calls/results,
 * non-empty reasoning). Never throws.
 */
export function readWorkbuddyFullTranscript(filePath: string): TranscriptEntry[] {
  if (!isReadableJsonl(filePath)) return []
  try {
    const raw = readFileSync(filePath, 'utf8')
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0)
    const entries: TranscriptEntry[] = []
    let seq = 0

    for (const line of lines) {
      let obj: unknown
      try {
        obj = JSON.parse(line)
      } catch {
        continue
      }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue
      const rec = obj as Record<string, unknown>
      const type = typeof rec.type === 'string' ? rec.type.toLowerCase() : ''
      const ts = typeof rec.timestamp === 'string' || typeof rec.timestamp === 'number'
        ? String(rec.timestamp)
        : undefined

      if (type === 'session-meta') continue

      if (type === 'function_call') {
        const name = typeof rec.name === 'string' ? rec.name : 'tool'
        const text = clipToolText(stringifyPayload(rec.arguments))
        entries.push({ seq: ++seq, role: 'tool', kind: 'call', name, ...(ts ? { timestamp: ts } : {}), text })
        continue
      }

      if (type === 'function_call_result') {
        const name = typeof rec.name === 'string' ? rec.name : 'tool'
        const status = typeof rec.status === 'string' ? rec.status : undefined
        const text = clipToolText(stringifyPayload(rec.output))
        entries.push({
          seq: ++seq,
          role: 'tool',
          kind: 'result',
          name,
          ...(status ? { status } : {}),
          ...(ts ? { timestamp: ts } : {}),
          text,
        })
        continue
      }

      if (type === 'reasoning') {
        const text = extractPlainBlocks(rec.content ?? rec.rawContent, false)
        if (text) {
          entries.push({ seq: ++seq, role: 'reasoning', ...(ts ? { timestamp: ts } : {}), text })
        }
        continue
      }

      const msg = rec.message && typeof rec.message === 'object'
        ? (rec.message as Record<string, unknown>)
        : undefined
      const role = String(rec.role ?? msg?.role ?? '').toLowerCase()
      const content = rec.content !== undefined ? rec.content : msg?.content

      if (role === 'user' || type === 'user') {
        // Handle Anthropic-style tool_result arrays inside role=user
        if (Array.isArray(content)) {
          const toolResults = content.filter(
            (b) => b && typeof b === 'object' && (b as { type?: unknown }).type === 'tool_result',
          ) as Array<Record<string, unknown>>
          if (toolResults.length > 0 && toolResults.length === content.length) {
            for (const tr of toolResults) {
              const text = clipToolText(stringifyPayload(tr.content ?? tr.output))
              if (text) {
                entries.push({
                  seq: ++seq,
                  role: 'tool',
                  kind: 'result',
                  name: typeof tr.name === 'string' ? tr.name : 'tool_result',
                  ...(tr.is_error ? { status: 'error' } : {}),
                  ...(ts ? { timestamp: ts } : {}),
                  text,
                })
              }
            }
            continue
          }
        }
        const text = extractPlainBlocks(content, true)
        if (text) {
          entries.push({ seq: ++seq, role: 'user', ...(ts ? { timestamp: ts } : {}), text })
        }
        continue
      }

      if (role === 'assistant' || type === 'assistant') {
        if (Array.isArray(content)) {
          const textParts: string[] = []
          for (const block of content) {
            if (!block || typeof block !== 'object') {
              if (typeof block === 'string' && block.trim()) textParts.push(block.trim())
              continue
            }
            const b = block as Record<string, unknown>
            const bt = String(b.type ?? '').toLowerCase()
            if (bt === 'tool_use') {
              if (textParts.length > 0) {
                entries.push({ seq: ++seq, role: 'assistant', ...(ts ? { timestamp: ts } : {}), text: textParts.join('\n') })
                textParts.length = 0
              }
              entries.push({
                seq: ++seq,
                role: 'tool',
                kind: 'call',
                name: typeof b.name === 'string' ? b.name : 'tool',
                ...(ts ? { timestamp: ts } : {}),
                text: clipToolText(stringifyPayload(b.input)),
              })
            } else if (bt === 'thinking' && typeof b.thinking === 'string' && b.thinking.trim()) {
              entries.push({ seq: ++seq, role: 'reasoning', ...(ts ? { timestamp: ts } : {}), text: b.thinking.trim() })
            } else if (typeof b.text === 'string' && b.text.trim()) {
              textParts.push(b.text.trim())
            }
          }
          if (textParts.length > 0) {
            entries.push({ seq: ++seq, role: 'assistant', ...(ts ? { timestamp: ts } : {}), text: textParts.join('\n') })
          }
        } else {
          const text = extractPlainBlocks(content, false)
          if (text) {
            entries.push({ seq: ++seq, role: 'assistant', ...(ts ? { timestamp: ts } : {}), text })
          }
        }
      }
    }

    return entries
  } catch {
    return []
  }
}
