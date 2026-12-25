import { randomUUID } from "node:crypto"
import { RedisThrottlerStorage } from "@lyrolab/nest-shared/rate-limit"
import { ACCOUNT_RATE_LIMITS } from "modules/account/account-rate-limits"
import { getPerson } from "modules/account/person"
import {
  CALENDAR_MATCHES_RATE_LIMIT,
  SYNC_RATE_LIMIT,
} from "modules/sync/sync-rate-limit"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionApp } from "test-utils/account/deletion-app"

describe("the requests of one person about their account", () => {
  const test = new DeletionApp({ countsRequests: true })
  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(() => setAccountSwitches())
  afterEach(() => jest.restoreAllMocks())

  it.each([
    ["get", "/v1/account", ACCOUNT_RATE_LIMITS.read],
    ["post", "/v1/account", ACCOUNT_RATE_LIMITS.start],
    ["delete", "/v1/account", ACCOUNT_RATE_LIMITS.delete],
    ["post", "/v1/account/sign-out-others", ACCOUNT_RATE_LIMITS.signOutOthers],
  ] as const)(
    "are limited, and not those of another one: %s %s",
    async (method, path, { limit }) => {
      const ask = async (subject: string) => {
        for (const table of ["account", "closed_account"])
          await test.db.query(`DELETE FROM "${table}"`)
        const account = await test.addAccount(subject)
        const isStart = method === "post" && path === "/v1/account"
        const body = isStart
          ? { person: getPerson({ issuer: test.issuer, subject }) }
          : path === "/v1/account"
            ? { account, appleConfirmation: null }
            : { account }
        return test.send(
          method,
          path,
          subject,
          method === "get" ? undefined : body,
        )
      }
      const newLogin = () =>
        test.outside.addLogin({
          sessions: [{ id: "session", client: "mobile" }],
        }).id
      const alice = newLogin()

      const count = jest.spyOn(RedisThrottlerStorage.prototype, "increment")
      expect((await ask(alice)).status).toBe(200)
      expect(count).toHaveBeenCalledTimes(1)
      const [ofAlice] = count.mock.calls
      const [storage] = count.mock.contexts
      // The next ones are counted where the route counts them.
      for (let sent = 1; sent < limit - 1; sent++)
        await storage.increment(...ofAlice)

      expect((await ask(alice)).status).toBe(200)
      const refused = await ask(alice)
      expect(refused.status).toBe(429)
      expect(refused.body.code).toBe("TOO_MANY_REQUESTS")
      expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0)
      expect((await ask(newLogin())).status).toBe(200)
    },
  )

  const LEAVING = [
    ["delete", "/v1/account", ACCOUNT_RATE_LIMITS.delete],
    ["post", "/v1/account/sign-out-others", ACCOUNT_RATE_LIMITS.signOutOthers],
  ] as const
  const SYNCING = [
    ["post", "/v1/sync", SYNC_RATE_LIMIT],
    ["post", "/v1/account/calendar-matches", CALENDAR_MATCHES_RATE_LIMIT],
  ] as const

  /** The SQL of a request, without the switches: a server keeps them 5 seconds. */
  const watchDatabase = () => {
    const runner = Object.getPrototypeOf(test.db.createQueryRunner())
    const query = jest.spyOn(runner, "query")
    return () =>
      query.mock.calls
        .map(([sql]) => String(sql))
        .filter((sql) => !/"(feature_flag|client_version_limit)"/.test(sql))
  }

  it.each([
    ...[...LEAVING, ...SYNCING].flatMap(
      ([method, path, rule]) =>
        [
          [method, path, "of another person", "OTHER_ACCOUNT", rule],
          [method, path, "that exists nowhere", "ACCOUNT_NOT_STARTED", rule],
        ] as const,
    ),
    // Leaving works for a blocked account too.
    ...SYNCING.map(
      ([method, path, rule]) =>
        [method, path, "blocked by support", "SYNC_PAUSED", rule] as const,
    ),
  ])(
    "count when they are refused: %s %s, an account %s",
    async (method, path, which, code, { name, limit }) => {
      const alice = randomUUID()
      const own = await test.addAccount(alice, {}, "alice")
      const other = await test.addAccount(randomUUID(), {}, "bob")
      const isBlocked = code === "SYNC_PAUSED"
      if (isBlocked)
        await test.db.query(
          `UPDATE "account" SET "blockedAt" = now() WHERE "id" = $1`,
          [own],
        )
      const account = isBlocked
        ? own
        : which === "of another person"
          ? other
          : randomUUID()
      const ask = () => test.send(method, path, alice, { account })

      const count = jest.spyOn(RedisThrottlerStorage.prototype, "increment")
      const queries = watchDatabase()
      expect((await ask()).body.code).toBe(code)
      expect(queries()).not.toEqual([])
      expect(count).toHaveBeenCalledTimes(1)
      const [ofAlice] = count.mock.calls
      expect(ofAlice).toContain(name)
      const [storage] = count.mock.contexts
      for (let sent = 1; sent < limit; sent++)
        await storage.increment(...ofAlice)

      const before = queries().length
      const refused = await ask()
      expect(refused.status).toBe(429)
      expect(refused.body.code).toBe("TOO_MANY_REQUESTS")
      expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0)
      expect(queries().slice(before)).toEqual([])
      // Naming another account does not start another count.
      const next = test.send(method, path, alice, { account: randomUUID() })
      expect((await next).status).toBe(429)
    },
  )
})
