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
  pipeline?: () => ActiveUsersRedisPipeline
}

type PendingHllBucket = {
  window: ActiveUserWindow
  period: string
  ttlSeconds: number
  digests: Set<string>
}

const SALT_KEY_PREFIX = "metrics:active:salt"
const HLL_KEY_PREFIX = "metrics:active:hll"
const REDIS_TIMEOUT_MS = 2_000
export const ACTIVE_USERS_FLUSH_INTERVAL_MS = 3_000
export const ACTIVE_USERS_FLUSH_THRESHOLD = 500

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
 * - Digests are micro-batched in memory per `(window, period)` and flushed via
 *   a single `pipeline().pfadd(key, ...digests)` every 3s, at 500 buffered
 *   digests, or on module shutdown. `EXPIRE` is issued only once per period
 *   rotation.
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
  // Micro-batch buffer keyed by HLL key (typically 3 entries: day/week/month).
  private pending = new Map<string, PendingHllBucket>()
  private bufferedDigests = 0
  private flushTimer: NodeJS.Timeout | null = null
  private inFlightFlush: Promise<void> | null = null
  // Tracks the latest period for which EXPIRE has been successfully sent.
  private readonly lastExpiredPeriod = new Map<ActiveUserWindow, string>()
  // 1-entry cache for (day, week, month) period strings keyed by UTC day index.
  private cachedDayIndex = -1
  private cachedPeriods: Record<ActiveUserWindow, string> | null = null
  private flushImmediately = false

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
    this.flushImmediately = false
    this.activeUsersGauge.addCallback(this.observeCallback)
  }

  async onModuleDestroy() {
    this.activeUsersGauge.removeCallback(this.observeCallback)
    this.clearFlushTimer()
    await this.flush()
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

  /**
   * Test seam to attach an in-memory or local Redis client.
   * Flushes immediately by default so unit tests observe counts right after
   * `recordSync()`; pass `{ buffered: true }` to exercise micro-batching.
   */
  setRedisClientForTesting(
    client: ActiveUsersRedisClient | null,
    options?: { buffered?: boolean },
  ) {
    this.clearFlushTimer()
    this.pending.clear()
    this.bufferedDigests = 0
    this.lastExpiredPeriod.clear()
    this.saltCache.clear()
    this.redis = client
    this.ownsRedisClient = false
    this.flushImmediately = !(options?.buffered ?? false)
  }

  async recordSync(
    tokens: readonly string[],
    now: Date = new Date(),
  ): Promise<void> {
    if (!this.redis) return
    const canonical = canonicalizeSyncTokens(tokens)
    if (!canonical) return

    try {
      const periods = this.getPeriodsForDate(now)
      let added = 0
      for (let i = 0; i < WINDOWS.length; i++) {
        const spec = WINDOWS[i]
        const period = periods[spec.window]
        const cachedSalt = this.saltCache.get(spec.window)
        const salt =
          cachedSalt && cachedSalt.period === period
            ? cachedSalt.salt
            : await this.getOrCreateSalt(spec.window, period, spec.ttlSeconds)
        if (!salt || !this.redis) continue

        const digest = createHmac("sha256", salt)
          .update(canonical)
          .digest("base64url")
        const hllKey = `${HLL_KEY_PREFIX}:${spec.window}:${period}`
        let bucket = this.pending.get(hllKey)
        if (!bucket) {
          bucket = {
            window: spec.window,
            period,
            ttlSeconds: spec.ttlSeconds,
            digests: new Set(),
          }
          this.pending.set(hllKey, bucket)
        }
        if (!bucket.digests.has(digest)) {
          bucket.digests.add(digest)
          added += 1
        }
      }
      this.bufferedDigests += added

      if (
        this.flushImmediately ||
        this.bufferedDigests >= ACTIVE_USERS_FLUSH_THRESHOLD
      ) {
        await this.flush()
      } else if (this.bufferedDigests > 0 && !this.flushTimer) {
        this.flushTimer = setTimeout(() => {
          this.flushTimer = null
          void this.flush()
        }, ACTIVE_USERS_FLUSH_INTERVAL_MS)
        this.flushTimer.unref()
      }
    } catch (error) {
      this.logger.warn(`Failed to record active user sync: ${String(error)}`)
    }
  }

  /** Flushes all buffered HLL digests to Redis in a single pipeline roundtrip. */
  async flush(): Promise<void> {
    this.clearFlushTimer()
    const client = this.redis
    if (!client || this.pending.size === 0) {
      if (this.inFlightFlush) {
        await this.inFlightFlush
      }
      return
    }

    const batch = this.pending
    this.pending = new Map()
    this.bufferedDigests = 0

    const run = async () => {
      try {
        const pipe =
          typeof client.pipeline === "function"
            ? client.pipeline()
            : client.multi()
        const expiredCandidates: Array<{
          window: ActiveUserWindow
          period: string
        }> = []
        let queued = 0

        for (const [hllKey, bucket] of batch) {
          if (bucket.digests.size === 0) continue
          pipe.pfadd(hllKey, ...bucket.digests)
          queued += 1
          if (this.lastExpiredPeriod.get(bucket.window) !== bucket.period) {
            pipe.expire(hllKey, bucket.ttlSeconds)
            expiredCandidates.push({
              window: bucket.window,
              period: bucket.period,
            })
          }
        }

        if (queued > 0) {
          await pipe.exec()
          for (const { window, period } of expiredCandidates) {
            this.lastExpiredPeriod.set(window, period)
          }
        }
      } catch (error) {
        this.logger.warn(`Failed to record active user sync: ${String(error)}`)
      }
    }

    const previous = this.inFlightFlush
    const current = previous ? previous.then(run) : run()
    this.inFlightFlush = current
    try {
      await current
    } finally {
      if (this.inFlightFlush === current) {
        this.inFlightFlush = null
      }
    }
  }

  private getPeriodsForDate(now: Date): Record<ActiveUserWindow, string> {
    const dayIndex = Math.floor(now.getTime() / 86_400_000)
    if (this.cachedDayIndex === dayIndex && this.cachedPeriods) {
      return this.cachedPeriods
    }
    const periods: Record<ActiveUserWindow, string> = {
      day: WINDOWS[0].period(now),
      week: WINDOWS[1].period(now),
      month: WINDOWS[2].period(now),
    }
    this.cachedDayIndex = dayIndex
    this.cachedPeriods = periods
    return periods
  }

  private clearFlushTimer() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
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
