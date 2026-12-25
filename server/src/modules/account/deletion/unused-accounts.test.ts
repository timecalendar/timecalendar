import { Logger } from "@nestjs/common"
import { addDays, addMonths, subDays, subMonths } from "date-fns"
import {
  MAX_FAILURES_IN_A_ROW,
  MAX_UNREACHABLE,
} from "modules/account/deletion/deletion.constants"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import {
  UNUSED_ACCOUNTS_LIMIT,
  UnusedAccountsService,
} from "modules/account/deletion/services/unused-accounts.service"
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

  describe("when nobody can be written to", () => {
    type Unused = Awaited<ReturnType<typeof addUnused>>
    const isGone = ({ id }: Unused) => void outside.logins.delete(id)
    const hasNoAddress = ({ id }: Unused) =>
      void (outside.logins.get(id)!.email = undefined)
    const hasNullAddress = ({ id }: Unused) =>
      void (outside.logins.get(id)!.email = null)
    const isRefused = ({ email }: Unused) =>
      void outside.refusedAddresses.add(email!)
    /** Set before a reply to every "RCPT TO", which would come first. */
    const isFull = ({ email }: Unused) =>
      void outside.mailReplies.set(
        `RCPT TO:<${email}>`,
        "552 5.2.2 the mailbox is full",
      )
    /** The logins that were read, in order. */
    const reads = () =>
      outside.requests.flatMap(
        (line) => /^GET .*\/users\/([^/]+)$/.exec(line)?.[1] ?? [],
      )
    const warnings = () =>
      jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)

    const addGone = async (months = 30) => {
      const login = await addUnused(months)
      isGone(login)
      return login
    }
    /** When the 30 days of this account started. */
    const startOf = async ({ id }: Unused) =>
      (await test.accounts()).find(({ subject }) => subject === id)!
        .unusedWarningSentAt
    const failure = (now = NOW) =>
      run(now).then(
        () => null,
        (error: Error) => error.message,
      )

    it.each([
      ["the login is gone", isGone],
      ["the login has no address", hasNoAddress],
      ["the address of the login is null", hasNullAddress],
      ["the address is refused for good", isRefused],
    ])("deletes 30 days later, not before: %s", async (_, breakIt) => {
      const used = await addUnused(0)
      const unused = await addUnused(30)
      breakIt(unused)

      await run()
      expect(await startOf(unused)).toEqual(NOW)
      expect(await startOf(used)).toBeNull()
      expect(outside.mails).toEqual([])

      await run(addDays(NOW, 29))
      expect(await subjects()).toHaveLength(2)
      expect(await startOf(unused)).toEqual(NOW)

      await run(addDays(NOW, 30))
      expect(await subjects()).toEqual([used.id])

      // Its end is the one of every deletion, also without a login to erase.
      await test.app.get(AccountDeletionService).finishAll()
      expect(await test.closed()).toMatchObject([
        {
          subject: unused.id,
          recordWrittenAt: expect.any(Date),
          loginErasedAt: expect.any(Date),
        },
      ])
      expect([...outside.logins.keys()]).toEqual([used.id])
      expect(outside.records.size).toBe(1)
    })

    it("starts after 23 months and deletes after 24, like the others", async () => {
      await addUnused(0)
      const gone = await addGone(22)
      await run()
      expect(await startOf(gone)).toBeNull()

      const after23 = addMonths(NOW, 1)
      await run(after23)
      expect(await startOf(gone)).toEqual(after23)

      await run(addDays(after23, 30))
      expect(await subjects()).toHaveLength(2)
      await run(addMonths(NOW, 2))
      expect(await subjects()).toHaveLength(1)
    })

    it("writes to the others", async () => {
      const refused = await addUnused(24)
      const gone = await addGone(24)
      const other = await addUnused(23)
      isRefused(refused)

      await run()

      expect(outside.mails.map(({ to }) => to)).toEqual([other.email])
      for (const login of [refused, gone, other])
        expect(await startOf(login)).toEqual(NOW)
    })

    it(`starts nothing for more than ${MAX_UNREACHABLE}, stops there and fails`, async () => {
      const other = await addUnused(23)
      const gone: Unused[] = []
      for (let n = 0; n < MAX_UNREACHABLE + 5; n++) gone.push(await addGone())

      const message = await failure()

      expect(message).toContain(
        "the 30 days of 11 accounts that nobody can be written to did not start: more than 10 in one run",
      )
      // The answer is known: it asks about nobody else, and writes to nobody.
      expect(reads()).toHaveLength(MAX_UNREACHABLE + 1)
      expect(outside.mails).toEqual([])
      for (const { unusedWarningSentAt } of await test.accounts())
        expect(unusedWarningSentAt).toBeNull()

      // Exactly the limit is accepted.
      await test.db.query(`DELETE FROM "account" WHERE "subject" = ANY($1)`, [
        gone.slice(MAX_UNREACHABLE).map(({ id }) => id),
      ])
      expect(await failure()).toBeNull()
      expect(outside.mails.map(({ to }) => to)).toEqual([other.email])
      for (const { unusedWarningSentAt } of await test.accounts())
        expect(unusedWarningSentAt).toEqual(NOW)
    })

    it(`judges at most ${UNUSED_ACCOUNTS_LIMIT} accounts in one run, whatever the answers`, async () => {
      for (let n = 0; n < 3; n++) await addGone(30)
      const early = [await addUnused(23), await addUnused(23)]
      for (const login of early) isFull(login)
      for (let n = 0; n < 4; n++) {
        const failing = await addUnused(23)
        early.push(failing)
        outside.mailReplies.set(
          `RCPT TO:<${failing.email}>`,
          "451 4.7.1 try again later",
        )
      }
      // Before the others: the ones unused for longest come first.
      await test.db.query(
        `UPDATE "account" SET "lastUsedAt" = $2 WHERE "subject" = ANY($1)`,
        [early.map(({ id }) => id), subDays(subMonths(NOW, 23), 5)],
      )
      for (let n = 0; n < UNUSED_ACCOUNTS_LIMIT; n++) await addUnused(23)
      await addUnused(0)

      expect(await failure()).toMatch(
        /^4 emails were not sent: .*\. Also, 2 mailboxes are full or disabled/,
      )

      expect(outside.mails).toHaveLength(UNUSED_ACCOUNTS_LIMIT - 9)
      // And the login of the account used last.
      expect(reads()).toHaveLength(UNUSED_ACCOUNTS_LIMIT + 1)
    })

    it("says in the log how many started, when some did", async () => {
      const warn = warnings()
      await addUnused(0)
      await addUnused(23)
      await run()
      expect(warn).not.toHaveBeenCalled()

      isRefused(await addUnused(30))
      await addGone()
      await run()
      expect(warn.mock.calls).toEqual([
        [
          "The last 30 days of 2 accounts started without an email: nobody can be written to",
        ],
      ])
    })

    describe("when a mailbox is full", () => {
      it("tries again at each run, and starts nothing before 24 months", async () => {
        await addUnused(0)
        const full = await addUnused(23)
        isFull(full)
        const other = await addUnused(23)

        for (const days of [0, 1, 29]) {
          expect(await failure(addDays(NOW, days))).toBe(
            "1 mailboxes are full or disabled, and get another try at the next run",
          )
          expect(await startOf(full)).toBeNull()
        }
        expect(outside.mails.map(({ to }) => to)).toEqual([other.email])

        // They made room: the email leaves, and the 30 days start with it.
        outside.mailReplies.clear()
        const later = addDays(NOW, 30)
        await run(later)
        expect(outside.mails.map(({ to }) => to)).toEqual([
          other.email,
          full.email,
        ])
        expect(await startOf(full)).toEqual(later)
      })

      it("counts it as closed after 24 months, and deletes 30 days later", async () => {
        const used = await addUnused(0)
        const full = await addUnused(23)
        isFull(full)
        const after24 = addMonths(NOW, 1)

        expect(await failure(subDays(after24, 1))).toContain(
          "are full or disabled",
        )
        expect(await startOf(full)).toBeNull()
        await run(after24)
        expect(await startOf(full)).toEqual(after24)

        await run(addDays(after24, 29))
        expect(await subjects()).toHaveLength(2)
        await run(addDays(after24, 30))
        expect(await subjects()).toEqual([used.id])
        expect(outside.mails).toEqual([])
      })

      it("says nothing about the mail server: it neither adds to a row of failures nor ends it", async () => {
        for (let n = 0; n <= MAX_FAILURES_IN_A_ROW; n++)
          isFull(await addUnused(23))
        await addUnused(23)
        expect(await failure()).toMatch(/^11 mailboxes are full or disabled/)
        expect(outside.mails).toHaveLength(1)

        outside.mailReplies.clear()
        outside.requests.length = 0
        await test.db.query(`DELETE FROM "account"`)
        for (let n = 0; n < 5; n++) await addUnused(24)
        isFull(await addUnused(23))
        for (let n = 0; n < 7; n++) await addUnused(23)
        outside.mailReplies.set("RCPT TO", "451 4.7.1 try again later")
        expect(await failure()).toMatch(
          /^10 emails were not sent: .*\. Also, 1 mailboxes are full or disabled/,
        )
        expect(reads()).toHaveLength(MAX_FAILURES_IN_A_ROW + 1)
      })
    })

    describe("asks for two logins that must be there", () => {
      /** The dates of creation are not the order of these calls. */
      const createdOn = ({ id }: Unused, createdAt: Date) =>
        test.db.query(
          `UPDATE "account" SET "createdAt" = $2 WHERE "subject" = $1`,
          [id, createdAt],
        )

      it("finds an old copy of the login server, which misses the newest accounts", async () => {
        const old = await addUnused(0)
        await createdOn(old, subMonths(NOW, 40))
        // The copy was made before these, and one of them is due.
        const newest = await addGone(2)
        const due = [await addGone(24), await addGone(25)]
        for (const login of due) await createdOn(login, subMonths(NOW, 26))

        for (const days of [0, 30, 60])
          expect(await failure(addDays(NOW, days))).toContain(
            "the login of the account created last cannot be read: The login server does not know this login",
          )
        for (const login of due) expect(await startOf(login)).toBeNull()
        expect(await subjects()).toHaveLength(4)
        expect(await startOf(newest)).toBeNull()
      })

      it.each([
        ["leaves it out", hasNoAddress],
        ["says null", hasNullAddress],
      ])(
        "finds a login server that gives no address any more: it %s",
        async (_, breakIt) => {
          const logins = [await addUnused(1), await addUnused(0)]
          for (let n = 0; n < 5; n++) logins.push(await addUnused(24))
          for (const login of logins) breakIt(login)

          for (const days of [0, 30, 60])
            expect(await failure(addDays(NOW, days))).toContain(
              "the login server gives no address for the accounts used and created last either",
            )
          expect(await subjects()).toHaveLength(7)
          for (const login of logins) expect(await startOf(login)).toBeNull()
        },
      )

      it("is content with the address of one of the two", async () => {
        const created = await addUnused(1)
        const used = await addUnused(0)
        await createdOn(used, subMonths(NOW, 40))
        hasNoAddress(used)
        const unused = await addUnused(30)
        hasNoAddress(unused)
        await run()
        expect(await startOf(unused)).toEqual(NOW)
        expect(reads()).toEqual([unused.id, used.id, created.id])
      })

      it("asks once when both are the same account", async () => {
        const used = await addUnused(0)
        const gone = await addGone()
        await run()
        expect(reads()).toEqual([gone.id, used.id])
      })

      it("asks about the same account each time when several have the same date", async () => {
        const gone = await addGone()
        // The highest id is neither the first nor the last one in the table.
        const logins: string[] = []
        for (const digit of [1, 3, 9, 2, 5]) {
          const login = outside.addLogin()
          logins.push(login.id)
          await test.addAccount(login.id, {
            id: `${digit}0000000-0000-4000-8000-000000000000`,
            createdAt: NOW,
            lastUsedAt: NOW,
          })
        }
        await run()
        expect(reads()).toEqual([gone.id, logins[2]])
      })

      it("leaves out the logins of the kept list", async () => {
        const kept = await addUnused(0)
        const gone = await addGone()
        settingsOf(test).keptLogins = [kept.id]
        const message = await failure().finally(
          () => (settingsOf(test).keptLogins = []),
        )
        expect(message).toContain("no other account can show")
        expect(await startOf(gone)).toBeNull()
      })

      it.each([
        ["has no address", hasNoAddress],
        ["has a refused address", isRefused],
      ])("never takes the account itself, when it %s", async (_, breakIt) => {
        const unused = await addUnused(30)
        breakIt(unused)
        expect(await failure()).toContain("no other account can show")
        expect(await startOf(unused)).toBeNull()
      })
    })

    it("starts nothing when sync is paused during the run", async () => {
      await addUnused(0)
      const gone = [await addGone(), await addGone()]
      const service = test.app.get(UnusedAccountsService)
      let isFirst = true
      outside.onLoginRequest = async () => {
        if (!isFirst) return
        isFirst = false
        await test.db.query(`UPDATE "feature_flag" SET "enabled" = false`)
        // Another run, which finds the pause and forgets every date.
        await service.run(() => NOW)
      }

      expect(await failure()).toBeNull()

      expect(isFirst).toBe(false)
      for (const login of gone) expect(await startOf(login)).toBeNull()

      await test.db.query(`UPDATE "feature_flag" SET "enabled" = true`)
      const later = addDays(NOW, 3)
      await run(later)
      for (const login of gone) expect(await startOf(login)).toEqual(later)
    })

    it("writes all the dates or none", async () => {
      await addUnused(0)
      const gone = [await addGone(31), await addGone(30), await addGone(29)]
      await test.db.query(
        `ALTER TABLE "account" ADD CONSTRAINT "breaks"
         CHECK ("subject" <> '${gone[1].id}' OR "unusedWarningSentAt" IS NULL)`,
      )
      const message = await failure()
      await test.db.query(`ALTER TABLE "account" DROP CONSTRAINT "breaks"`)
      expect(message).toContain("breaks")
      for (const login of gone) expect(await startOf(login)).toBeNull()

      await run()
      for (const login of gone) expect(await startOf(login)).toEqual(NOW)
    })

    it("starts nothing when the login of the account used last is gone too", async () => {
      await addUnused(3)
      isGone(await addUnused(1))
      await addUnused(2)
      const gone = await addGone()

      expect(await failure()).toContain(
        "the login of the account used last cannot be read: The login server does not know this login",
      )
      expect(await startOf(gone)).toBeNull()
      // Never deleted while it lasts.
      expect(await failure(addDays(NOW, 400))).not.toBeNull()
      expect(await subjects()).toHaveLength(4)
    })

    it("starts nothing when the login of the account used last cannot be asked", async () => {
      await addUnused(0)
      const gone = await addGone()
      // After the answer about the first login.
      outside.onLoginRequest = async () => void outside.down.add("login")

      expect(await failure()).toContain("cannot be read: The login server")
      expect(await startOf(gone)).toBeNull()
    })

    it("is content when the login of the account used last has no address", async () => {
      hasNoAddress(await addUnused(0))
      const gone = await addGone()
      await run()
      expect(await startOf(gone)).toEqual(NOW)
    })

    it("starts nothing when there is no other account of this login server", async () => {
      const elsewhere = await addUnused(0)
      await test.db.query(
        `UPDATE "account" SET "issuer" = 'https://elsewhere.test' WHERE "subject" = $1`,
        [elsewhere.id],
      )
      const gone = [await addGone(), await addGone()]

      expect(await failure()).toContain("no other account can show")
      for (const login of gone) expect(await startOf(login)).toBeNull()
    })

    it("starts nothing when the run stops after 10 failures in a row", async () => {
      await addUnused(0)
      const gone = [await addGone(40)]
      for (let n = 0; n < MAX_FAILURES_IN_A_ROW; n++) {
        await addUnused(39 - n)
        // An account like these says nothing about the mail server.
        if (n === 4) gone.push(await addGone(35))
      }
      outside.mailReplies.set("RCPT TO", "451 4.7.1 try again later")

      const message = await failure()

      expect(message).toContain("10 emails were not sent")
      expect(message).toContain("did not start: the run stopped early")
      for (const login of gone) expect(await startOf(login)).toBeNull()
    })

    it("starts when a few emails failed, and the run still fails", async () => {
      const failed = await addUnused(30)
      const gone = await addGone()
      await addUnused(0)
      outside.mailReplies.set("DATA", "554 5.7.1 not today")

      expect(await failure()).toBe(
        "1 emails were not sent: The mail server failed: EENVELOPE, DATA, 554 5.7.1",
      )
      expect(await startOf(failed)).toBeNull()
      expect(await startOf(gone)).toEqual(NOW)
    })

    it.each([
      ["a missing realm", { error: "Realm not found." }],
      ["a wrong path", { error: "HTTP 404 Not Found" }],
      [
        "a wrong address",
        { error: "Unable to find matching target resource method" },
      ],
      ["a proxy", "<html><h1>404</h1>User not found</html>"],
      ["a proxy, in JSON", { message: "User not found" }],
      ["a server without a body", ""],
    ])("takes the 404 of %s as a failure", async (_, content) => {
      await addUnused(0)
      const gone = await addGone()
      outside.loginNotFound = content

      expect(await failure()).toBe(
        "1 emails were not sent: The login server answered 404",
      )
      expect(await startOf(gone)).toBeNull()
    })

    it("starts nothing for an account that is used before the end of the run", async () => {
      const used = await addUnused(0)
      const back = await addGone()
      const gone = await addGone()
      let requests = 0
      outside.onLoginRequest = async () => {
        // The third one is about the account used last.
        if (++requests === 3) await openApp(back.id)
      }

      await run()

      expect(requests).toBe(3)
      expect(await startOf(gone)).toEqual(NOW)
      expect(await startOf(back)).toBeNull()
      expect(await startOf(used)).toBeNull()
    })

    it("starts the 30 days again after a pause", async () => {
      await addUnused(0)
      const gone = await addGone()
      await run()
      await test.db.query(`UPDATE "feature_flag" SET "enabled" = false`)
      await run(addDays(NOW, 29))
      expect(await startOf(gone)).toBeNull()
      await test.db.query(`UPDATE "feature_flag" SET "enabled" = true`)

      const again = addDays(NOW, 31)
      await run(again)
      expect(await startOf(gone)).toEqual(again)
      await run(addDays(again, 29))
      expect(await subjects()).toHaveLength(2)
      await run(addDays(again, 30))
      expect(await subjects()).toHaveLength(1)
    })
  })

  it("leaves out the logins of the kept list", async () => {
    const warned = await addUnused(30, subDays(NOW, 60))
    const unwarned = await addUnused(30)
    const gone = await addUnused(30)
    outside.logins.delete(gone.id)
    settingsOf(test).keptLogins = [warned.id, unwarned.id, gone.id]
    await run().finally(() => (settingsOf(test).keptLogins = []))

    expect(await subjects()).toHaveLength(3)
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
      await addUnused(23),
      await addUnused(0),
      await addUnused(23),
      await addUnused(23),
    ]
    // The replies of real mail servers repeat the address.
    for (const [index, reply] of [
      [5, "553 <…> address unknown"],
      [6, "452 4.2.2 <…> is full"],
    ] as const) {
      const email = people[index].email!
      outside.mailReplies.set(`RCPT TO:<${email}>`, reply.replace("…", email))
    }
    outside.refusedAddresses.add(people[1].email!)
    outside.logins.delete(people[2].id)
    outside.logins.delete(people[4].id)
    await run().catch((error: Error) => lines.push(error.message))

    expect(lines.length).toBeGreaterThan(3)
    const told = JSON.stringify(lines)
    expect(told).toContain("The mail server failed: EENVELOPE, RCPT TO, 553.")
    expect(told).toContain("1 mailboxes are full or disabled")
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
