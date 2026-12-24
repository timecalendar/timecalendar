import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { schoolFactory } from "modules/school/factories/school.factory"
import { COPIED_TABLES } from "modules/support/data-copy"
import { calendarChange, eventChange } from "test-utils/sync/sync-state"
import { SupportApp } from "test-utils/support/support-app"

describe("the copy of the data of a student", () => {
  const test = new SupportApp()
  let folder: string
  let file: string

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    folder = await mkdtemp(join(tmpdir(), "support-"))
    file = join(folder, "copy.json")
  })
  afterEach(() => rm(folder, { recursive: true }))

  const copy = (account: string, path = file) =>
    test.run(["copy-data", "--account", account, "--file", path])

  it("holds everything of this account, and nothing of anybody else", async () => {
    const student = await test.addStudent()
    const other = await test.addStudent()
    const login = test.outside.logins.get(student.subject)!
    login.providers.push({ identityProvider: "google", userId: "google-id" })
    const school = await schoolFactory().create({
      name: "Université de Rennes",
    })
    const calendar = await calendarFactory().create({
      name: "Name of another student",
      schoolName: "School typed by another student",
      url: "https://example.test/secret-address",
      school,
    })
    await test.sync(student, [
      eventChange("change-1", "e1", { description: "Ma note" }),
      eventChange("change-2", "e2", { title: "Effacé" }),
      calendarChange("change-3", "c1", calendar.token),
    ])
    await test.sync(student, [
      { ...eventChange("change-4", "e2"), set: undefined, delete: true },
    ])
    await test.sync(other, [
      eventChange("other-1", "o1", { title: "Texte de Bob" }),
      calendarChange("other-2", "o2", calendar.token, { name: "Cours de Bob" }),
    ])

    const { code, output } = await copy(student.id)
    expect(code).toBe(0)
    expect(output).toBe(`Items written: 3\nFile: ${file}`)
    expect((await stat(file)).mode & 0o777).toBe(0o600)

    const text = await readFile(file, "utf8")
    expect(JSON.parse(text)).toMatchObject({
      about: { fr: expect.any(Array), en: expect.any(Array) },
      account: { id: student.id, version: 4, liveRecords: 2 },
      login: {
        address: login.email,
        createdAt: login.createdAt.toISOString(),
        providers: [{ name: "google", id: "google-id" }],
      },
      items: {
        personalEvent: expect.arrayContaining([
          expect.objectContaining({
            recordId: "e1",
            fields: expect.objectContaining({ description: "Ma note" }),
            fieldVersions: expect.objectContaining({
              title: { version: 1, typedAt: expect.stringMatching(/^20.*Z$/) },
            }),
          }),
          expect.objectContaining({
            recordId: "e2",
            deletedAt: expect.any(String),
            fields: expect.objectContaining({ title: "Effacé" }),
          }),
        ]),
        calendar: [expect.objectContaining({ recordId: "c1" })],
      },
      calendars: [
        {
          subscriptionId: "c1",
          name: "Mon L3",
          school: "Université de Rennes",
        },
      ],
      receivedChanges: expect.arrayContaining([
        expect.objectContaining({ changeId: "change-1" }),
      ]),
    })
    for (const foreign of [
      "Bob",
      "another student",
      "secret-address",
      calendar.token,
      other.id,
      other.subject,
    ])
      expect(text).not.toContain(foreign)
    const [{ addressKey }] = await test.db.query(
      `SELECT "addressKey" FROM "account_calendar" LIMIT 1`,
    )
    expect(text).not.toContain(addressKey)
  })

  it("decides about every table and every column of an account", async () => {
    // A new table or column: put it in the copy, or write why it is left out.
    const tables: { table: string; column: string }[] = await test.db.query(
      `SELECT c.table_name AS "table", c.column_name AS "column"
       FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND (c.table_name = 'account' OR EXISTS (
         SELECT 1 FROM pg_constraint f WHERE f.contype = 'f'
           AND f.confrelid = '"account"'::regclass
           AND f.conrelid = format('%I', c.table_name)::regclass))`,
    )
    const inDatabase: Record<string, string[]> = {}
    for (const { table, column } of tables)
      (inDatabase[table] ??= []).push(column)
    const decided = Object.entries(COPIED_TABLES).map(
      ([table, { copied, leftOut }]) =>
        [table, [...copied, ...Object.keys(leftOut)].sort()] as const,
    )
    expect(
      Object.fromEntries(
        Object.entries(inDatabase).map(([name, columns]) => [
          name,
          columns.sort(),
        ]),
      ),
    ).toEqual(Object.fromEntries(decided))
  })

  it("works for an account whose login is gone", async () => {
    const { id, subject } = await test.addStudent()
    test.outside.logins.delete(subject)
    expect(await copy(id)).toMatchObject({ code: 0 })
    expect(JSON.parse(await readFile(file, "utf8")).login).toBe("erased")
  })

  it("writes nothing when a part cannot be read", async () => {
    const { id } = await test.addStudent()
    test.outside.down.add("login")
    expect(await copy(id)).toMatchObject({ code: 1 })
    test.outside.down.clear()
    // The file exists when the database fails: it goes.
    jest
      .spyOn(test.db, "transaction")
      .mockRejectedValueOnce(new Error("Texte de Bob"))
    const { code, output } = await copy(id)
    expect(code).toBe(1)
    expect(output).not.toContain("Bob")
    expect(await readdir(folder)).toEqual([])
  })

  it("refuses a terminal, and never writes over a file", async () => {
    const { id } = await test.addStudent()
    await writeFile(file, "mine")
    const link = join(folder, "link")
    await symlink(join(folder, "elsewhere"), link)
    for (const path of [
      "-",
      "/dev/stdout",
      "/dev/tty",
      "/dev/null",
      file,
      link,
    ])
      expect(await copy(id, path)).toMatchObject({ code: 1 })
    expect(await copy(id, join(folder, "none", "copy.json"))).toMatchObject({
      code: 1,
    })
    expect(await readFile(file, "utf8")).toBe("mine")
    expect((await readdir(folder)).sort()).toEqual(["copy.json", "link"])
  })
})
