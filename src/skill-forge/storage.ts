/**
 * Filesystem and store persistence for skills and capability knowledge faces:
 * root resolution, atomic writes, version adoption, archiving, and panel CRUD.
 * @module supermemory/skill-forge/storage
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { ToolMemory } from '../schema.ts'
import type { Store } from '../store.ts'
import {
  applyFactsBlock,
  bodyHashOf,
  buildCapabilitySkill,
  parseSkillMarkdown,
  renderSkillMarkdown,
  skillContentHash,
  splitFactsBlock,
} from './markdown.ts'
import {
  archiveDirForRoot,
  capabilityDocFileName,
  capabilitySkillNames,
  clipDescription,
  isShellSkill,
  isSkillName,
  shortHash,
  skillRowKey,
  versionLine,
  workspaceSkillToken,
} from './naming.ts'
import {
  SKILL_CHANGELOG_MAX,
  SKILL_PREFIX,
  type ArchivedCapabilityDoc,
  type ArchivedCapabilitySkill,
  type ArchivedSkill,
  type CapabilitySkillInput,
  type ParsedSkill,
  type SkillArchiveResult,
  type SkillArchiveRoot,
  type SkillDraft,
  type SkillRootInfo,
  type SkillSourceKind,
  type SkillView,
  type SkillWriteResult,
} from './types.ts'

/** Atomic-ish write: temp file in the same directory, then rename. */
export function writeFileAtomic(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now().toString(36)
  writeFileSync(tmp, text, 'utf8')
  renameSync(tmp, file)
}

