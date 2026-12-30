import { randomUUID } from "node:crypto"
import { RedisConfig } from "@lyrolab/nest-shared/redis"
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from "@nestjs/common"
import Redis from "ioredis"
import { isTestEnv } from "modules/shared/helpers/check-environment"

const REDIS_TIMEOUT_MS = 2_000
export const REVALIDATION_KEY_TTL_SECONDS = 30
const DEFAULT_REDIS_POLL_INTERVAL_MS = 100

const RELEASE_REVALIDATING_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`

const waitWithSignal = async (
  promise: Promise<unknown>,
  signal?: AbortSignal,
): Promise<void> => {
  if (!signal) {
    await promise
    return
  }
  if (signal.aborted) return
  let onAbort!: () => void
  const aborted = new Promise<void>((resolve) => {
    onAbort = () => resolve()
    signal.addEventListener("abort", onAbort, { once: true })
  })
  try {
    await Promise.race([promise, aborted])
  } finally {
    signal.removeEventListener("abort", onAbort)
  }
}

const sleepWithSignal = (ms: number, signal?: AbortSignal): Promise<void> => {
  if (signal?.aborted) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener("abort", finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    timer.unref?.()
    signal?.addEventListener("abort", finish, { once: true })
  })
}

/**
 * Tracks calendars actively being revalidated by background `SyncCalendarJob`
 * workers so:
 *  - Manual (synchronous) sync requests arriving while a worker holds
 *    `syncPlannedAt` wait for the in-flight worker and return fresh data
 *    instead of stale cached rows.
 *  - Automatic SWR and `cache-only` follow-up requests know whether a
 *    background revalidation is still in progress (`X-Sync-Revalidating: 1`).
 *
 * Uses an in-process promise map for immediate same-instance wakeups and a
 * short-TTL Redis key (`calendar:revalidating:<calendarId>`) for cross-instance
 * coordination, failing open on Redis errors.
 */
@Injectable()
export class CalendarRevalidationTracker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(CalendarRevalidationTracker.name)
  private redis: Redis | null = null
  private ownsRedisClient = false
  private keyPrefix = ""
  private pollIntervalMs = DEFAULT_REDIS_POLL_INTERVAL_MS
  private readonly inFlightLocal = new Map<string, Set<Promise<void>>>()
  private readonly pendingLocal = new Map<
    string,
    { token: string; expiresAt: number }
  >()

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
      this.logger.warn(
        `Calendar revalidation tracker Redis error: ${String(error)}`,
      )
    })
    void client.connect().catch((error) => {
      this.logger.warn(
        `Calendar revalidation tracker Redis connect failed: ${String(error)}`,
      )
    })
    this.redis = client
    this.ownsRedisClient = true
  }

  async onModuleDestroy() {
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

  /** Test seam to attach an external Redis client with an isolated key prefix. */
  setRedisClientForTesting(
    client: Redis | null,
    keyPrefix = "",
    pollIntervalMs = DEFAULT_REDIS_POLL_INTERVAL_MS,
  ): void {
    this.redis = client
    this.ownsRedisClient = false
    this.keyPrefix = keyPrefix
    this.pollIntervalMs = pollIntervalMs
  }

  private redisKey(calendarId: string): string {
    return `${this.keyPrefix}calendar:revalidating:${calendarId}`
  }

  private queuedRedisKey(calendarId: string): string {
    return `${this.keyPrefix}calendar:revalidating:queued:${calendarId}`
  }

  private isPendingLocal(calendarId: string, nowMs: number): boolean {
    const entry = this.pendingLocal.get(calendarId)
    if (!entry) return false
    if (entry.expiresAt <= nowMs) {
      this.pendingLocal.delete(calendarId)
      return false
    }
    return true
  }

  /**
   * Marks calendars as queued for background revalidation so `cache-only`
   * follow-up polls arriving while the BullMQ job is still waiting still
   * observe `X-Sync-Revalidating: 1`. Local state updates synchronously and
   * Redis writes run best-effort so a stalled Redis never blocks cached reads.
   */
  markQueued(calendarIds: readonly string[]): string | undefined {
    if (calendarIds.length === 0) return undefined
    const token = randomUUID()
    const expiresAt = Date.now() + REVALIDATION_KEY_TTL_SECONDS * 1000
    for (let i = 0; i < calendarIds.length; i++) {
      this.pendingLocal.set(calendarIds[i], { token, expiresAt })
    }
    const client = this.redis
    if (client) {
      const pipeline = client.pipeline()
      for (let i = 0; i < calendarIds.length; i++) {
        pipeline.set(
          this.queuedRedisKey(calendarIds[i]),
          token,
          "EX",
          REVALIDATION_KEY_TTL_SECONDS,
        )
      }
      void pipeline.exec().catch((error: unknown) => {
        this.logger.warn(
          `Calendar queued revalidation mark failed: ${String(error)}`,
        )
      })
    }
    return token
  }

  /**
   * Clears queued revalidation markers (e.g. on enqueue failure or after a
   * synchronous refresh finished). When `token` is provided, only entries
   * written by that enqueue are removed so a late failure never clears a newer
   * enqueue.
   */
  clearQueued(calendarIds: readonly string[], token?: string): void {
    if (calendarIds.length === 0) return
    for (let i = 0; i < calendarIds.length; i++) {
      const id = calendarIds[i]
      const entry = this.pendingLocal.get(id)
      if (entry && (token === undefined || entry.token === token)) {
        this.pendingLocal.delete(id)
      }
    }
    const client = this.redis
    if (!client) return
    if (token !== undefined) {
      const pipeline = client.pipeline()
      for (let i = 0; i < calendarIds.length; i++) {
        pipeline.eval(
          RELEASE_REVALIDATING_LUA,
          1,
          this.queuedRedisKey(calendarIds[i]),
          token,
        )
      }
      void pipeline.exec().catch((error: unknown) => {
        this.logger.warn(
          `Calendar queued revalidation clear failed: ${String(error)}`,
        )
      })
      return
    }
    void client
      .del(...calendarIds.map((id) => this.queuedRedisKey(id)))
      .catch((error: unknown) => {
        this.logger.warn(
          `Calendar queued revalidation clear failed: ${String(error)}`,
        )
      })
  }

  async track<T>(calendarId: string, work: () => Promise<T>): Promise<T> {
    let release!: () => void
    const done = new Promise<void>((resolve) => {
      release = resolve
    })
    let set = this.inFlightLocal.get(calendarId)
    if (!set) {
      set = new Set()
      this.inFlightLocal.set(calendarId, set)
    }
    set.add(done)

    const client = this.redis
    const key = this.redisKey(calendarId)
    const token = randomUUID()
    let redisMarked = false

    if (client) {
      try {
        await client.set(key, token, "EX", REVALIDATION_KEY_TTL_SECONDS)
        redisMarked = true
      } catch (error) {
        this.logger.warn(
          `Calendar revalidation mark failed for ${calendarId}: ${String(error)}`,
        )
      }
    }

    try {
      return await work()
    } finally {
      this.pendingLocal.delete(calendarId)
      if (client) {
        if (redisMarked) {
          try {
            await client.eval(RELEASE_REVALIDATING_LUA, 1, key, token)
          } catch (error) {
            this.logger.warn(
              `Calendar revalidation unmark failed for ${calendarId}: ${String(error)}`,
            )
          }
        }
        try {
          await client.del(this.queuedRedisKey(calendarId))
        } catch (error) {
          this.logger.warn(
            `Calendar queued revalidation unmark failed for ${calendarId}: ${String(error)}`,
          )
        }
      }
      set.delete(done)
      if (set.size === 0 && this.inFlightLocal.get(calendarId) === set) {
        this.inFlightLocal.delete(calendarId)
      }
      release()
    }
  }

  async hasAnyRevalidating(calendarIds: readonly string[]): Promise<boolean> {
    if (calendarIds.length === 0) return false
    const nowMs = Date.now()
    for (let i = 0; i < calendarIds.length; i++) {
      const id = calendarIds[i]
      const set = this.inFlightLocal.get(id)
      if ((set && set.size > 0) || this.isPendingLocal(id, nowMs)) return true
    }
    const client = this.redis
    if (!client) return false
    try {
      const keys: string[] = []
      for (let i = 0; i < calendarIds.length; i++) {
        keys.push(
          this.redisKey(calendarIds[i]),
          this.queuedRedisKey(calendarIds[i]),
        )
      }
      const values = await client.mget(...keys)
      return values.some((value) => value !== null)
    } catch (error) {
      this.logger.warn(
        `Calendar revalidation status check failed: ${String(error)}`,
      )
      return false
    }
  }

  /**
   * Waits for any actively revalidating calendars in `calendarIds` to finish,
   * bounded by `signal`. Returns `true` when at least one calendar was
   * revalidating so the caller knows to reload fresh DB metadata/content.
   */
  async waitForRevalidating(
    calendarIds: readonly string[],
    signal?: AbortSignal,
  ): Promise<boolean> {
    if (calendarIds.length === 0 || signal?.aborted) return false

    let waited = false
    const localPromises: Promise<void>[] = []
    let remoteCandidateIds: string[] = []

    for (let i = 0; i < calendarIds.length; i++) {
      const id = calendarIds[i]
      const set = this.inFlightLocal.get(id)
      if (set && set.size > 0) {
        for (const promise of set) localPromises.push(promise)
      } else {
        remoteCandidateIds.push(id)
      }
    }

    if (localPromises.length > 0) {
      waited = true
      await waitWithSignal(Promise.all(localPromises), signal)
      if (signal?.aborted) return waited
    }

    const client = this.redis
    if (!client || remoteCandidateIds.length === 0) return waited

    while (remoteCandidateIds.length > 0 && !signal?.aborted) {
      let values: (string | null)[]
      try {
        values = await client.mget(
          ...remoteCandidateIds.map((id) => this.redisKey(id)),
        )
      } catch (error) {
        this.logger.warn(
          `Calendar revalidation wait poll failed: ${String(error)}`,
        )
        break
      }

      const stillActive: string[] = []
      for (let i = 0; i < remoteCandidateIds.length; i++) {
        if (values[i] !== null) stillActive.push(remoteCandidateIds[i])
      }
      if (stillActive.length === 0) break

      waited = true
      remoteCandidateIds = stillActive
      await sleepWithSignal(this.pollIntervalMs, signal)
    }

    return waited
  }
}
