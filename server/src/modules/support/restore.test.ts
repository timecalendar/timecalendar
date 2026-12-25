import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { getPerson } from "modules/account/person"
import { replayDeletions } from "scripts/replay-deletions"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { SupportApp } from "test-utils/support/support-app"

describe("the commands of support around a restore", () => {
  const test = new SupportApp()
  const { outside } = test

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
  })

  const counts = (records: number, logins: number) =>
    `Deletions without their record: ${records}\nDeletions whose login is not erased: ${logins}`
  const count = () => test.run(["finish-deletions"])
  const finish = () => test.run(["finish-deletions", "--confirm", "finish"])
  const replay = () =>
    replayDeletions(
      new AccountDeletionRepository(test.db),
      new DeletionRecords(outside.settings),
      { apply: true },
    )
  const start = (subject: string) =>
    test
      .send("post", "/v1/account", subject, {
        person: getPerson({ issuer: test.issuer, subject }),
      })
      .then(({ body }) => body)

  it("finishes every deletion, the records first", async () => {
    const students = [await test.addStudent(), await test.addStudent()]
    outside.down.add("storage").add("login")
    for (const { id } of students) await test.change("delete", id)

    expect(await count()).toMatchObject({
      code: 0,
      output: expect.stringContaining(counts(2, 2)),
    })
    const failed = await finish()
    expect(failed).toMatchObject({
      code: 1,
      output: expect.stringContaining(counts(2, 2)),
    })

    // A login server that is down does not keep a record from being written.
    outside.down.delete("storage")
    const { id } = students[0]
    const wrong = ["finish-deletions", "--confirm", id]
    expect(await test.run(wrong)).toMatchObject({ code: 1 })
    expect(outside.records.size).toBe(0)
    const half = await finish()
    expect(half).toMatchObject({
      code: 1,
      output: expect.stringContaining(counts(0, 2)),
    })
    for (const student of students)
      expect(half.output).toContain(`Login not erased, account ${student.id}`)
    expect(outside.records.size).toBe(2)
    // With the person, so that a replay finds an older account of theirs.
    for (const record of outside.records.values())
      expect(JSON.parse(record).person).toMatch(/^[0-9a-f]{64}$/)

    outside.down.clear()
    expect(await finish()).toEqual({ code: 0, output: counts(0, 0) })
    expect(await count()).toEqual({ code: 0, output: counts(0, 0) })
    expect(outside.logins.size).toBe(0)
    expect(test.queued).toEqual([])
  })

  it("leaves no login of an account that the copy never had", async () => {
    const { id, subject } = await test.addStudent()
    outside.down.add("login")
    await test.change("delete", id)
    outside.down.clear()

    // The old database, then the copy: neither the account nor its deletion.
    expect(await finish()).toMatchObject({ code: 0 })
    await test.db.query(`DELETE FROM "closed_account"`)
    expect(await replay()).toMatchObject({ missed: 1, accounts: 0 })
    expect(await count()).toEqual({ code: 0, output: counts(0, 0) })
    // Nobody can sign in with it, so it cannot start an account.
    expect(outside.logins.has(subject)).toBe(false)
  })

  it("does not write a record again that the copy did not know of", async () => {
    const { id } = await test.addStudent()
    await test.change("delete", id)
    const [[name, record]] = outside.records
    // The copy was made after the deletion and before its record.
    await test.db.query(`UPDATE "closed_account" SET "recordWrittenAt" = NULL`)
    // Another one has no record at all, and must still get it.
    const { id: other } = await test.addStudent()
    outside.down.add("storage")
    await test.change("delete", other)
    outside.down.clear()
    outside.records.set(name, `${record} `)

    await replay()
    expect(await finish()).toEqual({ code: 0, output: counts(0, 0) })
    // Written again, it would be kept 40 days more than the students were told.
    expect(outside.records.get(name)).toBe(`${record} `)
    expect(outside.records.size).toBe(2)
  })

  it("can hand the logins over to the copy when the login server is down", async () => {
    const { id, subject } = await test.addStudent()
    outside.down.add("login")
    await test.change("delete", id)
    expect(await finish()).toMatchObject({ code: 1 })

    // The two statements of the restore runbook, on the old database, then on
    // the copy once the deletions are replayed.
    const written: { format: string }[] = await test.db.query(
      `SELECT format('UPDATE "closed_account" SET "issuer" = %L, "subject" = %L, "loginErasedAt" = NULL WHERE "id" = %L;', "issuer", "subject", "id")
       FROM "closed_account" WHERE "loginErasedAt" IS NULL AND "issuer" IS NOT NULL`,
    )
    await test.db.query(`DELETE FROM "closed_account"`)
    await replay()
    for (const { format } of written) await test.db.query(format)

    expect((await count()).output).toContain(`Login not erased, account ${id}`)
    // The login still opens a session, and starts nothing.
    expect(await start(subject)).toMatchObject({ code: "ACCOUNT_DELETED" })
    expect(await start(outside.addLogin().id)).not.toHaveProperty("code")
    outside.down.clear()
    await test.app.get(AccountDeletionService).finishAll()
    expect(outside.logins.has(subject)).toBe(false)
    expect(await count()).toEqual({ code: 0, output: counts(0, 0) })
  })

  it("shows what is blocked, off or limited, the same for the same state", async () => {
    const [first, second] = [
      await test.addStudent(),
      await test.addStudent(),
      await test.addStudent(),
    ].sort((a, b) => (a.id < b.id ? -1 : 1))
    const read = () => test.run(["safeguards"])
    await test.db.query(`DELETE FROM "feature_flag"`)
    expect((await read()).output).toBe(
      [
        "Blocked accounts: 0",
        "Switch account-creation: no row",
        "Switch account-sign-in-phone: no row",
        "Switch account-sign-in-web: no row",
        "Switch account-sync: no row",
        "Switch repeat-phone: no row",
        "Switch repeat-web: no row",
        "Lowest version repeat: no row",
        "Lowest version signIn: no row",
        "Lowest version sync: no row",
      ].join("\n"),
    )

    await setAccountSwitches({ sync: false })
    await test.db.query(
      `INSERT INTO "client_version_limit" ("name", "minimumVersion") VALUES ('sync', '4.1.0')`,
    )
    for (const { id } of [second, first]) await test.change("block", id)
    const before = await read()
    expect(before).toEqual({
      code: 0,
      output: [
        "Blocked accounts: 2",
        `Blocked: ${first.id}`,
        `Blocked: ${second.id}`,
        "Switch account-creation: on",
        "Switch account-sign-in-phone: on",
        "Switch account-sign-in-web: on",
        "Switch account-sync: off",
        "Switch repeat-phone: on",
        "Switch repeat-web: on",
        "Lowest version repeat: no row",
        "Lowest version signIn: no row",
        "Lowest version sync: 4.1.0",
      ].join("\n"),
    })
    // The day of a block does not count: it is another one on the copy.
    for (const { id } of [first, second]) {
      await test.change("unblock", id)
      await test.change("block", id)
    }
    expect(await read()).toEqual(before)
  })
})
