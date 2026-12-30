import {
  ActiveUsersMetricsService,
  ActiveUsersRedisClient,
  ActiveUsersRedisPipeline,
  canonicalizeSyncTokens,
} from "modules/calendar-sync/services/active-users-metrics.service"

function createInMemoryRedis(): {
  client: ActiveUsersRedisClient
  salts: Map<string, { value: string; ttl: number }>
  hlls: Map<string, { items: Set<string>; ttl: number }>
} {
  const salts = new Map<string, { value: string; ttl: number }>()
  const hlls = new Map<string, { items: Set<string>; ttl: number }>()

  const client: ActiveUsersRedisClient = {
    async set(
      key: string,
      value: string,
      _ex: string,
      ttl: number,
      nx?: string,
    ) {
      if (nx === "NX" && salts.has(key)) return null
      salts.set(key, { value, ttl })
      return "OK"
    },
    async get(key: string) {
      return salts.get(key)?.value ?? null
    },
    multi() {
      const ops: (() => void)[] = []
      const pipeline: ActiveUsersRedisPipeline = {
        pfadd(key: string, ...elements: string[]) {
          ops.push(() => {
            let bucket = hlls.get(key)
            if (!bucket) {
              bucket = { items: new Set(), ttl: 0 }
              hlls.set(key, bucket)
            }
            for (const el of elements) bucket.items.add(el)
          })
          return pipeline
        },
        expire(key: string, ttl: number) {
          ops.push(() => {
            const bucket = hlls.get(key)
            if (bucket) bucket.ttl = ttl
          })
          return pipeline
        },
        async exec() {
          for (const op of ops) op()
          return []
        },
      }
      return pipeline
    },
    async pfcount(key: string) {
      return hlls.get(key)?.items.size ?? 0
    },
    async quit() {
      return "OK"
    },
    disconnect() {},
  } as unknown as ActiveUsersRedisClient

  return { client, salts, hlls }
}

