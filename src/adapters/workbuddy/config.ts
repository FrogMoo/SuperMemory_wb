/**
 * WorkBuddy adapter runtime configuration and paths.
 *
 * Defaults to an isolated store under `~/.workbuddy/supermemory/store.json`,
 * with env overrides (`SUPERMEMORY_WB_DATA_DIR`, `SUPERMEMORY_STORE_PATH`,
 * `SUPERMEMORY_DAEMON_PORT`, `SUPERMEMORY_DAEMON_IDLE_MS`) for tests and
 * custom deployments.
 * @module supermemory/adapters/workbuddy/config
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { RepeatConfig } from '../../inrequest.ts'
import type { RetrievalProfile, RerankPolicy } from '../../retrieval-plan.ts'
import type { TopicPolicyMode } from '../../topicset-plan.ts'

export interface WorkbuddyConfig {
  dataDir: string
  storePath: string
  daemonInfoPath: string
  daemonLockPath: string
  configPath: string
  recall: {
    maxItems: number
    minScore: number
    halfLifeDays: number
    maxChars: number
    injectStyle: 'gentle' | 'plain'
    profile: RetrievalProfile
    shadow: boolean
    rerank: RerankPolicy
    capabilityIndex: {
      enabled: boolean
      maxItems: number
      maxChars: number
    }
    repeat: RepeatConfig
  }
  route: {
    enabled: boolean
    driftTurns: number
    hint: boolean
    planProfile: TopicPolicyMode
    topicShadow: boolean
    topicMaxTokens: number
  }
  maintenance: {
    enabled: boolean
  }
  ui: {
    enabled: boolean
    token: string
  }
  daemon: {
    port: number
    idleExitMs: number
  }
  guard: {
    hubReadonly: boolean
  }
  llm: {
    enabled: boolean
    baseUrl: string
    apiKey: string
    model: string
  }
}

interface RawUserConfig {
  storePath?: string
  recall?: Partial<WorkbuddyConfig['recall']> & {
    rerank?: Partial<RerankPolicy>
    capabilityIndex?: Partial<WorkbuddyConfig['recall']['capabilityIndex']>
    repeat?: Partial<RepeatConfig>
  }
  route?: Partial<WorkbuddyConfig['route']>
  maintenance?: Partial<WorkbuddyConfig['maintenance']>
  ui?: Partial<WorkbuddyConfig['ui']>
  daemon?: Partial<WorkbuddyConfig['daemon']>
  guard?: Partial<WorkbuddyConfig['guard']>
  llm?: Partial<WorkbuddyConfig['llm']>
}

const DEFAULT_RERANK: RerankPolicy = {
  enabled: false,
  shadow: true,
  topK: 8,
  timeoutMs: 3000,
  minCandidates: 4,
  tieRatio: 0.25,
  minQueryTokens: 6,
  sendBody: false,
  vetoBelow: 1,
}

const DEFAULT_REPEAT: RepeatConfig = {
  enabled: true,
  everySteps: 3,
  maxCardsPerRequest: 4,
  maxCharsPerRequest: 6000,
  dedupe: true,
  hotSignal: true,
}

export function resolveWorkbuddyDataDir(): string {
  const fromEnv = process.env.SUPERMEMORY_WB_DATA_DIR?.trim()
  if (fromEnv) return fromEnv
  return join(homedir(), '.workbuddy', 'supermemory')
}

/**
 * Canonicalize a workspace path consistently across Windows drive-letter case
 * variations (`f:/...` vs `F:\...`). `realpathSync.native` preserves the OS's
 * canonical drive letter on Windows whereas `realpathSync` keeps caller case.
 */
export function normalizeWorkbuddyCwd(cwd: string | undefined | null): string | undefined {
  const raw = typeof cwd === 'string' ? cwd.trim() : ''
  if (!raw) return undefined
  const resolved = resolve(raw)
  let canonical = resolved
  try {
    canonical = typeof realpathSync.native === 'function'
      ? realpathSync.native(resolved)
      : realpathSync(resolved)
  } catch {
    canonical = resolved
  }
  if (/^[a-z]:/.test(canonical)) {
    canonical = canonical[0].toUpperCase() + canonical.slice(1)
  }
  return canonical
}