/** Nearest ancestor containing `.git` (the host's project-root rule). */
export function findProjectRoot(cwd: string): string | undefined {
  let dir = resolve(cwd)
  for (let depth = 0; depth < 24; depth += 1) {
    try {
      if (existsSync(join(dir, '.git'))) return dir
    } catch { /* unreadable ancestor */ }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return undefined
}

/**
 * Resolve the skill root for one workspace.
 *
 * Priority mirrors the host provider: `<projectRoot>/.dsh/skills` (rank 100) is
 * workspace-scoped, so a git workspace needs no name prefix. Without a git
 * root the user-level `<dshHome>/skills` is shared by every workspace, so
 * generated names carry a workspace token (isolation by namespace).
 */
export function resolveSkillRoot(cwd?: string, dshHome?: string): SkillRootInfo {
  const home = dshHome ?? process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const projectRoot = cwd ? findProjectRoot(cwd) : undefined
  if (projectRoot) {
    return {
      root: join(projectRoot, '.dsh', 'skills'),
      scope: 'project',
      shared: false,
      note: '项目级 skill 目录（<仓库根>/.dsh/skills，宿主本地发现的最高优先级，按工作区隔离）',
    }
  }
  return {
    root: join(home, 'skills'),
    scope: 'user',
    shared: true,
    note: '用户级 skill 目录（<DSH_HOME>/skills；无 git 工作区共用，靠 sm-ws<token>- 前缀隔离）',
  }
}

/** Host directory convention (defaults to DSH `.dsh`; overridden by WorkBuddy adapter to `.workbuddy`). */
let capabilityHostDirName = '.dsh'
let capabilityHostHomeOverride: string | undefined

/**
 * Configure the capability/skill dot-directory name for non-DSH hosts
 * (e.g. `setCapabilityHostDir('.workbuddy', join(homedir(), '.workbuddy'))`).
 * DSH never calls this and retains its `.dsh` / `DSH_HOME` convention.
 */
export function setCapabilityHostDir(dirName: string, defaultHome?: string): void {
  const clean = String(dirName ?? '').trim()
  if (clean) capabilityHostDirName = clean
  capabilityHostHomeOverride = defaultHome
}

/**
 * R52: capability KNOWLEDGE lives outside every skill provider root.
 *
 * Workspace: `<repo>/.dsh/capabilities/<name>.md` (or `<repo>/.workbuddy/capabilities/<name>.md` under WorkBuddy).
 * No git root: `<HOST_HOME>/capabilities/<workspace-token>/<name>.md`, so the
 * shared user root stays workspace-isolated without a skill-looking directory.
 */
export function resolveCapabilityRoot(workspaceKey: string | undefined, dshHome?: string): SkillRootInfo {
  const key = String(workspaceKey ?? '').trim()
  const home = dshHome ?? capabilityHostHomeOverride ?? process.env.DSH_HOME ?? join(homedir(), capabilityHostDirName)
  const projectRoot = key ? findProjectRoot(key) : undefined
  if (projectRoot) {
    return {
      root: join(projectRoot, capabilityHostDirName, 'capabilities'),
      scope: 'project',
      shared: false,
      note: `工作区能力知识面（<仓库根>/${capabilityHostDirName}/capabilities，不在任何 skill provider 扫描根内）`,
    }
  }
  const token = workspaceSkillToken(key || 'unknown')
  return {
    root: join(home, 'capabilities', token),
    scope: 'user',
    shared: false,
    token,
    note: `用户级能力知识面（${home}/capabilities/<workspace-token>；无 git 工作区按工作区隔离）`,
  }
}

/** Absolute path of one capability knowledge file. */
export function capabilityDocPath(root: string, name: string): string {
  return join(root, capabilityDocFileName(name))
}

/** Find and parse one capability knowledge file (missing/invalid = undefined). */
export function findCapabilityDoc(root: string, name: string): { path: string; parsed: ParsedSkill } | undefined {
  const file = capabilityDocPath(root, name)
  if (!existsSync(file)) return undefined
  try {
    const parsed = parseSkillMarkdown(readFileSync(file, 'utf8'), 'sm-' + capabilityDocFileName(name).slice(0, -3))
    if (!parsed) return undefined
    return { path: file, parsed }
  } catch {
    return undefined
  }
}

/** Read one capability body (frontmatter stripped) for the panel editor. */
export function readCapabilityDocBody(root: string, name: string): string | undefined {
  return findCapabilityDoc(root, name)?.parsed.body
}

/**
 * R54: sm-version of ONE knowledge-face file (0 when missing/unparsable).
 */
export function readSkillVersionAt(file: string): number {
  const path = String(file ?? '').trim()
  if (!path || !existsSync(path)) return 0
  try {
    const parsed = parseSkillMarkdown(readFileSync(path, 'utf8'), '')
    return parsed && Number.isFinite(parsed.version) ? Math.max(0, Math.floor(parsed.version)) : 0
  } catch { return 0 }
}

/**
 * R54: archived knowledge-face files that can restore one capability's version.
 */
export function archivedCapabilityDocFiles(root: string, name: string, skillsRoot?: string): string[] {
  const out: string[] = []
  const slug = capabilityDocFileName(name).replace(/\.md$/, '')
  const docArchive = archiveDirForRoot(root)
  try {
    if (existsSync(docArchive)) {
      for (const entry of readdirSync(docArchive)) {
        if (!entry.endsWith('.md')) continue
        const base = entry.slice(0, -3)
        if (base === slug || base.startsWith(slug + '-cap-')) out.push(join(docArchive, entry))
      }
    }
  } catch { /* an unreadable archive contributes nothing */ }
  if (skillsRoot) {
    const skillsArchive = archiveDirForRoot(skillsRoot)
    const skillName = capabilitySkillNames(name).skillName
    try {
      if (existsSync(skillsArchive)) {
        for (const entry of readdirSync(skillsArchive)) {
          if (entry !== skillName && !entry.startsWith(skillName + '-cap-') && !entry.startsWith(skillName + '-dup-')) continue
          const file = join(skillsArchive, entry, 'SKILL.md')
          if (existsSync(file)) out.push(file)
        }
      }
    } catch { /* same */ }
  }
  return out
}

/**
 * R54: rewrite one capability knowledge face at a MONOTONIC version.
 */
export function adoptCapabilityDocVersion(options: {
  path: string
  name: string
  title: string
  tags?: string[]
  version: number
  /** One changelog line explaining WHY the version moved (newest first). */
  changelogLine: string
  /** Optional extra history (e.g. the archived file's changelog), oldest text last. */
  extraChangelog?: string[]
  now?: number
}): { status: 'adopted' | 'unchanged' | 'error'; version: number; path: string; bodyHash?: string; factsHash?: string; message: string } {
  const path = String(options.path ?? '').trim()
  const version = Math.max(1, Math.floor(Number(options.version) || 1))
  const line = String(options.changelogLine ?? '').trim().slice(0, 200)
  if (!path || !existsSync(path)) return { status: 'error', version, path, message: '知识面文件不存在：' + (path || '（未生成）') }
  let parsed: ParsedSkill | undefined
  try { parsed = parseSkillMarkdown(readFileSync(path, 'utf8'), capabilitySkillNames(options.name).skillName) } catch { parsed = undefined }
  if (!parsed) return { status: 'error', version, path, message: '知识面文件解析失败：' + path }
  const history = [...new Set([line, ...(options.extraChangelog ?? []), ...parsed.changelog].filter(Boolean))]
  if (parsed.version >= version && parsed.changelog[0] === line) {
    return { status: 'unchanged', version: parsed.version, path, ...(parsed.bodyHash ? { bodyHash: parsed.bodyHash } : {}), ...(parsed.factsHash ? { factsHash: parsed.factsHash } : {}), message: '版本已对齐，未改写。' }
  }
  const nextVersion = Math.max(parsed.version, version)
  const draft: SkillDraft = {
    name: parsed.name,
    title: options.title || parsed.name,
    description: parsed.description,
    ...(parsed.whenToUse ? { whenToUse: parsed.whenToUse } : {}),
    tags: (options.tags && options.tags.length > 0 ? options.tags : ['skill', 'capability']).slice(0, 8),
    body: parsed.body,
    ...(parsed.taskKey ? { taskKey: parsed.taskKey } : {}),
    source: { kind: 'capability', key: 'capability/' + options.name, label: options.title, occurrences: Math.max(1, parsed.occurrences) },
  }
  try {
    writeFileAtomic(path, renderSkillMarkdown(draft, {
      version: nextVersion,
      updatedAt: options.now ?? Date.now(),
      renderedHash: skillContentHash(parsed.description, parsed.body),
      changelog: history,
      enabled: parsed.enabled,
      ...(parsed.bodyHash ? { bodyHash: parsed.bodyHash } : {}),
      ...(parsed.factsHash ? { factsHash: parsed.factsHash } : {}),
    }))
  } catch (error) {
    return { status: 'error', version, path, message: '写入知识面失败：' + String(error).slice(0, 160) }
  }
  return {
    status: 'adopted',
    version: nextVersion,
    path,
    ...(parsed.bodyHash ? { bodyHash: parsed.bodyHash } : {}),
    ...(parsed.factsHash ? { factsHash: parsed.factsHash } : {}),
    message: '知识面版本对齐为 v' + nextVersion + '。',
  }
}

interface ArchiveManifest {
  version: number
  entries: Array<Omit<ArchivedSkill, 'root' | 'from'> & { from: string }>
}

function readArchiveManifest(file: string): ArchiveManifest {
  if (!existsSync(file)) return { version: 1, entries: [] }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as ArchiveManifest
    if (parsed && Array.isArray(parsed.entries)) return { version: 1, entries: parsed.entries }
  } catch { /* rebuild from this run */ }
  return { version: 1, entries: [] }
}

