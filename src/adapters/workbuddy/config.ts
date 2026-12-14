/**
 * WorkBuddy adapter runtime configuration and paths.
 *
 * Defaults to an isolated store under `~/.workbuddy/supermemory/store.json`,
 * with env overrides (`SUPERMEMORY_WB_DATA_DIR`, `SUPERMEMORY_STORE_PATH`,
 * `SUPERMEMORY_DAEMON_PORT`, `SUPERMEMORY_DAEMON_IDLE_MS`) for tests and
 * custom deployments.
 * @module supermemory/adapters/workbuddy/config
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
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
