import { Logger } from "@nestjs/common"
import { addDays, addMonths, subDays, subMonths } from "date-fns"
import { MAX_FAILURES_IN_A_ROW } from "modules/account/deletion/deletion.constants"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { UnusedAccountsService } from "modules/account/deletion/services/unused-accounts.service"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionApp } from "test-utils/account/deletion-app"

const NOW = new Date("2028-06-15T08:00:00Z")

describe("the cleaning of unused accounts", () => {
  const test = new DeletionApp()
  const { outside } = test

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
  })
  afterEach(() => jest.restoreAllMocks())

  const run = (now = NOW) => test.app.get(UnusedAccountsService).run(() => now)
  /** An account last used that many months ago, and its login. */
  const addUnused = async (
    months: number,
    unusedWarningSentAt: Date | null = null,
  ) => {
    const login = outside.addLogin()
    await test.addAccount(login.id, {
      lastUsedAt: subMonths(NOW, months),
      unusedWarningSentAt,
    })
    return login
  }
  const subjects = async () =>
    (await test.accounts()).map(({ subject }) => subject)
  const openApp = (subject: string) => test.send("get", "/v1/account", subject)

  it("does nothing after 22 months, writes after 23, deletes after 24", async () => {
    const { id, email } = await addUnused(22)
    await run()
    expect(outside.mails).toEqual([])

    const after23 = addMonths(NOW, 1)
    await run(after23)
    await run(addDays(after23, 1))
    expect(outside.mails).toEqual([{ to: email, text: expect.any(String) }])
    expect(await test.accounts()).toMatchObject([
      { subject: id, unusedWarningSentAt: after23 },
    ])

    // 30 days after the email, but not yet 24 months.
    await run(addDays(after23, 30))
    expect(await subjects()).toEqual([id])

    await run(addMonths(NOW, 2))
    expect(await test.accounts()).toEqual([])
    expect(await test.closed()).toMatchObject([{ subject: id }])
    expect(test.queued).toHaveLength(1)
    expect(outside.mails).toHaveLength(1)

    await test.app.get(AccountDeletionService).finishAll()
    expect(outside.logins.size).toBe(0)
    expect(outside.records.size).toBe(1)
  })

  it("writes one email in French and in English, that names nobody", async () => {
    const { id, email } = await addUnused(23)
    await run()

    const text = outside.mails[0].text.split("\r\n\r\n").slice(1).join()
    expect(text).toContain("n’a pas été utilisé depuis 23 mois")
    expect(text).toContain("has not been used for 23 months")
    expect(text).toContain("within 30 days")
    expect(text).not.toContain(id)
    expect(text).not.toContain(email)
  })

  it("waits 30 days after the email, however old the account is", async () => {
    const { id } = await addUnused(40)
    await run()
    expect(outside.mails).toHaveLength(1)

    await run(addDays(NOW, 29))
    expect(await subjects()).toEqual([id])
    await run(addDays(NOW, 30))
    expect(await subjects()).toEqual([])
  })

  it("is enough to open the app after the email", async () => {
    const { id } = await addUnused(23)
    await run()

    expect((await openApp(id)).body.status).toBe("open")

    // The 24 months pass: the use is today, for the clock of the database.
    await run(addDays(NOW, 40))
    expect(await subjects()).toEqual([id])
    expect(await test.accounts()).toMatchObject([{ unusedWarningSentAt: null }])
  })

  it("does not count an email that is older than the last use", async () => {
    // Used by something that moves the date and leaves the warning.
    const { id } = await addUnused(25, subMonths(NOW, 26))
    await run()

    expect(await subjects()).toEqual([id])
    expect(outside.mails).toHaveLength(1)
  })

  it("keeps an account that is used between the count and the deletion", async () => {
    const { id } = await addUnused(25, subDays(NOW, 31))
    const repository = test.app.get(UnusedAccountsService)["repository"]
    const find = repository.findExpired.bind(repository)
    jest
      .spyOn(repository, "findExpired")
      .mockImplementation(async (...args) => {
        const expired = await find(...args)
        expect(expired).toHaveLength(1)
        await openApp(id)
        return expired
      })

    await run()

    expect(await subjects()).toEqual([id])
    expect(await test.closed()).toEqual([])
  })

  it("starts no delay when the account is used while the email leaves", async () => {
    const { id } = await addUnused(23)
    outside.onLoginRequest = async () => {
      await openApp(id)
    }
    await run()
    expect(await test.accounts()).toMatchObject([{ unusedWarningSentAt: null }])
  })

  it.each(["mail", "login"] as const)(
    "deletes nobody and starts no delay when the %s server fails",
    async (part) => {
      const { id } = await addUnused(30)
      outside.down.add(part)

      await expect(run()).rejects.toThrow("not sent")
      await expect(run(addDays(NOW, 60))).rejects.toThrow("not sent")
      expect(await test.accounts()).toMatchObject([
        { subject: id, unusedWarningSentAt: null },
      ])

      outside.down.clear()
      await run(addDays(NOW, 60))
      expect(outside.mails).toHaveLength(1)
      expect(await subjects()).toEqual([id])
    },
  )

  it.each([
    ["the sender", "MAIL FROM", "553 5.1.8 unknown sender"],
    // Many servers judge the sender only when they read the recipient.
    ["the sender, later", "RCPT TO", "553 5.7.1 sender address rejected"],
    ["every recipient for now", "RCPT TO", "451 4.7.1 try again later"],
    ["the message", "DATA", "554 5.7.1 not today"],
  ])(
    "stops after 10 failures in a row when the mail server refuses %s",
    async (_, command, reply) => {
      for (let n = 0; n < 12; n++) await addUnused(24)
      outside.mailReplies.set(command, reply)

      await expect(run()).rejects.toThrow("10 emails were not sent")

      const tries = outside.mailCommands.filter((line) =>
        line.startsWith("MAIL FROM"),
      )
      expect(tries).toHaveLength(MAX_FAILURES_IN_A_ROW)
      for (const { unusedWarningSentAt } of await test.accounts())
        expect(unusedWarningSentAt).toBeNull()
    },
  )

  it("writes to the others when one address is refused", async () => {
    const refused = await addUnused(24)
    const other = await addUnused(23)
    outside.refusedAddresses.add(refused.email!)

    const failure = await run().catch((error: Error) => error)

    expect(String(failure)).toContain("1 emails were not sent")
    expect(String(failure)).not.toContain(refused.email)
    expect(outside.mails.map(({ to }) => to)).toEqual([other.email])
  })

  it("never deletes an account whose login or address is missing", async () => {
    const gone = await addUnused(30)
    const silent = await addUnused(30)
    outside.logins.delete(gone.id)
    outside.logins.get(silent.id)!.email = undefined

    await run()
    await run(addDays(NOW, 400))

    expect(await subjects()).toHaveLength(2)
    expect(outside.mails).toEqual([])
  })

  it("leaves out the logins of the kept list", async () => {
    const warned = await addUnused(30, subDays(NOW, 60))
    const unwarned = await addUnused(30)
    settingsOf(test).keptLogins = [warned.id, unwarned.id]
    await run().finally(() => (settingsOf(test).keptLogins = []))

    expect(await subjects()).toHaveLength(2)
    expect(outside.mails).toEqual([])
  })

  it("touches nothing when the kept list is unreadable, or sync is paused", async () => {
    await addUnused(30, subDays(NOW, 60))
    await addUnused(30)
    settingsOf(test).keptLogins = null
    await expect(
      run().finally(() => (settingsOf(test).keptLogins = [])),
    ).rejects.toThrow("ACCOUNT_KEPT_LOGINS")
    await test.db.query(`UPDATE "feature_flag" SET "enabled" = false`)
    await run()

    expect(await subjects()).toHaveLength(2)
    expect(outside.mails).toEqual([])
  })

  it("starts the 30 days again after a pause, with a new email", async () => {
    const { id } = await addUnused(24, subDays(NOW, 29))
    await test.db.query(`UPDATE "feature_flag" SET "enabled" = false`)
    await run()
    await test.db.query(`UPDATE "feature_flag" SET "enabled" = true`)

    // The student could not show that they came back.
    await run(addDays(NOW, 2))
    expect(await subjects()).toEqual([id])
    expect(outside.mails).toHaveLength(1)

    await run(addDays(NOW, 32))
    expect(await subjects()).toEqual([])
  })

  it("logs no address and no id", async () => {
    const lines: unknown[] = []
    for (const level of ["log", "warn", "error"] as const)
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...line) => void lines.push(line))
    const people = [
      await addUnused(30, subDays(NOW, 60)),
      await addUnused(23),
      await addUnused(23),
    ]
    outside.refusedAddresses.add(people[1].email!)
    await run().catch((error: Error) => lines.push(error.message))

    expect(lines.length).toBeGreaterThan(3)
    for (const { id, email } of people) {
      expect(JSON.stringify(lines)).not.toContain(id)
      expect(JSON.stringify(lines)).not.toContain(email)
    }
    for (const { email } of people)
      expect(await test.tablesWith(email!)).toEqual([])
  })
})

/** The settings the application holds, to change one during a test. */
const settingsOf = (test: DeletionApp) => test.outside.settings
