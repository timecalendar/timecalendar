import { subDays } from "date-fns"
import {
  UNUSED_LOGINS_LIMIT,
  UnusedLoginsService,
} from "modules/account/deletion/services/unused-logins.service"
import { getPerson } from "modules/account/person"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionApp } from "test-utils/account/deletion-app"

const NOW = new Date("2028-06-15T08:00:00Z")

describe("the cleaning of logins without an account", () => {
  const test = new DeletionApp()
  const { outside } = test

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
    // Without one account the cleaning does not trust the database.
    await test.addAccount(addLogin(100))
  })

  const run = () => test.app.get(UnusedLoginsService).run(NOW)
  const addLogin = (days: number) =>
    outside.addLogin({ createdAt: subDays(NOW, days) }).id
  const start = (subject: string) =>
    test.send("post", "/v1/account", subject, {
      person: getPerson({ issuer: test.issuer, subject }),
    })
  const erasures = () =>
    outside.requests.filter((request) => request.startsWith("DELETE"))

  it("erases the logins of 30 and 31 days, and not the one of 29", async () => {
    const [day29, day30, day31] = [29, 30, 31].map(addLogin)
    await run()
    expect(outside.logins.has(day29)).toBe(true)
    expect(outside.logins.has(day30)).toBe(false)
    expect(outside.logins.has(day31)).toBe(false)
    // The one with an account.
    expect(outside.logins.size).toBe(2)
  })

  it("starts nothing with a token of an erased login", async () => {
    const login = addLogin(31)
    await run()
    expect((await start(login)).body.code).toBe("ACCOUNT_DELETED")
  })

  it("tells an erased login nothing false about the account of another person", async () => {
    const login = addLogin(31)
    await run()
    const [{ id: account }] = await test.accounts()
    const sent = { account, appleConfirmation: null }

    const answer = await test.send("delete", "/v1/account", login, sent)

    expect(answer.status).toBe(409)
    expect(answer.body.code).toBe("OTHER_ACCOUNT")
    expect(await test.accounts()).toHaveLength(1)
  })

  it("keeps a login whose account started between the count and the erasure", async () => {
    const login = addLogin(31)
    const repository = test.app.get(UnusedLoginsService)["repository"]
    const find = repository.findKnownSubjects.bind(repository)
    const spy = jest
      .spyOn(repository, "findKnownSubjects")
      .mockImplementation(async (issuer) => {
        const known = await find(issuer)
        expect((await start(login)).status).toBe(200)
        return known
      })
    await run().finally(() => spy.mockRestore())

    expect(erasures()).toEqual([])
    expect(await test.accounts()).toHaveLength(2)
  })

  it("makes a start wait for the erasure, then refuses it", async () => {
    const login = addLogin(31)
    let started: Promise<{ body: { code?: string } }> | undefined
    outside.onLoginRequest = async () => {
      started = start(login).then((answer) => answer)
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    await run()
    expect((await started)?.body.code).toBe("ACCOUNT_DELETED")
    expect(await test.accounts()).toHaveLength(1)
  })

  it("leaves a deletion in progress to its own job", async () => {
    const login = addLogin(31)
    await test.db.query(
      `INSERT INTO "closed_account" ("id", "issuer", "subject") VALUES (uuid_generate_v4(), $1, $2)`,
      [test.issuer, login],
    )
    await run()
    expect(erasures()).toEqual([])
  })

  it("keeps a login of the kept list", async () => {
    const reviewer = addLogin(400)
    outside.settings.keptLogins = [reviewer]
    await run()
    outside.settings.keptLogins = null
    await expect(
      run().finally(() => (outside.settings.keptLogins = [])),
    ).rejects.toThrow("ACCOUNT_KEPT_LOGINS")
    expect(outside.logins.has(reviewer)).toBe(true)
  })

  it("erases a limited number in one run, the oldest first", async () => {
    const oldest = addLogin(99)
    const logins = Array.from({ length: UNUSED_LOGINS_LIMIT }, () =>
      addLogin(31),
    )
    await run()
    expect(erasures()).toHaveLength(UNUSED_LOGINS_LIMIT)
    expect(outside.logins.has(oldest)).toBe(false)
    expect(logins.filter((id) => outside.logins.has(id))).toHaveLength(1)
  })

  it("reads every page of the logins", async () => {
    for (let i = 0; i < 510; i += 1) addLogin(1)
    const last = addLogin(31)
    await run()
    expect(outside.logins.has(last)).toBe(false)
  })

  describe("erases nothing", () => {
    beforeEach(() => void addLogin(31))

    it("when the login server fails", async () => {
      outside.down.add("login")
      await expect(run()).rejects.toThrow("The login server")
      expect(outside.logins.size).toBe(2)
    })

    it.each([
      ["is empty", "[]"],
      ["is not a list", "{}"],
      ["is a page of a proxy", "<html>"],
      ["has a login without a date", `[{"id":"a"}]`],
    ])("when its answer %s", async (_what, body) => {
      const real = globalThis.fetch
      const spy = jest
        .spyOn(globalThis, "fetch")
        .mockImplementation((url, init) =>
          (url as string).includes("/users?")
            ? Promise.resolve(new Response(body))
            : real(url, init),
        )
      await run()
        .catch((error: Error) => expect(error.name).toBe("OutsideError"))
        .finally(() => spy.mockRestore())
      expect(erasures()).toEqual([])
    })

    it("when the database fails", async () => {
      const repository = test.app.get(UnusedLoginsService)["repository"]
      const spy = jest
        .spyOn(repository, "findKnownSubjects")
        .mockRejectedValue(new Error("connection lost"))
      await expect(run()).rejects.toThrow()
      spy.mockRestore()
      expect(erasures()).toEqual([])
    })

    it("when the database has no account at all", async () => {
      await test.db.query(`DELETE FROM "account"`)
      await run()
      expect(erasures()).toEqual([])
    })
  })

  it("stops, and forgets nothing, when an erasure fails", async () => {
    addLogin(31)
    addLogin(32)
    outside.onLoginRequest = () => Promise.reject(new Error("cut"))
    await expect(run()).rejects.toThrow()
    expect(erasures()).toHaveLength(1)
    expect(outside.logins.size).toBe(3)
    expect(await test.closed()).toEqual([])
  })
})
