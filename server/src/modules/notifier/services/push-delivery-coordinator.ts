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

export const PUSH_DIGEST_SCOPE = "_digest"
export const PUSH_ANY_SCOPE = "_any"

const REDIS_TIMEOUT_MS = 2_000
const LOCK_TTL_MS = 15_000
const LOCK_WAIT_LIMIT_MS = 15_000
const LOCK_RETRY_BASE_MS = 25
const LOCK_RETRY_JITTER_MS = 25
const WATERMARK_TTL_SECONDS = 24 * 60 * 60
const MAX_LOCAL_WATERMARK_ENTRIES = 10_000

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`

const UPDATE_WATERMARK_LUA = `
local key = KEYS[1]
local scope = ARGV[1]
local order = ARGV[2]
local ttl = tonumber(ARGV[3])
local curScope = redis.call("hget", key, scope)
if (not curScope) or (order > curScope) then
  redis.call("hset", key, scope, order)
end
local curAny = redis.call("hget", key, "_any")
if (not curAny) or (order > curAny) then
  redis.call("hset", key, "_any", order)
end
redis.call("expire", key, ttl)
return 1
`

type LocalWatermarkEntry = {
  scopes: Map<string, string>
  expiresAt: number
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Coordinates per-subscription push notification delivery order across
 * concurrent BullMQ workers (and replicas when Redis is attached):
 *
 * 1. Serializes in-flight sends for the same `subscriptionId` (without blocking
 *    other subscriptions, preserving full queue concurrency across users).
 * 2. Tracks per-subscription monotonic delivery watermarks so a delayed or
 *    retried older job (`new`) can never overwrite a newer already-delivered
 *    change (`cancel` or newer digest) via `collapseId`.
 */
@Injectable()
export class PushDeliveryCoordinator implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PushDeliveryCoordinator.name)
  private redis: Redis | null = null
  private ownsRedisClient = false
  private keyPrefix = ""
  private readonly inFlightBySubscription = new Map<string, Promise<void>>()
  private readonly localWatermarks = new Map<string, LocalWatermarkEntry>()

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
        `Push delivery coordinator Redis error: ${String(error)}`,
      )
    })
    void client.connect().catch((error) => {
      this.logger.warn(
        `Push delivery coordinator Redis connect failed: ${String(error)}`,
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
  setRedisClientForTesting(client: Redis | null, keyPrefix = ""): void {
    this.redis = client
    this.ownsRedisClient = false
    this.keyPrefix = keyPrefix
    this.localWatermarks.clear()
  }

  clearLocalStateForTesting(): void {
    this.localWatermarks.clear()
  }

  /**
   * Serializes delivery for `subscriptionId`, drops the delivery if a newer
   * conflicting push was already delivered, and advances the watermark only
   * when `deliver()` returns `true`.
   */
  async runOrderedDelivery(
    params: {
      subscriptionId: string
      scopeKey: string
      orderingKey: string
    },
    deliver: () => Promise<boolean>,
  ): Promise<boolean> {
    const { subscriptionId, scopeKey, orderingKey } = params

    return this.withLocalLock(subscriptionId, () =>
      this.withRedisLock(subscriptionId, async () => {
        if (await this.isSuperseded(subscriptionId, scopeKey, orderingKey)) {
          return false
        }
        const delivered = await deliver()
        if (delivered) {
          await this.recordDelivered(subscriptionId, scopeKey, orderingKey)
        }
        return delivered
      }),
    )
  }

  private async withLocalLock<T>(
    subscriptionId: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const previous =
      this.inFlightBySubscription.get(subscriptionId) ?? Promise.resolve()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const tail = previous.then(() => gate)
    this.inFlightBySubscription.set(subscriptionId, tail)

    await previous
    try {
      return await work()
    } finally {
      release()
      if (this.inFlightBySubscription.get(subscriptionId) === tail) {
        this.inFlightBySubscription.delete(subscriptionId)
      }
    }
  }

  private async withRedisLock<T>(
    subscriptionId: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const client = this.redis
    if (!client) return work()

    const lockKey = `${this.keyPrefix}push:lock:${subscriptionId}`
    const token = randomUUID()
    const deadline = Date.now() + LOCK_WAIT_LIMIT_MS
    let acquired = false

    while (Date.now() < deadline) {
      try {
        const res = await client.set(lockKey, token, "PX", LOCK_TTL_MS, "NX")
        if (res === "OK") {
          acquired = true
          break
        }
      } catch (error) {
        // Fail open on transient Redis errors so push delivery is never wedged.
        this.logger.warn(
          `Push delivery lock acquire failed for ${subscriptionId}: ${String(error)}`,
        )
        break
      }
      const jitter = Math.floor(Math.random() * LOCK_RETRY_JITTER_MS)
      await sleep(LOCK_RETRY_BASE_MS + jitter)
    }

    try {
      return await work()
    } finally {
      if (acquired) {
        try {
          await client.eval(RELEASE_LOCK_LUA, 1, lockKey, token)
        } catch (error) {
          this.logger.warn(
            `Push delivery lock release failed for ${subscriptionId}: ${String(error)}`,
          )
        }
      }
    }
  }

  private async isSuperseded(
    subscriptionId: string,
    scopeKey: string,
    orderingKey: string,
  ): Promise<boolean> {
    const fields =
      scopeKey === PUSH_DIGEST_SCOPE
        ? [PUSH_DIGEST_SCOPE, PUSH_ANY_SCOPE]
        : [scopeKey, PUSH_DIGEST_SCOPE]

    // Check local cache first.
    const localEntry = this.getLocalWatermarkEntry(subscriptionId)
    if (localEntry) {
      for (const field of fields) {
        const wm = localEntry.scopes.get(field)
        if (wm && orderingKey < wm) return true
      }
    }

    const client = this.redis
    if (!client) return false

    const wmKey = `${this.keyPrefix}push:wm:${subscriptionId}`
    try {
      const values = await client.hmget(wmKey, ...fields)
      for (const wm of values) {
        if (wm && orderingKey < wm) return true
      }
    } catch (error) {
      this.logger.warn(
        `Push delivery watermark read failed for ${subscriptionId}: ${String(error)}`,
      )
    }
    return false
  }

  private async recordDelivered(
    subscriptionId: string,
    scopeKey: string,
    orderingKey: string,
  ): Promise<void> {
    this.updateLocalWatermark(subscriptionId, scopeKey, orderingKey)

    const client = this.redis
    if (!client) return

    const wmKey = `${this.keyPrefix}push:wm:${subscriptionId}`
    try {
      await client.eval(
        UPDATE_WATERMARK_LUA,
        1,
        wmKey,
        scopeKey,
        orderingKey,
        String(WATERMARK_TTL_SECONDS),
      )
    } catch (error) {
      this.logger.warn(
        `Push delivery watermark write failed for ${subscriptionId}: ${String(error)}`,
      )
    }
  }

  private getLocalWatermarkEntry(
    subscriptionId: string,
  ): LocalWatermarkEntry | undefined {
    const entry = this.localWatermarks.get(subscriptionId)
    if (!entry) return undefined
    if (Date.now() >= entry.expiresAt) {
      this.localWatermarks.delete(subscriptionId)
      return undefined
    }
    this.localWatermarks.delete(subscriptionId)
    this.localWatermarks.set(subscriptionId, entry)
    return entry
  }

  private updateLocalWatermark(
    subscriptionId: string,
    scopeKey: string,
    orderingKey: string,
  ): void {
    let entry = this.getLocalWatermarkEntry(subscriptionId)
    const expiresAt = Date.now() + WATERMARK_TTL_SECONDS * 1000
    if (!entry) {
      if (this.localWatermarks.size >= MAX_LOCAL_WATERMARK_ENTRIES) {
        const oldest = this.localWatermarks.keys().next()
        if (!oldest.done) this.localWatermarks.delete(oldest.value)
      }
      entry = { scopes: new Map<string, string>(), expiresAt }
      this.localWatermarks.set(subscriptionId, entry)
    } else {
      entry.expiresAt = expiresAt
    }

    const curScope = entry.scopes.get(scopeKey)
    if (!curScope || orderingKey > curScope) {
      entry.scopes.set(scopeKey, orderingKey)
    }
    const curAny = entry.scopes.get(PUSH_ANY_SCOPE)
    if (!curAny || orderingKey > curAny) {
      entry.scopes.set(PUSH_ANY_SCOPE, orderingKey)
    }
  }
}
