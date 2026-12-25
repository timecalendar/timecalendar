import { QueueService } from "@lyrolab/nest-shared/queue"
import { Logger } from "@nestjs/common"
import * as constants from "config/constants"
import { addDays, subDays, subHours } from "date-fns"
import { AccountDeletionJob } from "modules/account/deletion/jobs/deletion.jobs"
import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { ClosedAccountsService } from "modules/account/deletion/services/closed-accounts.service"
import { lockLogin } from "modules/account/login-lock"
import { getPerson } from "modules/account/person"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionApp } from "test-utils/account/deletion-app"

const APPLE_TOKEN = "token-of-apple"

describe("deleting an account", () => {
  const test = new DeletionApp()
  const { outside } = test
  let alice: string
  let account: string

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
    alice = outside.addLogin().id
    account = await test.addAccount(alice)
  })
  afterEach(() => jest.restoreAllMocks())

  const remove = (appleConfirmation: string | null = null) =>
    test.send("delete", "/v1/account", alice, { account, appleConfirmation })
  const start = () =>
    test.send("post", "/v1/account", alice, {
      person: getPerson({ issuer: test.issuer, subject: alice }),
    })
  const finishAll = (now?: Date) =>
    test.app.get(AccountDeletionService).finishAll(now)
  const pendingAge = (now?: Date) =>
    test.app.get(ClosedAccountsService).getPendingAge(now)
  /** A second sign-in with Apple of this student. */
  const signInAgain = (subject: string) => {
    const token = test.sign(subject, "second")
    outside.appleTokens.set(token, APPLE_TOKEN)
    return token
  }
  const contentRows = async () => {
    const counts = await Promise.all(
      ["account", "sync_record", "sync_accepted", "account_calendar"].map(
        (table) =>
          test.db.query(`SELECT count(*)::int AS "count" FROM "${table}"`),
      ),
    )
    return counts.map(([{ count }]) => count)
  }
  /** Shortens every wait, and gives the ones that were asked. */
  const shortenWaits = () => {
    const wait = AbortSignal.timeout.bind(AbortSignal)
    return jest
      .spyOn(AbortSignal, "timeout")
      .mockImplementation((ms) => wait(ms / 50))
  }

  // The same steps on the server of the simulator: `server.test.ts` of client-core.
  it("says of an account of the erased login that it is another one", async () => {
    await remove()
    await finishAll()
    const login = outside.addLogin().id
    const begun = await test.send("post", "/v1/account", login, {
      person: getPerson({ issuer: test.issuer, subject: login }),
    })
    const second = begun.body.account.id
    const end = { account: second, appleConfirmation: null }
    await test.send("delete", "/v1/account", login, end)

    const codes: string[] = []
    for (const [subject, named] of [
      [alice, account],
      [login, second],
      [login, account],
    ]) {
      const asked = { account: named, tokens: [] }
      const path = "/v1/account/calendar-matches"
      codes.push((await test.send("post", path, subject, asked)).body.code)
    }

    expect(codes).toEqual([
      "ACCOUNT_DELETED",
      "ACCOUNT_DELETED",
      "OTHER_ACCOUNT",
    ])
  })

  it("withdraws Apple, erases everything, writes the record, then the login", async () => {
    const bob = outside.addLogin().id
    const other = await test.addAccount(bob)

    const answer = await remove(signInAgain(alice))

    expect(answer.status).toBe(200)
    expect(answer.body).toEqual({ apple: "withdrawn" })
    expect(outside.withdrawn).toEqual([APPLE_TOKEN])
    expect(await contentRows()).toEqual([1, 1, 1, 1])
    expect(await test.accounts()).toMatchObject([{ id: other }])
    const record = JSON.parse(
      outside.records.get(`test/deletions/${account}.json`)!,
    )
    expect(record).toEqual({
      version: 1,
      account,
      closedAt: expect.any(String),
      person: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(await test.closed()).toMatchObject([
      { id: account, recordWrittenAt: expect.any(Date), loginErasedAt: null },
    ])
    expect(test.queued).toEqual([["account_deletion", {}, expect.anything()]])

    jest.replaceProperty(constants, "ACCOUNT_DELETION_CRON", "*/5 * * * *")
    await test.app.get(AccountDeletionJob).process()

    expect([...outside.logins.keys()]).toEqual([bob])
    expect(await test.closed()).toMatchObject([
      { loginErasedAt: expect.any(Date) },
    ])
    expect(await pendingAge()).toBe(0)
  })

  it("leaves a calendar to the other people who have it", async () => {
    const bob = await test.addAccount(outside.addLogin().id)
    // Alice adds the calendar of Bob, beside her own.
    await test.db.query(
      `INSERT INTO "account_calendar" ("accountId", "subscriptionId", "calendarId", "addressKey")
       SELECT $1, 'shared', "calendarId", 'shared' FROM "account_calendar"
       WHERE "accountId" = $2`,
      [account, bob],
    )
    const read = (table: string) =>
      test.db.query(`SELECT * FROM "${table}" ORDER BY 1`)
    const calendars = await read("calendar")
    const links = await read("account_calendar")
    expect([calendars.length, links.length]).toEqual([2, 3])

    expect((await remove()).status).toBe(200)

    // A calendar belongs to nobody, so hers stays on the server as well.
    expect(await read("calendar")).toEqual(calendars)
    expect(await read("account_calendar")).toEqual(
      links.filter((link: { accountId: string }) => link.accountId === bob),
    )
  })

  it("works while sync is paused, and for an account support blocked", async () => {
    await test.db.query(`UPDATE "feature_flag" SET "enabled" = false`)
    await test.db.query(`UPDATE "account" SET "blockedAt" = now()`)

    // The website finds the id of the account this way, then deletes.
    const state = await test.send("get", "/v1/account", alice)
    expect(state.status).toBe(200)
    expect(state.body.account.id).toBe(account)
    const answer = await remove()

    expect(answer.body).toEqual({ apple: "skipped" })
    expect(await contentRows()).toEqual([0, 0, 0, 0])
  })

  it.each([
    ["the token of another person", () => signInAgain(outside.addLogin().id)],
    ["a refused token", () => "nonsense"],
  ])("deletes nothing with %s of Apple", async (_what, token) => {
    const answer = await remove(token())

    expect(answer.status).toBe(409)
    expect(answer.body.code).toBe("OTHER_PERSON")
    expect(await contentRows()).toEqual([1, 1, 1, 1])
    expect(await test.closed()).toEqual([])
    expect(outside.withdrawn).toEqual([])
    expect(outside.records.size).toBe(0)
  })

  it.each([
    ["Apple fails", () => outside.down.add("apple")],
    ["the login server fails", () => outside.down.add("login")],
    ["it kept no token of Apple", () => outside.appleTokens.clear()],
  ])("deletes and says that Apple failed when %s", async (_what, arrange) => {
    const token = signInAgain(alice)
    arrange()

    const answer = await remove(token)

    expect(answer.body).toEqual({ apple: "failed" })
    expect(await contentRows()).toEqual([0, 0, 0, 0])
  })

  it("gives up on Apple and on the storage after 5 seconds each", async () => {
    const waits = shortenWaits()
    const token = signInAgain(alice)
    outside.silent.add("apple").add("storage")

    const answer = await remove(token)

    expect(answer.status).toBe(200)
    expect(answer.body).toEqual({ apple: "failed" })
    expect(waits.mock.calls).toEqual([[5000], [5000]])
    expect(await contentRows()).toEqual([0, 0, 0, 0])
    expect(await test.closed()).toMatchObject([{ recordWrittenAt: null }])
  })

  /**
   * The deletion page counts on it: one of our codes says that nothing was
   * deleted. `ACCOUNT_DELETED`, on a repeated one, is the only exception.
   */
  describe("answers without a code of ours once the content is gone", () => {
    const fail = () => {
      throw new Error("injected")
    }
    it.each([
      ["hashing the person", () => jest.spyOn(records(), "hash")],
      ["writing the record", () => jest.spyOn(records(), "write")],
      ["noting the record", () => jest.spyOn(rows(), "setRecordWritten")],
      ["waking the job", () => jest.spyOn(test.app.get(QueueService), "add")],
    ])("when %s fails: it is a success", async (_step, spyOn) => {
      const spy = spyOn().mockImplementation(fail)

      const answer = await remove(signInAgain(alice))

      expect(spy).toHaveBeenCalled()
      expect(answer.status).toBe(200)
      expect(answer.body).toEqual({ apple: "withdrawn" })
      expect(await contentRows()).toEqual([0, 0, 0, 0])
    })

    it.each([
      ["was applied", 0],
      ["was not applied", 1],
    ])(
      "when the commit fails, whether it %s or not",
      async (_result, accountsLeft) => {
        const close = rows().close.bind(rows())
        jest.spyOn(rows(), "close").mockImplementation(async (...args) => {
          if (accountsLeft === 0) await close(...args)
          return fail()
        })

        const answer = await remove()

        expect(answer.status).toBe(500)
        expect(answer.body).not.toHaveProperty("code")
        expect(await test.accounts()).toHaveLength(accountsLeft)
        // The page asks again, and learns what happened.
        jest.restoreAllMocks()
        const again = await remove()
        expect(again.body).toEqual(
          accountsLeft === 0
            ? expect.objectContaining({ code: "ACCOUNT_DELETED" })
            : { apple: "skipped" },
        )
      },
    )

    const records = () => test.app.get(DeletionRecords)
    const rows = () => test.app.get(AccountDeletionRepository)
  })

  it.each(["storage", "login"] as const)(
    "erases the content at once without the %s, and finishes by itself",
    async (part) => {
      outside.down.add(part)

      expect((await remove()).status).toBe(200)
      expect(await contentRows()).toEqual([0, 0, 0, 0])
      await expect(finishAll()).rejects.toThrow("not finished")
      const [closed] = await test.closed()
      // The step that works did not wait for the other one.
      expect(closed.recordWrittenAt === null).toBe(part === "storage")
      expect(closed.loginErasedAt === null).toBe(part === "login")
      expect(await pendingAge(addDays(closed.closedAt, 1))).toBe(86_400)

      outside.down.clear()
      await finishAll()

      expect(outside.records.size).toBe(1)
      expect(outside.logins.size).toBe(0)
      expect(await pendingAge(addDays(closed.closedAt, 1))).toBe(0)
      // Nothing is done twice.
      outside.requests.length = 0
      await finishAll()
      expect(outside.requests).toEqual([])
    },
  )

  it("does not take the error page of a proxy for an erased login", async () => {
    await remove()
    const real = globalThis.fetch
    jest
      .spyOn(globalThis, "fetch")
      .mockImplementation((url, init) =>
        init?.method === "DELETE"
          ? Promise.resolve(new Response("Not Found", { status: 404 }))
          : real(url, init),
      )

    await expect(finishAll()).rejects.toThrow("answered 404")
    expect(await test.closed()).toMatchObject([{ loginErasedAt: null }])
  })

  it("finishes the others when one deletion fails, and stops after ten", async () => {
    const students = Array.from({ length: 12 }, () => outside.addLogin().id)
    await test.db.query(
      `INSERT INTO "closed_account" ("id", "issuer", "subject", "closedAt", "recordWrittenAt")
       SELECT uuid_generate_v4(), $1, subject, now() - interval '1 hour', now()
       FROM unnest($2::text[]) AS subject`,
      [test.issuer, students],
    )
    let failures = 1
    outside.onLoginRequest = () =>
      failures-- > 0 ? Promise.reject(new Error("cut")) : Promise.resolve()
    await expect(finishAll()).rejects.toThrow()
    expect(outside.logins.size).toBe(2)

    await test.db.query(`UPDATE "closed_account" SET "loginErasedAt" = NULL`)
    failures = Infinity
    outside.requests.length = 0
    await expect(finishAll()).rejects.toThrow()
    expect(
      outside.requests.filter((request) => request.startsWith("DELETE")),
    ).toHaveLength(10)
  })

  it("deletes once when two requests come together", async () => {
    const answers = await Promise.all([remove(), remove()])

    const statuses = answers.map(({ status }) => status).sort()
    expect(statuses).toEqual([200, 410])
    expect(answers.find(({ status }) => status === 410)?.body.code).toBe(
      "ACCOUNT_DELETED",
    )
    expect(await test.closed()).toHaveLength(1)
    expect(await contentRows()).toEqual([0, 0, 0, 0])
  })

  it("waits for a start of the same person, then deletes", async () => {
    const runner = test.db.createQueryRunner()
    await runner.startTransaction()
    await lockLogin(runner.manager, { issuer: test.issuer, subject: alice })
    let isDone = false
    const deletion = remove().then((answer) => {
      isDone = true
      return answer
    })
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(isDone).toBe(false)

    await runner.commitTransaction()
    await runner.release()
    expect((await deletion).status).toBe(200)
  })

  it("lets nobody start again while the login is still there", async () => {
    outside.down.add("login")
    await remove()
    await finishAll().catch(() => undefined)

    const again = await start()
    expect(again.status).toBe(410)
    expect(again.body.code).toBe("ACCOUNT_DELETED")
    expect((await remove()).body.code).toBe("ACCOUNT_DELETED")
    const state = await test.send("get", "/v1/account", alice)
    expect(state.body).toMatchObject({ status: "closed", account: null })
  })

  it("lets the same person start again with the new login", async () => {
    await remove()
    await finishAll()
    // The older token still works for 5 minutes, and starts nothing.
    expect((await start()).status).toBe(410)

    alice = outside.addLogin().id
    const again = await start()

    expect(again.status).toBe(200)
    expect(again.body.account.id).not.toBe(account)
    await finishAll()
    expect(await contentRows()).toEqual([1, 0, 0, 0])
    expect(outside.logins.has(alice)).toBe(true)
  })

  describe("what stays", () => {
    const age = (closedAt: Date, loginErasedAt: Date | null) =>
      test.db.query(
        `UPDATE "closed_account" SET "closedAt" = $1, "loginErasedAt" = $2`,
        [closedAt, loginErasedAt],
      )

    it("names nobody a day after the login was erased", async () => {
      const now = new Date()
      await remove()
      await finishAll()
      await age(subDays(now, 3), subHours(now, 23))
      await finishAll(now)
      expect(await test.closed()).toMatchObject([{ subject: alice }])

      await finishAll(addDays(now, 1))

      expect(await test.closed()).toMatchObject([
        { id: account, issuer: null, subject: null },
      ])
      expect(await test.tablesWith(alice)).toEqual([])
      expect(await test.tablesWith(account)).toEqual(["closed_account"])
    })

    it("still names the person while the login is there", async () => {
      outside.down.add("login")
      await remove()
      await finishAll(addDays(new Date(), 500)).catch(() => undefined)

      expect(await test.closed()).toMatchObject([{ subject: alice }])
    })

    it("goes after 400 days", async () => {
      const now = new Date()
      await remove()
      await finishAll()
      await age(subDays(now, 399), subDays(now, 399))
      await finishAll(now)
      expect(await test.closed()).toHaveLength(1)

      await finishAll(addDays(now, 1))

      expect(await test.closed()).toEqual([])
    })
  })

  it("gives support one call that finishes a deletion", async () => {
    const service = test.app.get(AccountDeletionService)
    outside.down.add("login").add("storage")
    expect(
      await service.deleteNow({
        id: account,
        issuer: test.issuer,
        subject: alice,
      }),
    ).toBe(true)
    expect(await service.finish(account)).toEqual({
      recordWritten: false,
      loginErased: false,
    })

    outside.down.clear()
    const done = { recordWritten: true, loginErased: true }
    expect(await service.finish(account)).toEqual(done)
    expect(await service.finish(account)).toEqual(done)
    expect(await service.finish(alice)).toBeNull()
  })

  it("publishes the age only when it could read it", async () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockReturnValue()
    const service = test.app.get(ClosedAccountsService)
    const observe = jest.fn()
    await service["observe"]({ observe })
    expect(observe).toHaveBeenCalledWith(0)

    jest.spyOn(service, "getPendingAge").mockRejectedValue(new Error(alice))
    await service["observe"]({ observe })
    expect(observe).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(warn.mock.calls)).not.toContain(alice)
  })
})

describe("deleting an account when nothing is configured", () => {
  const test = new DeletionApp()

  beforeAll(() =>
    test.start({
      loginAdmin: null,
      apple: null,
      records: null,
      mail: null,
      hasDeletionJob: false,
    }),
  )
  afterAll(() => test.stop())

  it("erases the content, and shows that the rest waits", async () => {
    const account = await test.addAccount("alice")
    const answer = await test.send("delete", "/v1/account", "alice", {
      account,
      appleConfirmation: test.sign("alice", "second"),
    })

    expect(answer.status).toBe(200)
    expect(answer.body).toEqual({ apple: "failed" })
    expect(await test.tablesWith("alice")).toEqual(["closed_account"])
    expect(test.queued).toEqual([])
    await test.app.get(AccountDeletionService).finishAll()
    const [closed] = await test.closed()
    expect(closed).toMatchObject({ recordWrittenAt: null, loginErasedAt: null })
    expect(
      await test.app
        .get(ClosedAccountsService)
        .getPendingAge(addDays(closed.closedAt, 2)),
    ).toBe(172_800)
    expect(test.outside.requests).toEqual([])
  })
})