export function loadWorkbuddyConfig(): WorkbuddyConfig {
  const dataDir = resolveWorkbuddyDataDir()
  const configPath = join(dataDir, 'config.json')
  let user: RawUserConfig = {}
  if (existsSync(configPath)) {
    try {
      const parsed = JSON.parse(readFileSync(configPath, 'utf8'))
      if (parsed && typeof parsed === 'object') user = parsed as RawUserConfig
    } catch {
      // Ignore malformed user config and fall back to safe defaults.
    }
  }

  const storePath = process.env.SUPERMEMORY_STORE_PATH?.trim()
    || user.storePath?.trim()
    || join(dataDir, 'store.json')

  const envPort = process.env.SUPERMEMORY_DAEMON_PORT ? Number(process.env.SUPERMEMORY_DAEMON_PORT) : undefined
  const envIdle = process.env.SUPERMEMORY_DAEMON_IDLE_MS ? Number(process.env.SUPERMEMORY_DAEMON_IDLE_MS) : undefined

  return {
    dataDir,
    storePath,
    daemonInfoPath: join(dataDir, 'daemon.json'),
    daemonLockPath: join(dataDir, 'daemon.lock'),
    configPath,
    recall: {
      maxItems: user.recall?.maxItems ?? 5,
      minScore: user.recall?.minScore ?? 1,
      halfLifeDays: user.recall?.halfLifeDays ?? 14,
      maxChars: user.recall?.maxChars ?? 2400,
      injectStyle: user.recall?.injectStyle ?? 'gentle',
      profile: user.recall?.profile ?? 'balanced',
      shadow: user.recall?.shadow ?? false,
      rerank: {
        ...DEFAULT_RERANK,
        ...(user.recall?.rerank ?? {}),
      },
      capabilityIndex: {
        enabled: user.recall?.capabilityIndex?.enabled ?? true,
        maxItems: user.recall?.capabilityIndex?.maxItems ?? 8,
        maxChars: user.recall?.capabilityIndex?.maxChars ?? 1600,
      },
      repeat: {
        ...DEFAULT_REPEAT,
        ...(user.recall?.repeat ?? {}),
      },
    },
    route: {
      enabled: user.route?.enabled ?? true,
      driftTurns: user.route?.driftTurns ?? 3,
      hint: user.route?.hint ?? true,
      planProfile: user.route?.planProfile ?? 'candidate-gated',
      topicShadow: user.route?.topicShadow ?? true,
      topicMaxTokens: user.route?.topicMaxTokens ?? 480,
    },
    maintenance: {
      enabled: user.maintenance?.enabled ?? true,
    },
    ui: {
      enabled: user.ui?.enabled ?? true,
      token: user.ui?.token ?? '',
    },
    daemon: {
      port: Number.isFinite(envPort) && envPort! >= 0 ? envPort! : (user.daemon?.port ?? 0),
      idleExitMs: Number.isFinite(envIdle) && envIdle! >= 0 ? envIdle! : (user.daemon?.idleExitMs ?? 30 * 60 * 1000),
    },
    guard: {
      hubReadonly: user.guard?.hubReadonly ?? false,
    },
    llm: {
      enabled: user.llm?.enabled ?? false,
      baseUrl: user.llm?.baseUrl ?? '',
      apiKey: user.llm?.apiKey ?? '',
      model: user.llm?.model ?? '',
    },
  }
}

