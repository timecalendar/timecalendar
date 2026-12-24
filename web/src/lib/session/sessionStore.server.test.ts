import { describe, expect, it } from "vitest"
import type { Session } from "./sessionStore.server"
import { ALICE, DAY, HOUR, sessionFixtures } from "./testing/sessionFixtures"
import { UnavailableError } from "./unavailable"

const setUp = () => {
  const fixtures = sessionFixtures()
  const session = (isLong = false): Session => ({
    person: ALICE,
    signedInAt: fixtures.now(),
    lastUsedAt: fixtures.now(),
    isLong,
    tokens: fixtures.newTokens(),
    apple: null,
  })
  return { ...fixtures, session }
}

describe("the session store", () => {
  it("gives a session back, under a new id each time", async () => {
    const { store, session } = setUp()
    const saved = session()
    const id = await store.create(saved)
    expect(await store.read(id)).toEqual(saved)
    expect(await store.create(saved)).not.toBe(id)
    expect(await store.read("unknown")).toBeNull()
  })

  it("puts neither the id nor a token in Redis, readable", async () => {
    const { store, session, fake } = setUp()
    const id = await store.create(session())
    expect(fake.keys()).toHaveLength(1)
    for (const secret of [id, "access-alice", "refresh-alice", ALICE])
      expect(fake.dump()).not.toContain(secret)
  })

  it("does not open a session that was moved to another key", async () => {
    const { store, session, fake } = setUp()
    const [mine, other] = [
      await store.create(session()),
      await store.create(session()),
    ]
    const [from = "", to = ""] = fake.keys()
    const sealed = (await fake.redis.get(from)) ?? ""
    const before = (await fake.redis.get(to)) ?? ""
    await fake.redis.eval("", 1, to, before, sealed, String(HOUR))
    expect(await store.read(mine)).not.toBeNull()
    expect(await store.read(other)).toBeNull()
  })

  it("ends 12 hours after the sign-in, however much it is used", async () => {
    const { store, session, now, wait } = setUp()
    const id = await store.create(session())
    for (let hour = 0; hour < 11; hour++) {
      wait(HOUR)
      await store.change(id, (current) => ({ ...current, lastUsedAt: now() }))
    }
    wait(HOUR - 1)
    expect(await store.read(id)).not.toBeNull()
    wait(1)
    expect(await store.read(id)).toBeNull()
  })

  it("ends 30 days after the last use when the student stays signed in", async () => {
    const { store, session, now, wait } = setUp()
    const id = await store.create(session(true))
    wait(29 * DAY)
    await store.change(id, (current) => ({ ...current, lastUsedAt: now() }))
    wait(30 * DAY - 1)
    expect(await store.read(id)).not.toBeNull()
    wait(1)
    expect(await store.read(id)).toBeNull()
  })

  it("changes a session one request at a time", async () => {
    const { store, session } = setUp()
    const id = await store.create(session())
    const steps: string[] = []
    const change = (name: string) =>
      store.change(id, async (current) => {
        steps.push(`${name} starts`)
        await new Promise((resolve) => setTimeout(resolve, 20))
        steps.push(`${name} ends`)
        return current
      })
    await Promise.all([change("first"), change("second")])
    expect(steps).toEqual([
      "first starts",
      "first ends",
      "second starts",
      "second ends",
    ])
  })

  it("never writes again a session that ended meanwhile", async () => {
    const { store, session, fake } = setUp()
    const id = await store.create(session())
    await store.change(id, (current) => {
      fake.empty()
      return { ...current, isLong: true }
    })
    expect(await store.read(id)).toBeNull()
    expect(fake.keys()).toEqual([])
  })

  it.each([
    ["write over", (late: Session) => ({ ...late, person: "late" })],
    ["end", () => null],
  ])(
    "does not let work that outlived its lock %s the newer session",
    async (_, late) => {
      const { store, session, wait } = setUp()
      const id = await store.create(session())
      const seen: string[] = []
      await store.change(id, async (current) => {
        seen.push(current.person)
        if (current.person !== ALICE) return current
        wait(25_000)
        await store.change(id, (free) => ({ ...free, person: "newer" }))
        return late(current)
      })
      expect(seen).toEqual([ALICE, "newer"])
      expect((await store.read(id))?.person).toBe("newer")
    },
  )

  it("frees the session when the work fails", async () => {
    const { store, session } = setUp()
    const id = await store.create(session())
    await expect(
      store.change(id, () => Promise.reject(new Error("no"))),
    ).rejects.toThrow("no")
    expect(await store.change(id, () => null)).not.toBeNull()
    expect(await store.read(id)).toBeNull()
  })

  it("says that Redis is away, without its address, and works when it is back", async () => {
    const { store, session, fake } = setUp()
    const id = await store.create(session())
    fake.leave()
    for (const work of [
      () => store.check(),
      () => store.read(id),
      () => store.create(session()),
      () => store.change(id, () => null),
    ]) {
      const error = await work().catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(UnavailableError)
      expect((error as Error).message).toBe("The sessions cannot be reached")
      expect((error as Error).cause).toBeUndefined()
    }
    fake.comeBack()
    expect(await store.read(id)).not.toBeNull()
  })

  it("signs everybody out when Redis comes back empty", async () => {
    const { store, session, fake } = setUp()
    const id = await store.create(session())
    fake.empty()
    expect(await store.read(id)).toBeNull()
    expect(await store.change(id, (current) => current)).toBeNull()
  })
})