/**
 * Archive one capability knowledge FILE (never hard-delete): move
 * `<root>/<name>.md` to `<root>-archive/<name>.md` and append a manifest row.
 */
export async function archiveCapabilityDoc(root: string, name: string, options: { now?: number; reason?: string } = {}): Promise<ArchivedCapabilityDoc | undefined> {
  const from = capabilityDocPath(root, name)
  if (!existsSync(from)) return undefined
  const archiveDir = archiveDirForRoot(root)
  mkdirSync(archiveDir, { recursive: true })
  const now = options.now ?? Date.now()
  let target = join(archiveDir, capabilityDocFileName(name))
  if (existsSync(target)) target = join(archiveDir, capabilityDocFileName(name).replace(/\.md$/, '') + '-cap-' + shortHash(from + ':' + now, 4) + '.md')
  try { renameSync(from, target) } catch { return undefined }
  const record: ArchivedCapabilityDoc = {
    root,
    name,
    from,
    archivePath: target,
    archivedAt: now,
    reason: options.reason ?? '能力删除：知识面文件归档（可回滚，不硬删）',
  }
  const manifestFile = join(archiveDir, 'manifest.json')
  const manifest = readArchiveManifest(manifestFile)
  manifest.entries.push({
    name,
    archivePath: target,
    version: 0,
    description: '',
    archivedAt: now,
    reason: record.reason,
    from,
  })
  try { writeFileAtomic(manifestFile, JSON.stringify({ version: 1, entries: manifest.entries.slice(-500) }, null, 2)) } catch { /* archive dir moved */ }
  return record
}