export function serializeWorkbuddySettings(config: WorkbuddyConfig): Record<string, unknown> {
  return {
    configPath: config.configPath,
    storePath: config.storePath,
    guard: {
      hubReadonly: config.guard.hubReadonly,
    },
    recall: {
      profile: config.recall.profile,
      maxItems: config.recall.maxItems,
      maxChars: config.recall.maxChars,
      repeatEnabled: config.recall.repeat.enabled,
      capabilityIndexEnabled: config.recall.capabilityIndex.enabled,
    },
    route: {
      enabled: config.route.enabled,
      hint: config.route.hint,
      driftTurns: config.route.driftTurns,
    },
    maintenance: {
      enabled: config.maintenance.enabled,
    },
    daemon: {
      port: config.daemon.port,
      idleExitMinutes: Math.round(config.daemon.idleExitMs / 60000),
    },
    ui: {
      enabled: config.ui.enabled,
      token: config.ui.token,
    },
    llm: {
      enabled: config.llm.enabled,
      baseUrl: config.llm.baseUrl,
      model: config.llm.model,
      hasApiKey: Boolean(config.llm.apiKey),
    },
  }
}

export function updateWorkbuddySettings(
  config: WorkbuddyConfig,
  raw: Record<string, unknown>,
): { settings: Record<string, unknown>; restartRequired: boolean } {
  let existing: Record<string, unknown> = {}
  if (existsSync(config.configPath)) {
    try {
      const parsed = JSON.parse(readFileSync(config.configPath, 'utf8'))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        existing = parsed as Record<string, unknown>
      }
    } catch { /* overwrite malformed config */ }
  }

  let restartRequired = false
  const prevPort = config.daemon.port
  const prevIdle = config.daemon.idleExitMs
  const prevToken = config.ui.token

  const guardIn = (raw.guard && typeof raw.guard === 'object' ? raw.guard : {}) as Record<string, unknown>
  if (typeof guardIn.hubReadonly === 'boolean') {
    config.guard.hubReadonly = guardIn.hubReadonly
  }

  const recallIn = (raw.recall && typeof raw.recall === 'object' ? raw.recall : {}) as Record<string, unknown>
  if (recallIn.profile === 'balanced' || recallIn.profile === 'strict' || recallIn.profile === 'legacy') {
    config.recall.profile = recallIn.profile
  }
  if (typeof recallIn.maxItems === 'number' && Number.isFinite(recallIn.maxItems)) {
    config.recall.maxItems = Math.max(1, Math.min(20, Math.round(recallIn.maxItems)))
  }
  if (typeof recallIn.maxChars === 'number' && Number.isFinite(recallIn.maxChars)) {
    config.recall.maxChars = Math.max(400, Math.min(12000, Math.round(recallIn.maxChars)))
  }
  if (typeof recallIn.repeatEnabled === 'boolean') {
    config.recall.repeat.enabled = recallIn.repeatEnabled
  }
  if (typeof recallIn.capabilityIndexEnabled === 'boolean') {
    config.recall.capabilityIndex.enabled = recallIn.capabilityIndexEnabled
  }

  const routeIn = (raw.route && typeof raw.route === 'object' ? raw.route : {}) as Record<string, unknown>
  if (typeof routeIn.enabled === 'boolean') config.route.enabled = routeIn.enabled
  if (typeof routeIn.hint === 'boolean') config.route.hint = routeIn.hint
  if (typeof routeIn.driftTurns === 'number' && Number.isFinite(routeIn.driftTurns)) {
    config.route.driftTurns = Math.max(1, Math.min(20, Math.round(routeIn.driftTurns)))
  }

  const maintIn = (raw.maintenance && typeof raw.maintenance === 'object' ? raw.maintenance : {}) as Record<string, unknown>
  if (typeof maintIn.enabled === 'boolean') config.maintenance.enabled = maintIn.enabled

  const daemonIn = (raw.daemon && typeof raw.daemon === 'object' ? raw.daemon : {}) as Record<string, unknown>
  if (typeof daemonIn.port === 'number' && Number.isFinite(daemonIn.port)) {
    const p = Math.round(daemonIn.port)
    config.daemon.port = p === 0 || (p >= 1024 && p <= 65535) ? p : config.daemon.port
  }
  if (typeof daemonIn.idleExitMinutes === 'number' && Number.isFinite(daemonIn.idleExitMinutes)) {
    const mins = Math.max(0, Math.min(1440, Math.round(daemonIn.idleExitMinutes)))
    config.daemon.idleExitMs = mins * 60000
  }

  const uiIn = (raw.ui && typeof raw.ui === 'object' ? raw.ui : {}) as Record<string, unknown>
  if (typeof uiIn.token === 'string') {
    config.ui.token = uiIn.token.trim().slice(0, 128)
  }

  const llmIn = (raw.llm && typeof raw.llm === 'object' ? raw.llm : {}) as Record<string, unknown>
  if (typeof llmIn.enabled === 'boolean') config.llm.enabled = llmIn.enabled
  if (typeof llmIn.baseUrl === 'string') config.llm.baseUrl = llmIn.baseUrl.trim().slice(0, 300)
  if (typeof llmIn.model === 'string') config.llm.model = llmIn.model.trim().slice(0, 120)
  if (typeof llmIn.apiKey === 'string' && llmIn.apiKey.trim()) {
    config.llm.apiKey = llmIn.apiKey.trim().slice(0, 300)
  } else if (llmIn.clearApiKey === true) {
    config.llm.apiKey = ''
  }

  if (config.daemon.port !== prevPort || config.daemon.idleExitMs !== prevIdle || config.ui.token !== prevToken) {
    restartRequired = true
  }

  const merged: Record<string, unknown> = {
    ...existing,
    guard: {
      ...(existing.guard && typeof existing.guard === 'object' ? existing.guard as Record<string, unknown> : {}),
      hubReadonly: config.guard.hubReadonly,
    },
    recall: {
      ...(existing.recall && typeof existing.recall === 'object' ? existing.recall as Record<string, unknown> : {}),
      profile: config.recall.profile,
      maxItems: config.recall.maxItems,
      maxChars: config.recall.maxChars,
      repeat: {
        ...((existing.recall as Record<string, unknown> | undefined)?.repeat as Record<string, unknown> | undefined ?? {}),
        enabled: config.recall.repeat.enabled,
      },
      capabilityIndex: {
        ...((existing.recall as Record<string, unknown> | undefined)?.capabilityIndex as Record<string, unknown> | undefined ?? {}),
        enabled: config.recall.capabilityIndex.enabled,
      },
    },
    route: {
      ...(existing.route && typeof existing.route === 'object' ? existing.route as Record<string, unknown> : {}),
      enabled: config.route.enabled,
      hint: config.route.hint,
      driftTurns: config.route.driftTurns,
    },
    maintenance: {
      ...(existing.maintenance && typeof existing.maintenance === 'object' ? existing.maintenance as Record<string, unknown> : {}),
      enabled: config.maintenance.enabled,
    },
    daemon: {
      ...(existing.daemon && typeof existing.daemon === 'object' ? existing.daemon as Record<string, unknown> : {}),
      port: config.daemon.port,
      idleExitMs: config.daemon.idleExitMs,
    },
    ui: {
      ...(existing.ui && typeof existing.ui === 'object' ? existing.ui as Record<string, unknown> : {}),
      enabled: config.ui.enabled,
      token: config.ui.token,
    },
    llm: {
      ...(existing.llm && typeof existing.llm === 'object' ? existing.llm as Record<string, unknown> : {}),
      enabled: config.llm.enabled,
      baseUrl: config.llm.baseUrl,
      model: config.llm.model,
      apiKey: config.llm.apiKey,
    },
  }

  mkdirSync(dirname(config.configPath), { recursive: true })
  const tmp = `${config.configPath}.tmp-${process.pid}-${Date.now().toString(36)}`
  writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n', 'utf8')
  renameSync(tmp, config.configPath)

  return { settings: serializeWorkbuddySettings(config), restartRequired }
}
