import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { subDays } from "date-fns"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { referenceOf } from "modules/support/deleted-items"
import { SUPPORT_COMMANDS } from "modules/support/run-support"
import { calendarChange, eventChange } from "test-utils/sync/sync-state"
import { SupportApp } from "test-utils/support/support-app"

const MARK = "marked-text-7f3a"
const ADDRESS = `${MARK}@example.test`

/** Every text of this student has the mark, their address and their ids too. */
describe("what support reads", () => {
  const test = new SupportApp()
  let folder: string
  let student: { id: string; subject: string }

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  let reference: string

  beforeEach(async () => {
    test.reset()
    folder = await mkdtemp(join(tmpdir(), "support-"))
    student = await test.addStudent()
    test.outside.logins.get(student.subject)!.email = ADDRESS
    test.outside.addLogin({ email: MARK, createdAt: subDays(new Date(), 40) })
    const calendar = await calendarFactory().create({ name: MARK, url: MARK })
    await test.sync(student, [
      eventChange(`${MARK}-1`, `${MARK} e1`, {
        title: MARK,
        description: MARK,
      }),
      eventChange(`${MARK}-2`, `${MARK} e2`, { title: MARK }),
      calendarChange(`${MARK}-3`, `${MARK} c1`, calendar.token, { name: MARK }),
      {
        ...eventChange(`${MARK}-4`, `${MARK} e2`),
        set: undefined,
        delete: true,
      },
    ])
    // A kind that a newer app or a wrong one could have sent.
    await test.db.query(
      `INSERT INTO "sync_record" ("accountId", "kind", "recordId", "version", "fields", "deletedAt")
       VALUES ($1, $2, $2, 5, $3, now())`,
      [student.id, MARK, { title: MARK }],
    )
    await test.db.query(
      `UPDATE "account" SET "version" = 5, "totalRecords" = 4 WHERE "id" = $1`,
      [student.id],
    )
    const [deleted] = await test.db.query(
      `SELECT * FROM "sync_record" WHERE "recordId" = $1`,
      [`${MARK} e2`],
    )
    reference = referenceOf(student.id, {
      ...deleted,
      version: Number(deleted.version),
    })
  })
  afterEach(() => rm(folder, { recursive: true }))

  const one = () => ["--account", student.id]
  const confirmed = () => [...one(), "--confirm", student.id]
  const item = () => ["--item", reference]
  /** What each command is called with, in an order that keeps the account. */
  const CASES: Record<string, () => [args: string[], input?: string][]> = {
    "look-up": () => [
      [[], ADDRESS],
      [[], student.id],
      [[], `other ${MARK}`],
      [[], `other-${ADDRESS}`],
      [[ADDRESS]],
    ],
    "deleted-items": () => [[one()], [["--account", ADDRESS]]],
    block: () => [[one()], [confirmed()], [["--confirm", ADDRESS]]],
    unblock: () => [[one()], [confirmed()]],
    "copy-data": () => [[[...one(), "--file", join(folder, "copy.json")]]],
    "bring-back": () => [
      [[...one(), ...item()]],
      [[...one(), "--item", MARK]],
      [[...confirmed(), ...item()]],
    ],
    "new-epoch": () => [[[]], [["--confirm", MARK]]],
    safeguards: () => [[[]]],
    "unused-logins": () => [[[]]],
    "forget-warnings": () => [[[]], [["--confirm", MARK]]],
    delete: () => [[one()], [confirmed()]],
    "finish-deletions": () => [
      [[]],
      [["--confirm", MARK]],
      [["--confirm", "finish"]],
    ],
    "finish-deletion": () => [[one()], [confirmed()]],
  }

  it("has a case for every command", () => {
    expect(Object.keys(CASES).sort()).toEqual(
      [...SUPPORT_COMMANDS.keys()].sort(),
    )
  })

  it("never shows a text, an address or a login", async () => {
    const codes: Record<string, number[]> = {}
    for (const [command, cases] of Object.entries(CASES))
      for (const [args, input] of cases()) {
        const { code, output } = await test.run([command, ...args], input)
        ;(codes[command] ??= []).push(code)
        expect(output.length).toBeGreaterThan(20)
        for (const secret of [MARK, student.subject])
          expect({ command, output }).not.toEqual({
            command,
            output: expect.stringContaining(secret),
          })
      }
    // They did run: only what was meant to fail did.
    expect(codes).toEqual({
      "look-up": [0, 0, 1, 1, 1],
      "deleted-items": [0, 1],
      block: [0, 0, 1],
      unblock: [0, 0],
      "copy-data": [0],
      "bring-back": [0, 1, 0],
      "new-epoch": [0, 1],
      safeguards: [0],
      "unused-logins": [0],
      "forget-warnings": [0, 1],
      delete: [0, 0],
      "finish-deletions": [0, 1, 0],
      "finish-deletion": [0, 0],
    })
    // The one place where the student's texts go.
    expect(await readFile(join(folder, "copy.json"), "utf8")).toContain(MARK)
  })

  it("never shows it in an error of the database either", async () => {
    // Postgres repeats the whole row, and TypeORM the parameters.
    await test.db.query(
      `ALTER TABLE "sync_record" ADD CONSTRAINT "breaks" CHECK ("version" < 6)`,
    )
    try {
      const args = [...confirmed(), ...item()]
      await expect(
        test.db.query(
          `UPDATE "sync_record" SET "version" = 6 WHERE "version" = 1`,
        ),
      ).rejects.toMatchObject({
        driverError: { detail: expect.stringContaining(MARK) },
      })
      const { code, output } = await test.run(["bring-back", ...args])
      expect(code).toBe(1)
      expect(output).toContain("Postgres refused a query (23514)")
      expect(output).not.toContain(MARK)
    } finally {
      await test.db.query(`ALTER TABLE "sync_record" DROP CONSTRAINT "breaks"`)
    }
  })

  it("says nothing of an error that nobody expected, in any command", async () => {
    const broken = {
      manager: new Proxy({}, { get: () => () => fail() }),
      query: () => fail(),
      transaction: () => fail(),
      createQueryRunner: () => fail(),
    }
    const fail = () => Promise.reject(new Error(`row: ${MARK}`))
    for (const [command, cases] of Object.entries(CASES))
      for (const [args, input] of cases()) {
        const { output } = await test.run(
          [command, ...args],
          input,
          broken as never,
        )
        expect(output).not.toContain(MARK)
      }
  })
})