/** Read every generated skill bundle under one root. */
export function readSkillFiles(root: string): Array<{ name: string; path: string; parsed: ParsedSkill }> {
  const out: Array<{ name: string; path: string; parsed: ParsedSkill }> = []
  if (!existsSync(root)) return out
  let entries: string[]
  try { entries = readdirSync(root) } catch { return out }
  for (const entry of entries) {
    if (!entry.startsWith(SKILL_PREFIX)) continue
    const dir = join(root, entry)
    try {
      if (!statSync(dir).isDirectory()) continue
    } catch { continue }
    const file = join(dir, 'SKILL.md')
    if (!existsSync(file)) continue
    let text: string
    try { text = readFileSync(file, 'utf8') } catch { continue }
    const parsed = parseSkillMarkdown(text, entry)
    if (!parsed) continue
    out.push({ name: parsed.name, path: file, parsed })
  }
  return out
}

/** Find one generated skill by name under a root. */
export function findSkillFile(root: string, name: string): { path: string; parsed: ParsedSkill } | undefined {
  // Never let a caller-supplied name escape the skill root (panel/tool input).
  if (!isSkillName(name)) return undefined
  const file = join(root, name, 'SKILL.md')
  if (!existsSync(file)) return undefined
  try {
    const parsed = parseSkillMarkdown(readFileSync(file, 'utf8'), name)
    return parsed ? { path: file, parsed } : undefined
  } catch {
    return undefined
  }
}

/** Auto-generated files only (manual register never consumes the cap). */
export function countAutoSkills(entries: Array<{ name: string; parsed: ParsedSkill }>, sharedToken?: string): number {
  return entries.filter((entry) =>
    entry.parsed.source !== 'manual'
    && (!sharedToken || entry.name.startsWith('sm-' + sharedToken + '-'))).length
}

/** Upsert the durable mirror row (kind='knowledge'; never touched by composites). */
async function putSkillRow(
  store: Store,
  key: string,
  workspaceKey: string,
  draft: SkillDraft,
  path: string,
  useCount: number,
  _version: number,
  createdAt: number,
  status: 'active' | 'retired',
): Promise<void> {
  const row: ToolMemory = {
    workspaceKey,
    kind: 'knowledge',
    title: draft.title,
    tags: draft.tags.slice(0, 8),
    trigger: draft.source.key ?? ('skill/' + draft.name),
    description: clipDescription(draft.description),
    entry: '',
    useCount,
    status,
    createdAt,
    skillPath: path,
    enabled: status === 'active',
    loadCount: 0,
    runCount: 0,
    source: draft.source.kind === 'manual' ? 'manual' : 'auto',
    ...(draft.taskKey ? { taskKey: draft.taskKey } : {}),
    entryDraft: '',
    entryVerified: false,
  }
  await store.toolMemory.put(key, row)
}

/**
 * Write/update one skill. The FILE is authoritative; the store row only mirrors
 * version/useCount/status.
 */
export async function persistSkillDraft(
  store: Store,
  workspaceKey: string,
  draft: SkillDraft,
  options: { root: string; now?: number; changelog?: string },
): Promise<SkillWriteResult> {
  if (!isSkillName(draft.name)) {
    return { status: 'error', name: draft.name, version: 0, message: 'skill 名不是合法 kebab-case：' + draft.name }
  }
  const now = options.now ?? Date.now()
  const key = skillRowKey(workspaceKey, draft.name)
  const row = store.toolMemory.get(key)
  const existing = findSkillFile(options.root, draft.name)
  const body = draft.body.trim()
  const description = clipDescription(draft.description)
  const nextHash = skillContentHash(description, body)
  let version = Math.max(existing?.parsed.version ?? 0, 1)
  let changelog = existing?.parsed.changelog ?? []
  const useCount = row?.useCount ?? 0
  const path = join(options.root, draft.name, 'SKILL.md')

  if (existing) {
    const same = existing.parsed.description === description && existing.parsed.body === body
    if (same) {
      if (existing.parsed.occurrences !== Math.max(0, draft.source.occurrences)) {
        try {
          writeFileAtomic(path, renderSkillMarkdown({ ...draft, description }, {
            version, updatedAt: now, renderedHash: nextHash, changelog, enabled: existing.parsed.enabled,
          }))
        } catch { /* statistics are advisory; keep the existing file */ }
      }
      await putSkillRow(store, key, workspaceKey, draft, path, useCount, version, row?.createdAt ?? now, existing.parsed.enabled ? 'active' : 'retired')
      return { status: 'unchanged', name: draft.name, version, path, message: '内容相同，未升版。' }
    }
    const humanEdited = Boolean(existing.parsed.renderedHash)
      && existing.parsed.renderedHash !== skillContentHash(existing.parsed.description, existing.parsed.body)
    if (humanEdited) {
      await putSkillRow(store, key, workspaceKey, { ...draft, description: existing.parsed.description }, path, useCount, version, row?.createdAt ?? now, existing.parsed.enabled ? 'active' : 'retired')
      return { status: 'preserved', name: draft.name, version, path, message: '检测到人工编辑，保留正文，仅更新统计。' }
    }
    version += 1
    changelog = [versionLine(version, options.changelog ?? '重复事务有新样本，刷新生成内容'), ...changelog].slice(0, SKILL_CHANGELOG_MAX)
  } else {
    version = Math.max(1, version)
    changelog = [versionLine(version, options.changelog ?? ('首次生成（' + draft.source.label + '，出现 ' + draft.source.occurrences + ' 次）')), ...changelog].slice(0, SKILL_CHANGELOG_MAX)
  }
  try {
    writeFileAtomic(path, renderSkillMarkdown({ ...draft, description }, { version, updatedAt: now, renderedHash: nextHash, changelog, enabled: true }))
  } catch (error) {
    return { status: 'error', name: draft.name, version, path, message: '写入 SKILL.md 失败：' + String(error).slice(0, 160) }
  }
  await putSkillRow(store, key, workspaceKey, draft, path, useCount, version, row?.createdAt ?? now, 'active')
  return { status: existing ? 'updated' : 'created', name: draft.name, version, path, message: existing ? '已升版。' : '已生成。' }
}

