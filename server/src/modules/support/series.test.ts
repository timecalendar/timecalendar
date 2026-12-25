import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { subHours } from "date-fns"
import { referenceOf } from "modules/support/deleted-items"
import { requireClientCore } from "test-utils/client-core"
import { createRealDevice, SupportApp } from "test-utils/support/support-app"
import { eventChange } from "test-utils/sync/sync-state"

const { datesBetween, intlClock } = requireClientCore<{
  datesBetween: (
    content: { events: unknown[]; marks: unknown[] },
    range: { from: Date; to: Date },
    clock: unknown,
  ) => { event: { title: string }; startsAt: Date }[]
  intlClock: unknown
}>("src/events/index.ts")
const { getDerivedId } = requireClientCore<{
  getDerivedId: (...origin: string[]) => string
}>("src/sync/engine/derivedIds.ts")

const TITLE = "Entraînement de natation"
/** Every Tuesday from the 20th of October. */
const REPEAT = {
  from: "2026-10-20",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: "2026-12-01",
  zone: "Europe/Paris",
}

const timeOn = (day: string) => ({
  startsAt: `${day}T16:00:00Z`,
  endsAt: `${day}T17:00:00Z`,
})

describe("support and an event that repeats", () => {
  const test = new SupportApp()
  let student: { id: string; subject: string }
  let now: Date

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    student = await test.addStudent()
    now = subHours(new Date(), 2)
  })

  let ids = 0
  const newId = () => `change-${++ids}`
  const send = async (...changes: unknown[]) => {
    const { results } = await test.sync(student, changes, { now })
    for (const result of results) expect(result).toMatchObject({ status: "ok" })
  }
  const series = (record: string, set: Record<string, unknown> = {}) =>
    eventChange(newId(), record, {
      title: TITLE,
      time: timeOn("2026-10-20"),
      repeat: REPEAT,
      ...set,
    })
  const changedDate = (
    record: string,
    day: string,
    title: string,
    time: object = timeOn(day),
  ) =>
    eventChange(newId(), record, {
      title,
      time,
      repeat: null,
      partOf: { event: "s1", day },
    })
  const markId = (day: string) => getDerivedId("dateMark", "s1", day)
  const mark = (day: string, hidden: boolean, seen = 0) => ({
    ...eventChange(newId(), markId(day)),
    kind: "dateMark",
    seen,
    set: seen > 0 ? { hidden } : { date: { event: "s1", day }, hidden },
  })
  const remove = (record: string) => ({
    ...eventChange(newId(), record),
    set: undefined,
    delete: true,
  })
  const task = (record: string, event: string) => ({
    ...eventChange(newId(), record),
    kind: "task",
    set: {
      owner: { personalEvent: event },
      text: `Lire ${record}`,
      done: false,
      position: "a0",
    },
  })

  const stored = async (recordId: string) => {
    const [item] = await test.db.query(
      `SELECT * FROM "sync_record" WHERE "accountId" = $1 AND "recordId" = $2`,
      [student.id, recordId],
    )
    return item
  }
  /** As deleted-items gives it now. */
  const nameOf = async (recordId: string) => {
    const item = await stored(recordId)
    return referenceOf(student.id, { ...item, version: Number(item.version) })
  }
  const list = () => test.run(["deleted-items", "--account", student.id])
  const itemsOf = (names: string[]) => names.flatMap((name) => ["--item", name])
  const preview = async (...names: string[]) => {
    const args = ["--account", student.id, ...itemsOf(names)]
    const { code, output } = await test.run(["bring-back", ...args])
    expect(code).toBe(0)
    return output
  }
  const bringBack = async (...names: string[]) => {
    const run = await test.change("bring-back", student.id, ...itemsOf(names))
    expect(run).toMatchObject({ code: 0 })
    return run.output
  }

  type Device = Awaited<ReturnType<typeof createRealDevice>>
  /** What a screen shows, with the code of the apps, after a sync. */
  const datesOn = async (device: Device) => {
    expect(await device.sync()).toBe("upToDate")
    const { records } = await device.read()
    const of = (wanted: string) => records.filter(({ kind }) => kind === wanted)
    const events = of("personalEvent").map(({ record, fields }) => {
      const { startsAt, endsAt } = fields.time as Record<string, string>
      return {
        ...fields,
        id: record,
        time: { startsAt: new Date(startsAt), endsAt: new Date(endsAt) },
      }
    })
    const marks = of("dateMark").map(({ fields }) => fields)
    return datesBetween(
      { events, marks },
      { from: new Date("2026-10-01"), to: new Date("2027-01-01") },
      intlClock,
    ).map(
      ({ event, startsAt }) =>
        `${startsAt.toISOString().slice(0, 10)} ${event.title}`,
    )
  }

  /**
   * One removed date (27 October), two changed ones (3 and 10 November), and another
   * place from the 24th of November.
   */
  const writeFamily = () =>
    send(
      series("s1"),
      mark("2026-10-27", true),
      changedDate("d1", "2026-11-03", "Match"),
      mark("2026-11-03", true),
      task("t1", "d1"),
      changedDate("d2", "2026-11-10", "Stage"),
      mark("2026-11-10", true),
      series("s2", {
        title: "Aquagym",
        time: timeOn("2026-11-24"),
        repeat: { ...REPEAT, from: "2026-11-24" },
        partOf: { event: "s1", day: "2026-11-24" },
      }),
      task("t2", "s1"),
    )
  const SHOWN = [
    `2026-10-20 ${TITLE}`,
    "2026-11-03 Match",
    "2026-11-10 Stage",
    `2026-11-17 ${TITLE}`,
    "2026-11-24 Aquagym",
    "2026-12-01 Aquagym",
  ]

  it("brings a series back whole, with the changed dates that the operator names", async () => {
    const device = await createRealDevice(test, student)
    await writeFamily()
    expect(await datesOn(device)).toEqual(SHOWN)
    const ordinary = eventChange(newId(), "e1", { title: "Dentiste" })
    await send(ordinary)
    // "Delete all the events": every part of the family, the marks stay.
    await send(remove("d1"), remove("d2"), remove("s2"), remove("s1"))
    await send(remove("e1"))
    expect(await datesOn(device)).toEqual([])

    const [s1, s2, d1, d2, e1] = [
      await nameOf("s1"),
      await nameOf("s2"),
      await nameOf("d1"),
      await nameOf("d2"),
      await nameOf("e1"),
    ]
    const { output } = await list()
    const series = /series ([0-9a-f]{6})/.exec(output)?.[1]
    expect(output).toContain(
      `${s1}, personalEvent, repeats from 2026-10-20, series ${series}, `,
    )
    expect(output).toContain(
      `${s2}, personalEvent, repeats from 2026-11-24, series ${series}, `,
    )
    expect(output).toContain(
      `${d1}, personalEvent, the date 2026-11-03 of series ${series}, deleted`,
    )
    expect(output).toContain(`${e1}, personalEvent, deleted`)

    const before = await preview(s1)
    expect(before).toContain("Brings back 2 items")
    // Its other two marks are those of the dates left out.
    expect(before).toContain("3 dates that the person removed stay removed.")
    expect(before).toContain(
      "3 other deleted events of the same series are left out",
    )
    const rest = before.slice(before.indexOf("are left out"))
    expect(
      Array.from(rest.matchAll(/^([0-9a-f]{12}),/gm), ([, name]) => name),
    ).toEqual([d1, d2, s2])
    // An event of no series says nothing about one.
    expect(await preview(e1)).not.toContain("series")
    expect(await datesOn(device)).toEqual([])

    const all = await preview(s1, s2, d1, d2)
    expect(all).toContain("1 dates that the person removed stay removed.")
    expect(all).not.toContain("left out")
    expect(await bringBack(s1, s2, d1, d2)).toContain("Items brought back: 6")
    expect(await datesOn(device)).toEqual(SHOWN)
    const { records } = await device.read()
    expect(records.map(({ record }) => record).sort()).toEqual(
      [
        "d1",
        "d2",
        "s1",
        "s2",
        "t1",
        "t2",
        ...["2026-10-27", "2026-11-03", "2026-11-10"].map(markId),
      ].sort(),
    )
    // The ids stay, so nothing has to name the family.
    expect((await stored("s1")).fields.partOf).toBeUndefined()
  })

  it("leaves hidden the changed dates that nobody names", async () => {
    const device = await createRealDevice(test, student)
    await writeFamily()
    await send(remove("d1"), remove("d2"), remove("s2"), remove("s1"))
    const names = [await nameOf("s1"), await nameOf("s2"), await nameOf("d2")]
    await bringBack(...names)
    expect(await datesOn(device)).toEqual(
      SHOWN.filter((date) => !date.includes("Match")),
    )
    // Later, by itself, with its task.
    expect(await bringBack(await nameOf("d1"))).toContain(
      "Items brought back: 2",
    )
    expect(await datesOn(device)).toEqual(SHOWN)
  })

  it("hides the date of the series again when its changed date comes back", async () => {
    const device = await createRealDevice(test, student)
    await send(
      series("s1"),
      changedDate("d1", "2026-11-03", "Match"),
      mark("2026-11-03", true),
      mark("2026-11-10", false),
    )
    const [{ version }] = await test.db.query(`SELECT "version" FROM "account"`)
    // "Back to the series", as a device writes it.
    await send(mark("2026-11-03", false, Number(version)), remove("d1"))
    expect(await datesOn(device)).toContain(`2026-11-03 ${TITLE}`)

    const other = await stored(markId("2026-11-10"))
    const before = await stored(markId("2026-11-03"))
    expect(before.fields.hidden).toBe(false)
    expect(await bringBack(await nameOf("d1"))).toContain(
      "Items brought back: 1",
    )
    const dates = await datesOn(device)
    expect(dates).toContain("2026-11-03 Match")
    expect(dates).not.toContain(`2026-11-03 ${TITLE}`)
    const after = await stored(markId("2026-11-03"))
    expect(after.fields).toEqual({ ...before.fields, hidden: true })
    expect(after.fieldVersions.date).toEqual(before.fieldVersions.date)
    expect(after.fieldVersions.hidden.version).toBe(Number(after.version))
    expect(after.fieldVersions.hidden.typed).toBeGreaterThan(
      before.fieldVersions.hidden.typed,
    )
    expect(await stored(markId("2026-11-10"))).toEqual(other)

    // What the mark is for: an app that deletes this event and knows nothing of series.
    await send(remove("d1"))
    expect((await datesOn(device)).join()).not.toContain("2026-11-03")
  })

  it("brings back a changed date whose series is gone, as an event of its own", async () => {
    const device = await createRealDevice(test, student)
    await writeFamily()
    await send(remove("d1"), remove("d2"), remove("s2"), remove("s1"))
    const output = await preview(await nameOf("d1"))
    expect(output).toContain("the date 2026-11-03 of series")
    expect(output).not.toContain("left out")
    await bringBack(await nameOf("d1"))
    expect(await datesOn(device)).toEqual(["2026-11-03 Match"])
  })

  it("says the days that the student saw, after a move of the series or of a date", async () => {
    // From Tuesdays to Wednesdays: the dates keep the names of the Tuesdays.
    await send(
      series("s1", {
        time: timeOn("2026-10-21"),
        repeat: { ...REPEAT, from: "2026-10-21", shift: 1 },
      }),
      changedDate("d1", "2026-11-03", "Match", timeOn("2026-11-20")),
      // Just after midnight in Paris.
      changedDate("d2", "2026-11-10", "Stage", {
        startsAt: "2026-11-11T23:30:00Z",
        endsAt: "2026-11-12T00:30:00Z",
      }),
      series("s2", {
        time: timeOn("2026-11-18"),
        repeat: { ...REPEAT, from: "2026-11-18", shift: 1 },
        partOf: { event: "s1", day: "2026-11-17" },
      }),
    )
    await send(remove("d1"), remove("d2"), remove("s2"), remove("s1"))
    const { output } = await list()
    const family = /series ([0-9a-f]{6})/.exec(output)?.[1]
    const [s1, ...rest] = [
      [await nameOf("s1"), "repeats from 2026-10-21,"],
      [await nameOf("d2"), "the date 2026-11-12 of"],
      [await nameOf("s2"), "repeats from 2026-11-18,"],
      [await nameOf("d1"), "the date 2026-11-20 of"],
    ].map(([name, place]) => ({
      name,
      line: `${name}, personalEvent, ${place} series ${family}, `,
    }))
    for (const { line } of [s1, ...rest]) expect(output).toContain(line)
    // In the order of these days, and never with the one of the name.
    const before = await preview(s1.name)
    const places = rest.map(({ line }) => before.indexOf(line))
    expect(places).not.toContain(-1)
    expect(places).toEqual([...places].sort((a, b) => a - b))
    for (const day of ["2026-11-03", "2026-11-10", "2026-11-17"])
      expect(output + before).not.toContain(day)
  })

  it("says the day of the name when the other one cannot be read", async () => {
    await writeFamily()
    await send(remove("d1"), remove("s2"), remove("s1"))
    await test.db.query(
      `UPDATE "sync_record" SET "fields" = "fields"
         || CASE WHEN "recordId" = 'd1' THEN '{"time": {"startsAt": "${TITLE}"}}'::jsonb
            ELSE '{"repeat": {"from": "${TITLE}"}}' END
       WHERE "recordId" IN ('d1', 's1', 's2')`,
    )
    const { code, output } = await list()
    expect(code).toBe(0)
    expect(output).not.toContain(TITLE)
    expect(output).toContain("the date 2026-11-03 of series")
    expect(output).toContain("repeats from 2026-11-24, series")
    expect(output).toContain("repeats, series")
  })

  it("looks a series up as one event", async () => {
    const lookUp = async () => (await test.run(["look-up"], student.id)).output
    await send(eventChange(newId(), "e1"))
    expect(await lookUp()).not.toContain("repeat")
    await writeFamily()
    expect(await lookUp()).toContain(
      "Events that repeat: 1, with 2 changed dates and 1 removed dates kept in the account",
    )
    await send(remove("d1"), series("s3"))
    expect(await lookUp()).toContain(
      "Events that repeat: 2, with 1 changed dates and 2 removed dates kept in the account",
    )
    // One that no part of the series reaches is kept too, and counted.
    await send(mark("2027-03-02", true))
    expect(await lookUp()).toContain("and 3 removed dates kept in the account")
    // The other part goes on, and the marks of a series that is gone say nothing.
    await send(remove("s1"))
    expect(await lookUp()).toContain("Events that repeat: 2, with 1 changed")
    await send(remove("s2"), remove("s3"))
    expect(await lookUp()).not.toContain("repeat")
  })

  it("copies the rule, the changed dates and the marks, and says what they are", async () => {
    await writeFamily()
    const folder = await mkdtemp(join(tmpdir(), "support-"))
    try {
      const file = join(folder, "copy.json")
      const args = ["--account", student.id, "--file", file]
      expect(await test.run(["copy-data", ...args])).toMatchObject({ code: 0 })
      const { about, items } = JSON.parse(await readFile(file, "utf8"))
      expect(items.personalEvent).toHaveLength(4)
      expect(items.personalEvent).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            recordId: "s1",
            fields: expect.objectContaining({ repeat: REPEAT }),
          }),
          expect.objectContaining({
            recordId: "d1",
            fields: expect.objectContaining({
              title: "Match",
              partOf: { event: "s1", day: "2026-11-03" },
            }),
          }),
        ]),
      )
      expect(items.dateMark).toHaveLength(3)
      for (const text of [about.fr.join(), about.en.join()])
        for (const word of ["repeat", "partOf", "dateMark"])
          expect(text).toContain(word)
    } finally {
      await rm(folder, { recursive: true })
    }
  })

  it("prints days, and never a text or an id of a series", async () => {
    await writeFamily()
    await send(remove("d1"), remove("d2"), remove("s2"), remove("s1"))
    const outputs = [
      (await list()).output,
      await preview(await nameOf("s1")),
      (await test.run(["look-up"], student.id)).output,
      await bringBack(await nameOf("s1"), await nameOf("d1")),
    ].join("\n")
    for (const text of [TITLE, "Match", "Stage", "Aquagym", "Lire", "Paris"])
      expect(outputs).not.toContain(text)
    expect(outputs).not.toMatch(/\b[sdt][12]\b/)
  })

  it("prints no day that is not one", async () => {
    await writeFamily()
    await send(remove("d1"))
    // Refused at the door today. A row can still come from an older or a newer server.
    await test.db.query(
      `UPDATE "sync_record" SET "fields" = jsonb_set("fields", '{partOf,day}', '"${TITLE}"')
       WHERE "recordId" = 'd1'`,
    )
    const { code, output } = await list()
    expect(code).toBe(0)
    expect(output).not.toContain(TITLE)
    await bringBack(await nameOf("d1"))
  })
})
