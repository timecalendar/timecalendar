import { addDays, subDays, subMonths } from "date-fns"
import { UnusedAccountsService } from "modules/account/deletion/services/unused-accounts.service"
import type { Account } from "modules/account/models/account.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { startNewEpochs } from "modules/support/new-epoch"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { eventChange } from "test-utils/sync/sync-state"
import { createRealDevice, SupportApp } from "test-utils/support/support-app"

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/

describe("a new epoch for every account", () => {
  const test = new SupportApp()

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(() => test.reset())

  const accounts = async (): Promise<Account[]> =>
    test.db.query(`SELECT * FROM "account" ORDER BY "id"`)
  /** What the command asks to type back. */
  const announce = async () => {
    const { output } = await test.run(["new-epoch"])
    return /--confirm "(.*)"/.exec(output)![1]
  }

  it("keeps the former epoch and the counter, once in a run", async () => {
    const student = await test.addStudent()
    await test.addStudent()
    await test.sync(student, [eventChange("1", "e1"), eventChange("2", "e2")])
    const before = await accounts()

    const sentence = await announce()
    expect(await accounts()).toEqual(before)

    const first = await test.run(["new-epoch", "--confirm", sentence])
    expect(first).toMatchObject({ code: 0 })
    expect(first.output).toContain("Accounts with a new epoch: 2")
    const after = await accounts()
    after.forEach((account, index) => {
      const { epoch, version } = before[index]
      expect(account).toEqual(
        Object.assign({}, before[index], {
          epoch: expect.stringMatching(UUID_V4),
          restores: [{ epoch, position: Number(version) }],
        }),
      )
      expect(account.epoch).not.toBe(epoch)
    })
    expect(after[0].epoch).not.toBe(after[1].epoch)

    const again = await test.run(["new-epoch", "--confirm", sentence])
    expect(again.output).toContain("Accounts with a new epoch: 0")
    expect(again.output).toContain("already done in this run: 2")
    expect(await accounts()).toEqual(after)

    // The next restore has a run of its own, and adds a second line.
    await test.run(["new-epoch", "--confirm", await announce()])
    expect((await accounts())[0].restores).toHaveLength(2)
  })

  it("never goes back to the epoch of an earlier run", async () => {
    await test.addStudent()
    const [first, second] = [await announce(), await announce()]
    await test.run(["new-epoch", "--confirm", first])
    await test.run(["new-epoch", "--confirm", second])
    const after = await accounts()

    const again = await test.run(["new-epoch", "--confirm", first])
    expect(again.output).toContain("Accounts with a new epoch: 0")
    expect(await accounts()).toEqual(after)
  })

  it("says first which database this is, and how recent", async () => {
    const student = await test.addStudent()
    const [{ name }] = await test.db.query(
      `SELECT current_database() AS "name"`,
    )
    await test.db.query(`DELETE FROM "calendar"`)
    await test.db.query(`DELETE FROM "sync_accepted"`)
    const { output: empty } = await test.run(["new-epoch"])
    expect(empty).toContain(
      `Database: ${name}\nLast refresh of a calendar in it: none\nLast sync change accepted in it: none`,
    )

    const refreshed = new Date("2026-10-06T00:59:00.000Z")
    await calendarFactory().create({ lastUpdatedAt: subDays(refreshed, 1) })
    await calendarFactory().create({ lastUpdatedAt: refreshed })
    const now = subDays(new Date(), 1)
    await test.sync(student, [eventChange("1", "e1")], { now })
    const { output } = await test.run(["new-epoch"])
    expect(output).toContain(
      `Last refresh of a calendar in it: ${refreshed.toISOString()}`,
    )
    expect(output).toMatch(/Last sync change accepted in it: 20\d\d-/)
  })

  it("does the accounts that a run left, and not the others", async () => {
    await test.addStudent()
    const sentence = await announce()
    await test.run(["new-epoch", "--confirm", sentence])
    const [done] = await accounts()
    await test.addStudent()
    const { output } = await test.run(["new-epoch", "--confirm", sentence])
    expect(output).toContain("Accounts with a new epoch: 1")
    expect(await accounts()).toContainEqual(done)
  })

  it("refuses another sentence, or one older than a day", async () => {
    await test.addStudent()
    const before = await accounts()
    const sentence = await announce()
    for (const typed of [
      "yes",
      "",
      sentence.slice(0, -1),
      sentence.replace(/\d{4}-\d\d-\d\d/, "2020-01-01"),
      sentence.replace(
        /\d{4}-\d\d-\d\d/,
        addDays(new Date(), 2).toISOString().slice(0, 10),
      ),
      sentence.replace(
        /\d{4}-\d\d-\d\d/,
        subDays(new Date(), 2).toISOString().slice(0, 10),
      ),
    ])
      expect(await test.run(["new-epoch", "--confirm", typed])).toMatchObject({
        code: 1,
      })
    expect(await accounts()).toEqual(before)
  })

  it("makes a device of before the restore start again and repair the account", async () => {
    const student = await test.addStudent()
    const device = await createRealDevice(test, student)
    const add = (record: string) =>
      device.save([
        {
          do: "create",
          kind: "personalEvent",
          record,
          fields: eventChange("", record, { title: record }).set,
        },
      ])
    await add("saved")
    await device.sync()
    // The copy of the database was made here.
    const copy = await test.db.query(`SELECT * FROM "account"`)
    await add("lost")
    await device.sync()
    await test.db.query(`DELETE FROM "sync_record" WHERE "recordId" = 'lost'`)
    await test.db.query(`DELETE FROM "sync_accepted"`)
    await test.db.query(
      `UPDATE "account" SET "version" = $1, "liveRecords" = 1, "totalRecords" = 1, "storedBytes" = $2`,
      [copy[0].version, copy[0].storedBytes],
    )

    const sentence = await announce()
    await test.run(["new-epoch", "--confirm", sentence])
    await test.run(["new-epoch", "--confirm", sentence])
    device.answers.length = 0
    expect(await device.sync()).toBe("upToDate")

    const [{ epoch }] = await accounts()
    expect(device.answers[0]).toMatchObject({
      restart: true,
      epoch,
      restores: [{ epoch: copy[0].epoch, position: 1 }],
    })
    const items = await test.db.query(
      `SELECT "recordId" FROM "sync_record" WHERE "deletedAt" IS NULL ORDER BY 1`,
    )
    expect(items).toEqual([{ recordId: "lost" }, { recordId: "saved" }])
    const { records, memory } = await device.read()
    expect(records).toHaveLength(2)
    expect(memory?.epoch).toBe(epoch)
  })

  it("forgets the warnings of the copy, so that no active account is deleted", async () => {
    await setAccountSwitches()
    const now = new Date()
    const login = test.outside.addLogin()
    // The student opened the app after this email, and the copy is older.
    await test.addAccount(login.id, {
      lastUsedAt: subMonths(now, 25),
      unusedWarningSentAt: subDays(now, 29),
    })
    await test.run(["new-epoch", "--confirm", await announce()])
    const job = test.app.get(UnusedAccountsService)
    await job.run(() => addDays(now, 2))
    expect(await accounts()).toHaveLength(1)
    // The 30 days start again, with another email.
    expect(test.outside.mails).toHaveLength(1)
    await job.run(() => addDays(now, 33))
    expect(await accounts()).toEqual([])
  })

  it("gives 100 000 accounts a new epoch in one statement", async () => {
    await test.db.query(
      `INSERT INTO "account" ("issuer", "subject", "version")
       SELECT 'login', n::text, n FROM generate_series(1, 100000) n`,
    )
    const startedAt = performance.now()
    expect(await startNewEpochs(test.db, "run")).toBe(100_000)
    const seconds = (performance.now() - startedAt) / 1000
    process.stdout.write(`100 000 accounts: ${seconds.toFixed(1)} s\n`)
    const [{ count }] = await test.db.query(
      `SELECT count(DISTINCT "epoch")::int AS "count" FROM "account"`,
    )
    expect(count).toBe(100_000)
  })
})
