import { RedisConfig } from "@lyrolab/nest-shared/redis"
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from "@nestjs/common"
import { ObservableResult } from "@opentelemetry/api"
import meter from "config/observability/meter"
import { createHmac, randomBytes } from "crypto"
import { getISOWeek, getISOWeekYear } from "date-fns"
import Redis from "ioredis"
import { isTestEnv } from "modules/shared/helpers/check-environment"

export type ActiveUserWindow = "day" | "week" | "month"

type WindowSpec = {
  readonly window: ActiveUserWindow
  readonly period: (now: Date) => string
  readonly ttlSeconds: number
}

const pad2 = (n: number) => String(n).padStart(2, "0")

const WINDOWS: readonly WindowSpec[] = [
  {
    window: "day",
    period: (now) =>
      `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`,
    ttlSeconds: 2 * 24 * 60 * 60,
  },
  {
    window: "week",
    period: (now) => {
      // Compute ISO week in UTC by shifting to a local-equivalent Date at noon UTC
      const utcDate = new Date(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        12,
      )
      return `${getISOWeekYear(utcDate)}-W${pad2(getISOWeek(utcDate))}`
    },
    ttlSeconds: 14 * 24 * 60 * 60,
  },
  {
    window: "month",
    period: (now) => `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}`,
    ttlSeconds: 62 * 24 * 60 * 60,
  },
]

export const canonicalizeSyncTokens = (tokens: readonly string[]): string =>
  Array.from(new Set(tokens.filter((t) => t.length > 0)))
    .sort()
    .join("\0")

export type ActiveUsersRedisPipeline = {
  pfadd: (key: string, ...elements: string[]) => ActiveUsersRedisPipeline
  expire: (key: string, seconds: number) => ActiveUsersRedisPipeline
  exec: () => Promise<unknown>
}

export type ActiveUsersRedisClient = Pick<
  Redis,
  "set" | "get" | "pfcount" | "quit" | "disconnect"
> & {
  multi: () => ActiveUsersRedisPipeline
}

const SALT_KEY_PREFIX = "metrics:active:salt"
const HLL_KEY_PREFIX = "metrics:active:hll"
const REDIS_TIMEOUT_MS = 2_000

/**
 * Privacy-first DAU/WAU/MAU telemetry built on Redis HyperLogLog with
 * per-window rotating salts.
 *
 * - Zero client SDK, zero device IDs, zero cookies/local storage.
 * - Counts approximate distinct synced calendar-token sets per UTC day,
 *   ISO week, and UTC month. Each replica observes the same global Redis HLL,
 *   so Grafana panels should aggregate across pods with `max by (window)`.
 * - Each window gets its own ephemeral random salt in Redis that expires
 *   shortly after the window closes, so hashes cannot be correlated across
 *   windows or reversed to calendar tokens.
 * - All Redis operations are bounded and best-effort: a Redis blip never slows
 *   or fails a calendar sync.
 */