describe("ActiveUsersMetricsService", () => {
  it("canonicalizes tokens deterministically regardless of order or duplicates", () => {
    expect(canonicalizeSyncTokens(["tok-b", "tok-a", "tok-b", ""])).toBe(
      "tok-a\0tok-b",
    )
    expect(canonicalizeSyncTokens([])).toBe("")
  })

  it("counts unique DAU/WAU/MAU without storing raw tokens and rotates salts across windows", async () => {
    const { client, salts, hlls } = createInMemoryRedis()
    const service = new ActiveUsersMetricsService()
    service.setRedisClientForTesting(client)

    const day1 = new Date("2026-12-11T10:00:00.000Z")
    const day2 = new Date("2026-12-12T10:00:00.000Z")

    // User A syncs twice on day 1 with calendars in different orders
    await service.recordSync(["cal-secret-a1", "cal-secret-a2"], day1)
    await service.recordSync(["cal-secret-a2", "cal-secret-a1"], day1)
    // User B syncs once on day 1
    await service.recordSync(["cal-secret-b1"], day1)

    expect(await service.getActiveCounts(day1)).toEqual({
      day: 2,
      week: 2,
      month: 2,
    })

    // User A syncs on day 2 (same ISO week & month): DAU=1, WAU=2, MAU=2
    await service.recordSync(["cal-secret-a1", "cal-secret-a2"], day2)
    expect(await service.getActiveCounts(day2)).toEqual({
      day: 1,
      week: 2,
      month: 2,
    })

    // Rotating salts: day1 and day2 have distinct salts and HLL buckets
    const saltDay1 = salts.get("metrics:active:salt:day:2026-12-11")?.value
    const saltDay2 = salts.get("metrics:active:salt:day:2026-12-12")?.value
    expect(saltDay1).toBeTruthy()
    expect(saltDay2).toBeTruthy()
    expect(saltDay1).not.toBe(saltDay2)

    // Raw tokens never appear in any Redis key, salt, or HLL digest
    const allStored = JSON.stringify({
      saltKeys: Array.from(salts.keys()),
      saltVals: Array.from(salts.values()),
      hllKeys: Array.from(hlls.keys()),
      hllVals: Array.from(hlls.values()).map((v) => Array.from(v.items)),
    })
    expect(allStored).not.toContain("cal-secret-a1")
    expect(allStored).not.toContain("cal-secret-a2")
    expect(allStored).not.toContain("cal-secret-b1")
  })

  it("swallows Redis failures so sync paths are never disrupted", async () => {
    const failingRedis = {
      set: jest.fn().mockRejectedValue(new Error("redis down")),
      get: jest.fn().mockRejectedValue(new Error("redis down")),
      multi: jest.fn(() => ({
        pfadd: jest.fn().mockReturnThis(),
        expire: jest.fn().mockReturnThis(),
        exec: jest.fn().mockRejectedValue(new Error("redis down")),
      })),
      pfcount: jest.fn().mockRejectedValue(new Error("redis down")),
      quit: jest.fn(),
      disconnect: jest.fn(),
    } as unknown as ActiveUsersRedisClient

    const service = new ActiveUsersMetricsService()
    service.setRedisClientForTesting(failingRedis)

    await expect(service.recordSync(["tok-1"])).resolves.toBeUndefined()
    await expect(service.getActiveCounts()).resolves.toBeNull()
  })

  it("micro-batches digests in memory, sends 1 pipeline per flush, and only issues EXPIRE once per period rotation", async () => {
    const { client, hlls } = createInMemoryRedis()
    let pipelineExecs = 0
    let pfaddCalls = 0
    let expireCalls = 0

    const trackedClient: ActiveUsersRedisClient = {
      ...client,
      pipeline() {
        const inner = client.multi()
        const pipe: ActiveUsersRedisPipeline = {
          pfadd(key: string, ...elements: string[]) {
            pfaddCalls += 1
            inner.pfadd(key, ...elements)
            return pipe
          },
          expire(key: string, seconds: number) {
            expireCalls += 1
            inner.expire(key, seconds)
            return pipe
          },
          async exec() {
            pipelineExecs += 1
            return inner.exec()
          },
        }
        return pipe
      },
    }

    const service = new ActiveUsersMetricsService()
    service.setRedisClientForTesting(trackedClient, { buffered: true })

    const day1 = new Date("2026-12-11T10:00:00.000Z")
    const day2 = new Date("2026-12-12T10:00:00.000Z")

    for (let i = 0; i < 20; i++) {
      await service.recordSync([`user-${i}`], day1)
    }
    // Duplicate sync in same batch deduplicated in memory
    await service.recordSync(["user-0"], day1)

    // Nothing flushed yet before explicit flush / timer / threshold
    expect(pipelineExecs).toBe(0)

    await service.flush()
    expect(pipelineExecs).toBe(1)
    expect(pfaddCalls).toBe(3)
    expect(expireCalls).toBe(3)
    expect(await service.getActiveCounts(day1)).toEqual({
      day: 20,
      week: 20,
      month: 20,
    })

    // Second flush on same period: 0 extra EXPIRE calls
    await service.recordSync(["user-21"], day1)
    await service.flush()
    expect(pipelineExecs).toBe(2)
    expect(pfaddCalls).toBe(6)
    expect(expireCalls).toBe(3)

    // Period rotation on day 2 (same week & month): only 1 new EXPIRE (for day)
    await service.recordSync(["user-22"], day2)
    await service.flush()
    expect(pipelineExecs).toBe(3)
    expect(expireCalls).toBe(4)
    expect(hlls.get("metrics:active:hll:day:2026-12-12")?.items.size).toBe(1)

    await service.onModuleDestroy()
  })

  it("flushes automatically at the 500-digest threshold and on module destroy", async () => {
    const { client } = createInMemoryRedis()
    let pipelineExecs = 0
    const trackedClient: ActiveUsersRedisClient = {
      ...client,
      pipeline() {
        const inner = client.multi()
        return {
          pfadd(key, ...els) {
            inner.pfadd(key, ...els)
            return this
          },
          expire(key, ttl) {
            inner.expire(key, ttl)
            return this
          },
          async exec() {
            pipelineExecs += 1
            return inner.exec()
          },
        }
      },
    }

    const service = new ActiveUsersMetricsService()
    service.setRedisClientForTesting(trackedClient, { buffered: true })

    const day = new Date("2026-12-11T10:00:00.000Z")
    // 167 distinct users * 3 windows = 501 digests -> triggers auto-flush at >= 500
    for (let i = 0; i < 167; i++) {
      await service.recordSync([`threshold-user-${i}`], day)
    }
    expect(pipelineExecs).toBe(1)

    // One more buffered user flushed by onModuleDestroy()
    await service.recordSync(["final-user"], day)
    expect(pipelineExecs).toBe(1)
    await service.onModuleDestroy()
    expect(pipelineExecs).toBe(2)
    expect(await service.getActiveCounts(day)).toEqual({
      day: 168,
      week: 168,
      month: 168,
    })
  })
})