function normalizeDir(path: string): string {
  return resolve(String(path ?? '')).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

/** Skill path of a mirror row: dedicated column, legacy path entry, or JSON. */
function skillPathOfMirrorRow(row: ToolMemory): string {
  if (typeof row.skillPath === 'string' && row.skillPath) return row.skillPath
  const entry = String(row.entry ?? '')
  if (!entry.startsWith('{')) return entry
  try {
    const parsed = JSON.parse(entry) as Record<string, unknown>
    const path = parsed.skillPath ?? parsed.entryPath
    return typeof path === 'string' ? path : ''
  } catch {
    return ''
  }
}

/** Retire the durable mirror row of an archived skill (best effort). */
async function retireSkillRow(store: Store, fromDir: string): Promise<void> {
  const marker = normalizeDir(fromDir) + '/'
  const target = normalizeDir(join(fromDir, 'SKILL.md'))
  for (const [key, row] of store.toolMemory.entries()) {
    if (row.kind !== 'skill' && row.kind !== 'knowledge') continue
    const entry = normalizeDir(skillPathOfMirrorRow(row))
    if (!entry) continue
    if (entry !== target && !entry.startsWith(marker)) continue
    try {
      await store.toolMemory.update(key, (record) => ({ ...record, status: 'retired', enabled: false }))
    } catch { /* advisory */ }
  }
}

/**
 * Archive auto-generated tool-sequence shells under every given root.
 */
export async function archiveShellSkills(options: {
  roots: string[]
  store?: Store
  now?: number
  dryRun?: boolean
}): Promise<SkillArchiveResult> {
  const now = options.now ?? Date.now()
  const dryRun = Boolean(options.dryRun)
  const archived: ArchivedSkill[] = []
  const rootReports: SkillArchiveRoot[] = []
  let totalScanned = 0
  for (const root of [...new Set(options.roots)]) {
    const entries = readSkillFiles(root)
    const report: SkillArchiveRoot = { root, scanned: entries.length, archived: 0, skippedManual: 0, skippedOther: 0 }
    totalScanned += entries.length
    const archiveDir = archiveDirForRoot(root)
    const toArchive: Array<{ name: string; parsed: ParsedSkill; from: string }> = []
    for (const entry of entries) {
      if (!isShellSkill(entry.parsed)) {
        if (entry.parsed.source === 'manual') report.skippedManual += 1
        else report.skippedOther += 1
        continue
      }
      toArchive.push({ name: entry.name, parsed: entry.parsed, from: dirname(entry.path) })
    }
    if (toArchive.length === 0) {
      rootReports.push(report)
      continue
    }
    if (!dryRun) mkdirSync(archiveDir, { recursive: true })
    const manifestFile = join(archiveDir, 'manifest.json')
    const manifest = readArchiveManifest(manifestFile)
    for (const item of toArchive) {
      let target = join(archiveDir, item.name)
      if (existsSync(target)) target = join(archiveDir, item.name + '-dup-' + shortHash(root + ':' + now + ':' + item.name, 4))
      if (!dryRun) {
        try {
          renameSync(item.from, target)
        } catch {
          report.skippedOther += 1
          continue
        }
      }
      const record: ArchivedSkill = {
        root,
        name: item.name,
        from: item.from,
        archivePath: target,
        version: item.parsed.version,
        description: item.parsed.description,
        archivedAt: now,
        reason: '自动生成的工具序列壳子（R48 清理：归档保留，可回滚）',
      }
      archived.push(record)
      report.archived += 1
      manifest.entries.push({
        name: record.name,
        archivePath: record.archivePath,
        version: record.version,
        description: record.description,
        archivedAt: record.archivedAt,
        reason: record.reason,
        from: record.from,
      })
      if (options.store !== undefined) await retireSkillRow(options.store, item.from)
    }
    if (!dryRun && manifest.entries.length > 0) {
      try { writeFileAtomic(manifestFile, JSON.stringify({ version: 1, entries: manifest.entries.slice(-500) }, null, 2)) } catch { /* archive files still moved */ }
    }
    rootReports.push(report)
  }
  return {
    archived,
    roots: rootReports,
    totalScanned,
    totalArchived: archived.length,
    dryRun,
  }
}

/**
 * Every skill root this machine is likely to have used: <DSH_HOME>/skills plus
 * `<project>/.dsh/skills` for every workspace key found in the store and the
 * caller's cwd. Missing roots are ignored.
 */
export function discoverSkillRoots(options: {
  dshHome?: string
  store?: Store
  workspaces?: string[]
  cwd?: string
} = {}): string[] {
  const dshHome = options.dshHome ?? process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const workspaces = new Set<string>()
  if (options.cwd) workspaces.add(resolve(options.cwd))
  for (const workspace of options.workspaces ?? []) if (workspace) workspaces.add(workspace)
  const store = options.store as unknown as Record<string, { entries?: () => IterableIterator<[string, unknown]> }> | undefined
  if (store) {
    for (const table of ['memories', 'signals', 'toolMemory', 'filemap', 'topicsets']) {
      const handle = store[table]
      if (!handle || typeof handle.entries !== 'function') continue
      try {
        for (const [, row] of handle.entries()) {
          const workspaceKey = (row as { workspaceKey?: unknown } | null | undefined)?.workspaceKey
          if (typeof workspaceKey === 'string' && workspaceKey.length > 0) workspaces.add(workspaceKey)
        }
      } catch { /* one broken table never blocks discovery */ }
    }
  }
  const roots = new Set<string>()
  roots.add(join(dshHome, 'skills'))
  for (const workspace of workspaces) {
    const projectRoot = findProjectRoot(workspace) ?? (existsSync(join(workspace, '.git')) ? workspace : undefined)
    if (projectRoot) roots.add(join(projectRoot, '.dsh', 'skills'))
  }
  const seen = new Set<string>()
  const out: string[] = []
  for (const root of roots) {
    let key: string
    try { key = normalizeDir(root) } catch { continue }
    if (seen.has(key)) continue
    seen.add(key)
    try {
      if (existsSync(root) && statSync(root).isDirectory()) out.push(root)
    } catch { /* unreadable root is skipped */ }
  }
  return out.sort()
}

/** List generated skills of one workspace (files first, store row overlaid). */
export function listSkills(store: Store, workspaceKey: string, scope: SkillRootInfo): SkillView[] {
  const token = scope.shared ? workspaceSkillToken(workspaceKey) : undefined
  const views: SkillView[] = []
  for (const entry of readSkillFiles(scope.root)) {
    if (token && !entry.name.startsWith('sm-' + token + '-')) continue
    const key = skillRowKey(workspaceKey, entry.name)
    const row = store.toolMemory.get(key)
    views.push({
      name: entry.parsed.name,
      title: row?.title || entry.parsed.name,
      description: entry.parsed.description,
      ...(entry.parsed.whenToUse ? { whenToUse: entry.parsed.whenToUse } : {}),
      version: entry.parsed.version,
      useCount: row?.useCount ?? 0,
      enabled: entry.parsed.enabled,
      status: row?.status === 'retired' ? 'retired' : 'active',
      path: entry.path,
      ...(entry.parsed.source ? { source: entry.parsed.source } : {}),
      occurrences: entry.parsed.occurrences,
      updatedAt: entry.parsed.updatedAt,
      changelog: entry.parsed.changelog,
    })
  }
  return views.sort((left, right) => left.name.localeCompare(right.name))
}

/** Rewrite one file's frontmatter in place (body preserved). */
function rewriteFrontmatter(file: string, parsed: ParsedSkill, patch: { enabled?: boolean; description?: string; whenToUse?: string; changelogLine?: string }): ParsedSkill {
  const version = parsed.version + 1
  const changelog = [versionLine(version, patch.changelogLine ?? '更新 skill 元数据'), ...parsed.changelog].slice(0, SKILL_CHANGELOG_MAX)
  const description = clipDescription(patch.description ?? parsed.description)
  const renderedHash = parsed.renderedHash ?? skillContentHash(description, parsed.body)
  const text = renderSkillMarkdown({
    name: parsed.name,
    title: parsed.name,
    description,
    ...(patch.whenToUse ?? parsed.whenToUse ? { whenToUse: patch.whenToUse ?? parsed.whenToUse } : {}),
    tags: [],
    body: parsed.body,
    ...(parsed.taskKey ? { taskKey: parsed.taskKey } : {}),
    source: { kind: (parsed.source as SkillSourceKind) ?? 'manual', label: parsed.source ?? 'manual', occurrences: parsed.occurrences },
  }, {
    version,
    updatedAt: Date.now(),
    renderedHash,
    changelog,
    enabled: patch.enabled ?? parsed.enabled,
  })
  writeFileAtomic(file, text)
  const reparsed = parseSkillMarkdown(text, parsed.name)
  if (!reparsed) throw new Error('回写后的 SKILL.md 解析失败')
  return reparsed
}

/** Enable/disable one generated skill (host honors disable-model-invocation). */
export async function setSkillEnabled(
  store: Store,
  workspaceKey: string,
  scope: SkillRootInfo,
  name: string,
  enabled: boolean,
): Promise<SkillWriteResult> {
  if (!isSkillName(name)) return { status: 'error', name, version: 0, message: 'skill 名不合法：' + name }
  const found = findSkillFile(scope.root, name)
  if (!found) return { status: 'error', name, version: 0, message: '找不到该 skill 文件：' + name }
  try {
    const parsed = rewriteFrontmatter(found.path, found.parsed, {
      enabled,
      changelogLine: enabled ? '启用（模型可见）' : '停用（模型不可见）',
    })
    const key = skillRowKey(workspaceKey, name)
    const row = store.toolMemory.get(key)
    if (row) await store.toolMemory.update(key, (record) => ({ ...record, status: enabled ? 'active' : 'retired' }))
    return { status: 'updated', name, version: parsed.version, path: found.path, message: enabled ? '已启用。' : '已停用。' }
  } catch (error) {
    return { status: 'error', name, version: 0, message: '更新失败：' + String(error).slice(0, 160) }
  }
}

/** Update the routing description of one generated skill. */
export async function updateSkillDescription(
  store: Store,
  workspaceKey: string,
  scope: SkillRootInfo,
  name: string,
  description: string,
): Promise<SkillWriteResult> {
  if (!isSkillName(name)) return { status: 'error', name, version: 0, message: 'skill 名不合法：' + name }
  const found = findSkillFile(scope.root, name)
  if (!found) return { status: 'error', name, version: 0, message: '找不到该 skill 文件：' + name }
  try {
    const parsed = rewriteFrontmatter(found.path, found.parsed, {
      description,
      changelogLine: '更新路由描述（description）',
    })
    const key = skillRowKey(workspaceKey, name)
    const row = store.toolMemory.get(key)
    if (row) await store.toolMemory.update(key, (record) => ({ ...record, description: parsed.description }))
    return { status: 'updated', name, version: parsed.version, path: found.path, message: '描述已更新。' }
  } catch (error) {
    return { status: 'error', name, version: 0, message: '更新失败：' + String(error).slice(0, 160) }
  }
}

/** Count one model-side skill load. Best-effort. */
export async function bumpSkillUse(store: Store, workspaceKey: string, name: string): Promise<boolean> {
  const key = skillRowKey(workspaceKey, name)
  const row = store.toolMemory.get(key)
  if (!row || row.kind !== 'skill') return false
  await store.toolMemory.update(key, (record) => ({ ...record, useCount: record.useCount + 1 }))
  return true
}

/**
 * Write/update one capability's knowledge file using facts-block merge.
 */
export async function upsertCapabilitySkill(options: {
  store: Store
  workspaceKey: string
  root: string
  input: CapabilitySkillInput
  draftBody?: string
  now?: number
  changelog?: string
  previousBodyHash?: string
}): Promise<SkillWriteResult & { bodyHash?: string; factsHash?: string; body?: string; factsBlock?: string }> {
  const now = options.now ?? Date.now()
  const bundle = buildCapabilitySkill(options.input)
  const found = findCapabilityDoc(options.root, options.input.name)
  const factsBlock = bundle.factsBlock
  const nextProse = found ? splitFactsBlock(found.parsed.body).prose : String(options.draftBody ?? '').trim() || bundle.prose
  const bodyHash = bodyHashOf(nextProse)
  const nextBody = applyFactsBlock(nextProse, factsBlock)
  const description = clipDescription(options.input.description || bundle.description)
  const path = capabilityDocPath(options.root, options.input.name)
  const humanEdited = Boolean(found && options.previousBodyHash && bodyHashOf(found.parsed.body) !== options.previousBodyHash)
  if (found && found.parsed.body === nextBody && found.parsed.description === description) {
    return { status: 'unchanged', name: bundle.name, version: found.parsed.version, path, message: '内容与事实块均未变化，未升版。', bodyHash, factsHash: bundle.factsHash, body: nextBody, factsBlock }
  }
  const recordedVersion = Math.max(1, Number(options.input.version) || 1)
  const version = found ? Math.max(found.parsed.version, recordedVersion) + 1 : recordedVersion
  const line = String(options.changelog ?? '').trim().slice(0, 200)
    || (found ? '刷新事实块/路由描述（正文人工散文保留）' : '生成能力知识面（六节 + 事实块）')
  const changelog = [versionLine(version, line), ...(found?.parsed.changelog ?? [])].slice(0, SKILL_CHANGELOG_MAX)
  const draft: SkillDraft = {
    name: bundle.name,
    title: options.input.title,
    description,
    ...(bundle.whenToUse ? { whenToUse: bundle.whenToUse } : {}),
    tags: (options.input.tags ?? ['skill', 'capability']).slice(0, 8),
    body: nextBody,
    ...(options.input.taskKey ? { taskKey: options.input.taskKey } : {}),
    source: { kind: 'capability', key: 'capability/' + options.input.name, label: options.input.title, occurrences: 1 },
  }
  try {
    writeFileAtomic(path, renderSkillMarkdown(draft, {
      version,
      updatedAt: now,
      renderedHash: skillContentHash(description, nextBody),
      changelog,
      enabled: found?.parsed.enabled !== false,
      bodyHash,
      factsHash: bundle.factsHash,
    }))
  } catch (error) {
    return { status: 'error', name: bundle.name, version, path, message: '写入知识面文件失败：' + String(error).slice(0, 160) }
  }
  return {
    status: found ? (humanEdited ? 'preserved' : 'updated') : 'created',
    name: bundle.name,
    version,
    path,
    message: humanEdited ? '检测到人工编辑，保留正文，仅刷新事实块（已升版）。' : (found ? '已刷新事实块并升版。' : '已生成知识面。'),
    bodyHash,
    factsHash: bundle.factsHash,
    body: nextBody,
    factsBlock,
  }
}

/** Read one skill body (for panel "view skill"). */
export function readSkillBody(root: string, name: string): string | undefined {
  const found = findSkillFile(root, name)
  return found?.parsed.body
}

/**
 * Archive one capability skill directory (never hard-delete).
 */
export async function archiveCapabilitySkill(root: string, name: string, options: { now?: number; reason?: string } = {}): Promise<ArchivedCapabilitySkill | undefined> {
  if (!isSkillName(name)) return undefined
  const from = join(root, name)
  if (!existsSync(from)) return undefined
  const archiveDir = archiveDirForRoot(root)
  mkdirSync(archiveDir, { recursive: true })
  const now = options.now ?? Date.now()
  let target = join(archiveDir, name)
  if (existsSync(target)) target = join(archiveDir, name + '-cap-' + shortHash(from + ':' + now, 4))
  try { renameSync(from, target) } catch { return undefined }
  const record: ArchivedCapabilitySkill = {
    root,
    name,
    from,
    archivePath: target,
    archivedAt: now,
    reason: options.reason ?? '能力删除：知识面目录归档（可回滚，不硬删）',
  }
  const manifestFile = join(archiveDir, 'manifest.json')
  const manifest = readArchiveManifest(manifestFile)
  manifest.entries.push({
    name,
    archivePath: target,
    version: 0,
    description: '',
    archivedAt: now,
    reason: record.reason,
    from,
  })
  try { writeFileAtomic(manifestFile, JSON.stringify({ version: 1, entries: manifest.entries.slice(-500) }, null, 2)) } catch { /* archive dir moved */ }
  return record
}
