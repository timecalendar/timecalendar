import { subDays } from "date-fns"
import { supportCodeOf } from "modules/support/support-code"
import { logNameOf } from "modules/sync/report/log-name"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { requireClientCore } from "test-utils/client-core"
import { eventChange, requestOf } from "test-utils/sync/sync-state"
import { SupportApp } from "test-utils/support/support-app"

describe("the commands of support for one account", () => {
  const test = new SupportApp()
  const { outside } = test

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
  })

  describe("look-up", () => {
    const lookUp = (typed: string) => test.run(["look-up"], typed)

    it("finds the account of an address, a code or an id, and says its state", async () => {
      const student = await test.addStudent()
      await test.addStudent()
      outside.logins.get(student.subject)!.email = "alice@example.test"
      await test.sync(student, [
        eventChange("1", "e1"),
        eventChange("2", "e2"),
        { ...eventChange("3", "e2"), set: undefined, delete: true },
      ])

      const byAddress = await lookUp(" Alice@Example.test\n")
      expect(byAddress.code).toBe(0)
      for (const line of [
        `Account: ${student.id}`,
        `Support code: ${supportCodeOf(student.id)}`,
        `Name in the logs: ${logNameOf(student.id)}`,
        "Blocked: no",
        "Counter: 3",
        "Restores: 0",
        "Items personalEvent: 1 live, 1 deleted, 1 of them can still come back",
        "signs in with the email address only",
      ])
        expect(byAddress.output).toContain(line)
      expect(byAddress.output).not.toContain("alice")
      // An address in a path would be in the log of the login server.
      expect(outside.requests.join()).not.toMatch(/alice|%40|@/i)

      for (const typed of [
        student.id,
        supportCodeOf(student.id),
        supportCodeOf(student.id).toLowerCase().replace("-", ""),
      ])
        expect(await lookUp(typed)).toEqual(byAddress)
    })

    it("uses the code that the apps show", () => {
      const { getSupportCode } = requireClientCore<{
        getSupportCode: (id: string) => string
      }>("src/sync/contract/routes.ts")
      const id = "0d521f3a-0000-4000-8000-000000000001"
      expect(supportCodeOf(id)).toBe("0D52-1F3A")
      expect(getSupportCode(id)).toBe("0D52-1F3A")
    })

    it("shows every account of a code that several have, and asks for more", async () => {
      const [first, second] = [
        "0d521f3a-0000-4000-8000-000000000001",
        "0d521f3a-ffff-4fff-bfff-ffffffffffff",
      ]
      await test.addStudent({ id: first })
      await test.addStudent({ id: second })
      await test.db.query(
        `INSERT INTO "closed_account" ("id") VALUES ('0d521f3a-1111-4111-8111-111111111111')`,
      )
      const { code, output } = await lookUp("0D52-1F3A")
      expect(code).toBe(0)
      expect(output).toContain("Several accounts match")
      expect(output).toContain(`${first}, created`)
      expect(output).toContain(`${second}, created`)
      expect(output).toContain("0d521f3a-1111-4111-8111-111111111111, deleted")
      expect(output).not.toContain("Counter")
    })

    it("says that an account was deleted, and what is left", async () => {
      const { id, subject } = await test.addStudent()
      outside.down.add("login")
      await test.change("delete", id)
      const { output } = await lookUp(supportCodeOf(id))
      expect(output).toContain("Login erased: no")
      expect(output).toContain("The deletion is not finished")
      expect(output).not.toContain(subject)
    })

    it("still says the state when the login server is down or lost the login", async () => {
      const { id, subject } = await test.addStudent()
      outside.down.add("login")
      expect((await lookUp(id)).output).toContain("Login: not checked")
      outside.down.clear()
      outside.logins.delete(subject)
      expect((await lookUp(id)).output).toContain("nobody can sign in")
    })

    it("finds nobody, without repeating what was typed", async () => {
      outside.addLogin({ email: "bob@example.test" })
      for (const [typed, reason] of [
        ["nobody@example.test", "No login has this address"],
        ["bob@example.test", "never started an account"],
        ["FFFF-FFFF", "No account has this code"],
        ["Bob Martin", "neither an address"],
        ["", "neither an address"],
      ]) {
        const { code, output } = await lookUp(typed)
        expect(code).toBe(1)
        expect(output).toContain(reason)
        expect(output).not.toMatch(/bob|nobody@|martin/i)
      }
    })
  })

  it("refuses the app of a blocked account until it is unblocked", async () => {
    const { id, subject } = await test.addStudent()
    const other = await test.addStudent()
    const [{ epoch }] = await test.db.query(
      `SELECT "epoch" FROM "account" WHERE "id" = $1`,
      [id],
    )
    const sync = async () => {
      const body = requestOf({ id, epoch, subject })
      const answer = await test.send("post", "/v1/sync", subject, body)
      return answer.body.code ?? answer.status
    }

    // Without --confirm it only says what it would do.
    const preview = await test.run(["block", "--account", id])
    expect(preview.code).toBe(0)
    expect(preview.output).toContain(`--confirm ${id}`)
    expect(await sync()).toBe(200)

    expect(await test.change("block", id)).toMatchObject({ code: 0 })
    expect(await sync()).toBe("SYNC_PAUSED")
    expect((await test.run(["look-up"], id)).output).toMatch(/Blocked: 20/)
    expect((await test.run(["look-up"], other.id)).output).toContain(
      "Blocked: no",
    )
    expect((await test.change("block", id)).output).toContain(
      "is blocked since",
    )

    expect(await test.change("unblock", id)).toMatchObject({ code: 0 })
    expect(await sync()).toBe(200)
    expect(await test.change("unblock", id)).toMatchObject({ code: 1 })
  })

  it("deletes an account, and restarts what stopped", async () => {
    const { id, subject } = await test.addStudent()
    outside.down.add("login").add("storage")

    await test.run(["delete", "--account", id])
    expect(await test.accounts()).toHaveLength(1)

    const stopped = await test.change("delete", id)
    expect(stopped.code).toBe(1)
    expect(stopped.output).toContain("Login erased: no")
    expect(stopped.output).toContain("The deletion is not finished")
    expect(await test.accounts()).toEqual([])
    expect(outside.logins.has(subject)).toBe(true)

    outside.down.clear()
    const finished = await test.change("finish-deletion", id)
    expect(finished.code).toBe(0)
    expect(finished.output).toContain("The deletion is finished")
    expect(outside.logins.has(subject)).toBe(false)
    expect(outside.records.size).toBe(1)
    // Safe to repeat.
    expect(await test.change("finish-deletion", id)).toEqual(finished)
    // A command never talks to the queue of the server.
    expect(test.queued).toEqual([])
  })

  it("writes the records that a deletion left missing, without the login server", async () => {
    const student = await test.addStudent()
    const other = await test.addStudent()
    outside.down.add("storage").add("login")
    for (const { id } of [student, other])
      expect(await test.change("delete", id)).toMatchObject({ code: 1 })

    const count = () => test.run(["missing-records"])
    const write = () => test.run(["missing-records", "--confirm", "write"])
    const two = "Deletions without their record: 2"
    expect(await count()).toMatchObject({
      code: 0,
      output: expect.stringContaining(two),
    })
    expect(await write()).toMatchObject({
      code: 1,
      output: expect.stringContaining(two),
    })
    expect(outside.records.size).toBe(0)

    outside.down.delete("storage")
    expect(
      await test.run(["missing-records", "--confirm", student.id]),
    ).toMatchObject({ code: 1 })
    expect(outside.records.size).toBe(0)
    const none = { code: 0, output: "Deletions without their record: 0" }
    expect(await write()).toEqual(none)
    expect(await count()).toEqual(none)
    expect(outside.records.size).toBe(2)
    // With the person, so that a replay finds an older account of theirs.
    for (const record of outside.records.values())
      expect(JSON.parse(record).person).toMatch(/^[0-9a-f]{64}$/)
    // Their logins still wait for the job.
    expect(await test.closed()).toMatchObject([
      { loginErasedAt: null },
      { loginErasedAt: null },
    ])
  })

  it("does not finish the deletion of an account that is open", async () => {
    const { id } = await test.addStudent({ createdAt: subDays(new Date(), 9) })
    expect(await test.change("finish-deletion", id)).toMatchObject({ code: 1 })
    expect(await test.accounts()).toHaveLength(1)
  })

  it("counts every login without an account, a recent one too, and erases none", async () => {
    await test.addStudent()
    const old = subDays(new Date(), 45)
    outside.addLogin({ createdAt: old })
    const recent = subDays(new Date(), 1)
    outside.addLogin({ createdAt: recent })
    const { code, output } = await test.run(["unused-logins"])
    expect(code).toBe(0)
    expect(output).toContain("Logins: 3")
    expect(output).toContain("Accounts: 1")
    expect(output).toContain("Logins without an account: 2")
    expect(output).toContain("which the job would erase now: 1")
    expect(output).toContain(old.toISOString().slice(0, 10))
    expect(output).toContain(recent.toISOString().slice(0, 10))
    expect(outside.logins.size).toBe(3)
  })

  it("fails when the login server lists nobody, or without any account", async () => {
    const prove = { code: 1, output: expect.stringContaining("prove nothing") }
    outside.addLogin()
    expect(await test.run(["unused-logins"])).toMatchObject(prove)
    await test.addStudent()
    expect(await test.run(["unused-logins"])).toMatchObject({ code: 0 })
    outside.logins.clear()
    expect(await test.run(["unused-logins"])).toMatchObject(prove)
  })

  it("refuses what it cannot read, without repeating it", async () => {
    const { id } = await test.addStudent()
    const other = await test.addStudent()
    for (const argv of [
      ["alice@example.test"],
      ["look-up", "alice@example.test"],
      ["look-up", "--address", "alice@example.test"],
      ["block", "--account", "alice@example.test"],
      ["block", "--account", supportCodeOf(id)],
      ["block"],
      ["block", "--account", id, "--confirm", other.id],
      ["block", "--account", id, "--confirm", "alice@example.test"],
      ["constructor"],
    ]) {
      const { code, output } = await test.run(argv)
      expect(code).toBe(1)
      expect(output).not.toContain("alice")
    }
    expect(
      await test.db.query(
        `SELECT 1 FROM "account" WHERE "blockedAt" IS NOT NULL`,
      ),
    ).toEqual([])
    expect((await test.run(["--help"])).output).toContain("bring-back")
  })
})
