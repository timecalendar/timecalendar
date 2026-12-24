import { RedisThrottlerStorage } from "@lyrolab/nest-shared/rate-limit"
import { ACCOUNT_RATE_LIMITS } from "modules/account/account-rate-limits"
import { getPerson } from "modules/account/person"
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
})
