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
const MAX_PENDING_BUCKETS = 12
export const ACTIVE_USERS_FLUSH_INTERVAL_MS = 3_000
export const ACTIVE_USERS_FLUSH_THRESHOLD = 500
export const ACTIVE_USERS_MAX_BUFFERED_DIGESTS = 2_000
export const ACTIVE_USERS_SHUTDOWN_DRAIN_MS = REDIS_TIMEOUT_MS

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
 * - Digests are micro-batched in memory per `(window, period)` under strict
 *   buffer and concurrency bounds (at most one in-flight flush, oldest digests
 *   dropped on sustained Redis outage) and flushed via a single
 *   `pipeline().pfadd(key, ...digests)` every 3s, at 500 buffered digests, or on
 *   bounded module shutdown. `EXPIRE` is recorded as applied only after
 *   verifying the individual pipeline result `[null, 1]`.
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
  // Bounded micro-batch buffer keyed by HLL key (typically 3 entries: day/week/month).
  private pending = new Map<string, PendingHllBucket>()
  private bufferedDigests = 0
  private flushTimer: NodeJS.Timeout | null = null
  private inFlightFlush: Promise<void> | null = null
  // Tracks the latest period for which EXPIRE was confirmed succeeded (`[null, 1]`).
  private readonly lastExpiredPeriod = new Map<ActiveUserWindow, string>()
  // 1-entry cache for (day, week, month) period strings keyed by UTC day index.
  private cachedDayIndex = -1
  private cachedPeriods: Record<ActiveUserWindow, string> | null = null
  private flushImmediately = false
  private destroyed = false
  private shutdownDrainTimeoutMs = ACTIVE_USERS_SHUTDOWN_DRAIN_MS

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

    this.destroyed = false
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
    this.destroyed = true
    this.activeUsersGauge.removeCallback(this.observeCallback)
    this.clearFlushTimer()
    await this.drainForShutdown()
    if (this.redis && this.ownsRedisClient) {
      const client = this.redis
      this.redis = null
      this.ownsRedisClient = false
      let timer: NodeJS.Timeout | undefined
      try {
        await Promise.race([
          client.quit(),
          new Promise<void>((resolve) => {
            timer = setTimeout(() => {
              client.disconnect()
              resolve()
            }, REDIS_TIMEOUT_MS)
            timer.unref()
          }),
        ])
      } catch {
        client.disconnect()
      } finally {
        clearTimeout(timer)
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
    options?: { buffered?: boolean; shutdownDrainTimeoutMs?: number },
  ) {
    this.clearFlushTimer()
    this.pending.clear()
    this.bufferedDigests = 0
    this.inFlightFlush = null
    this.lastExpiredPeriod.clear()
    this.saltCache.clear()
    this.destroyed = false
    this.redis = client
    this.ownsRedisClient = false
    this.flushImmediately = !(options?.buffered ?? false)
    this.shutdownDrainTimeoutMs =
      options?.shutdownDrainTimeoutMs ?? ACTIVE_USERS_SHUTDOWN_DRAIN_MS
  }

  /** Diagnostic snapshot of pending buffer size for tests. */
  getBufferedDigestCount(): number {
    return this.bufferedDigests
  }

  async recordSync(
    tokens: readonly string[],
    now: Date = new Date(),
  ): Promise<void> {
    if (!this.redis || this.destroyed) return
    const canonical = canonicalizeSyncTokens(tokens)
    if (!canonical) return

    try {
      const periods = this.getPeriodsForDate(now)
      for (let i = 0; i < WINDOWS.length; i++) {
        const spec = WINDOWS[i]
        const period = periods[spec.window]
        const cachedSalt = this.saltCache.get(spec.window)
        const salt =
          cachedSalt && cachedSalt.period === period
            ? cachedSalt.salt
            : await this.getOrCreateSalt(spec.window, period, spec.ttlSeconds)
        if (!salt || !this.redis || this.destroyed) continue

        const digest = createHmac("sha256", salt)
          .update(canonical)
          .digest("base64url")
        const hllKey = `${HLL_KEY_PREFIX}:${spec.window}:${period}`
        this.bufferDigest(hllKey, spec.window, period, spec.ttlSeconds, digest)
      }

      if (this.flushImmediately) {
        await this.flush()
      } else if (this.bufferedDigests >= ACTIVE_USERS_FLUSH_THRESHOLD) {
        // Never queue or await behind an already in-flight flush during a
        // Redis slowdown; keep at most one flush active at a time.
        if (!this.inFlightFlush) {
          await this.flush()
        }
      } else if (
        this.bufferedDigests > 0 &&
        !this.flushTimer &&
        !this.inFlightFlush
      ) {
        this.scheduleFlushTimer()
      }
    } catch (error) {
      this.logger.warn(`Failed to record active user sync: ${String(error)}`)
    }
  }

  /** Flushes all buffered HLL digests to Redis in a single pipeline roundtrip. */
  async flush(): Promise<void> {
    this.clearFlushTimer()
    if (!this.redis) return

    const existingFlush = this.inFlightFlush
    if (existingFlush) {
      await existingFlush
      if (
        !this.redis ||
        this.pending.size === 0 ||
        this.inFlightFlush !== null
      ) {
        return
      }
    }

    if (this.pending.size === 0) return

    const client = this.redis
    const batch = this.pending
    this.pending = new Map()
    this.bufferedDigests = 0

    const run = async () => {
      try {
        const pipe =
          typeof client.pipeline === "function"
            ? client.pipeline()
            : client.multi()
        const expireChecks: Array<{
          window: ActiveUserWindow
          period: string
          index: number
        }> = []
        let cmdIndex = 0

        for (const [hllKey, bucket] of batch) {
          if (bucket.digests.size === 0) continue
          pipe.pfadd(hllKey, ...bucket.digests)
          cmdIndex += 1
          if (this.lastExpiredPeriod.get(bucket.window) !== bucket.period) {
            pipe.expire(hllKey, bucket.ttlSeconds)
            expireChecks.push({
              window: bucket.window,
              period: bucket.period,
              index: cmdIndex,
            })
            cmdIndex += 1
          }
        }

        if (cmdIndex > 0) {
          const results = await pipe.exec()
          if (Array.isArray(results)) {
            for (let i = 0; i < expireChecks.length; i++) {
              const { window, period, index } = expireChecks[i]
              const entry: unknown = results[index]
              if (Array.isArray(entry) && entry[0] === null && entry[1] === 1) {
                this.lastExpiredPeriod.set(window, period)
              }
            }
          }
        }
      } catch (error) {
        this.logger.warn(`Failed to record active user sync: ${String(error)}`)
      }
    }

    const current = run()
    this.inFlightFlush = current
    try {
      await current
    } finally {
      if (this.inFlightFlush === current) {
        this.inFlightFlush = null
      }
      if (
        !this.destroyed &&
        this.redis &&
        this.bufferedDigests > 0 &&
        !this.flushTimer &&
        !this.inFlightFlush
      ) {
        this.scheduleFlushTimer()
      }
    }
  }

  private bufferDigest(
    hllKey: string,
    window: ActiveUserWindow,
    period: string,
    ttlSeconds: number,
    digest: string,
  ) {
    let bucket = this.pending.get(hllKey)
    if (!bucket) {
      if (this.pending.size >= MAX_PENDING_BUCKETS) {
        const oldestKey = this.pending.keys().next()
        if (!oldestKey.done) {
          const evicted = this.pending.get(oldestKey.value)
          this.pending.delete(oldestKey.value)
          if (evicted) {
            this.bufferedDigests = Math.max(
              0,
              this.bufferedDigests - evicted.digests.size,
            )
          }
        }
      }
      bucket = {
        window,
        period,
        ttlSeconds,
        digests: new Set(),
      }
      this.pending.set(hllKey, bucket)
    }

    if (bucket.digests.has(digest)) return

    if (this.bufferedDigests >= ACTIVE_USERS_MAX_BUFFERED_DIGESTS) {
      this.dropOldestBufferedDigest()
    }

    bucket.digests.add(digest)
    this.bufferedDigests += 1
  }

  private dropOldestBufferedDigest() {
    for (const [key, bucket] of this.pending) {
      const oldest = bucket.digests.values().next()
      if (!oldest.done) {
        bucket.digests.delete(oldest.value)
        this.bufferedDigests = Math.max(0, this.bufferedDigests - 1)
        if (bucket.digests.size === 0) {
          this.pending.delete(key)
        }
        return
      }
      this.pending.delete(key)
    }
  }

  private scheduleFlushTimer() {
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      void this.flush()
    }, ACTIVE_USERS_FLUSH_INTERVAL_MS)
    this.flushTimer.unref()
  }

  private async drainForShutdown(): Promise<void> {
    if (!this.inFlightFlush && this.pending.size === 0) return

    let timer: NodeJS.Timeout | undefined
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.shutdownDrainTimeoutMs)
      timer.unref()
    })

    const drain = async () => {
      if (this.inFlightFlush) {
        await this.inFlightFlush
      }
      if (this.pending.size > 0 && !this.inFlightFlush) {
        await this.flush()
      }
    }

    try {
      await Promise.race([drain(), deadline])
    } finally {
      clearTimeout(timer)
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