@Injectable()
export class ActiveUsersMetricsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ActiveUsersMetricsService.name)
  private redis: ActiveUsersRedisClient | null = null
  private ownsRedisClient = false
  // Bounded cache: at most one salt per active window (3 entries).
  private readonly saltCache = new Map<
    ActiveUserWindow,
    { period: string; salt: string }
  >()

  private readonly activeUsersGauge = meter.createObservableGauge(
    "timecalendar_active_users",
    {
      description:
        "Approximate distinct synced calendar sets per UTC day/ISO week/month via rotating-salt Redis HyperLogLog (use max by (window) across pods; no PII)",
      unit: "{users}",
    },
  )

  private readonly observeCallback = async (
    observableResult: ObservableResult,
  ) => {
    const counts = await this.getActiveCounts()
    if (!counts) return
    for (const { window } of WINDOWS) {
      observableResult.observe(counts[window], { window })
    }
  }

  constructor(@Optional() private readonly redisConfig?: RedisConfig) {}

  onModuleInit() {
    if (isTestEnv() || !this.redisConfig?.url) return

    const client = new Redis(this.redisConfig.url, {
      lazyConnect: true,
      connectTimeout: REDIS_TIMEOUT_MS,
      commandTimeout: REDIS_TIMEOUT_MS,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    })
    client.on("error", (error) => {
      this.logger.warn(`Active-users metrics Redis error: ${String(error)}`)
    })
    // Establish the connection eagerly so the first sync after boot is counted.
    void client.connect().catch((error) => {
      this.logger.warn(
        `Active-users metrics initial Redis connect failed: ${String(error)}`,
      )
    })
    this.redis = client as unknown as ActiveUsersRedisClient
    this.ownsRedisClient = true
    this.activeUsersGauge.addCallback(this.observeCallback)
  }

  async onModuleDestroy() {
    this.activeUsersGauge.removeCallback(this.observeCallback)
    if (this.redis && this.ownsRedisClient) {
      const client = this.redis
      this.redis = null
      this.ownsRedisClient = false
      try {
        await Promise.race([
          client.quit(),
          new Promise<void>((resolve) =>
            setTimeout(() => {
              client.disconnect()
              resolve()
            }, REDIS_TIMEOUT_MS).unref(),
          ),
        ])
      } catch {
        client.disconnect()
      }
    }
  }

  /** Test seam to attach an in-memory or local Redis client. */
  setRedisClientForTesting(client: ActiveUsersRedisClient | null) {
    this.redis = client
    this.ownsRedisClient = false
    this.saltCache.clear()
  }

  async recordSync(
    tokens: readonly string[],
    now: Date = new Date(),
  ): Promise<void> {
    if (!this.redis) return
    const canonical = canonicalizeSyncTokens(tokens)
    if (!canonical) return

    try {
      const entries = await Promise.all(
        WINDOWS.map(async (spec) => {
          const period = spec.period(now)
          const salt = await this.getOrCreateSalt(
            spec.window,
            period,
            spec.ttlSeconds,
          )
          if (!salt) return null
          const digest = createHmac("sha256", salt)
            .update(canonical)
            .digest("base64url")
          return {
            hllKey: `${HLL_KEY_PREFIX}:${spec.window}:${period}`,
            digest,
            ttlSeconds: spec.ttlSeconds,
          }
        }),
      )

      if (!this.redis) return
      const tx = this.redis.multi()
      let queued = 0
      for (const entry of entries) {
        if (!entry) continue
        tx.pfadd(entry.hllKey, entry.digest)
        tx.expire(entry.hllKey, entry.ttlSeconds)
        queued += 1
      }
      if (queued > 0) {
        await tx.exec()
      }
    } catch (error) {
      this.logger.warn(`Failed to record active user sync: ${String(error)}`)
    }
  }

  async getActiveCounts(
    now: Date = new Date(),
  ): Promise<Record<ActiveUserWindow, number> | null> {
    if (!this.redis) return null
    try {
      const entries = await Promise.all(
        WINDOWS.map(async (spec) => {
          const hllKey = `${HLL_KEY_PREFIX}:${spec.window}:${spec.period(now)}`
          const count = await this.redis!.pfcount(hllKey)
          return [spec.window, count] as const
        }),
      )
      return Object.fromEntries(entries) as Record<ActiveUserWindow, number>
    } catch (error) {
      this.logger.warn(`Failed to read active user counts: ${String(error)}`)
      return null
    }
  }

  private async getOrCreateSalt(
    window: ActiveUserWindow,
    period: string,
    ttlSeconds: number,
  ): Promise<string | null> {
    const cached = this.saltCache.get(window)
    if (cached && cached.period === period) {
      return cached.salt
    }
    if (!this.redis) return null

    const key = `${SALT_KEY_PREFIX}:${window}:${period}`
    const candidate = randomBytes(32).toString("hex")
    await this.redis.set(key, candidate, "EX", ttlSeconds, "NX")
    const salt = await this.redis.get(key)
    if (!salt) return null

    this.saltCache.set(window, { period, salt })
    return salt
  }
}
