import "fake-indexeddb/auto"
import {
  dateFormValuesOf,
  findDate,
  type SeriesContent,
  type SeriesRequest,
  type SeriesWrite,
} from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { describe, expect, it } from "vitest"
import {
  askedIn,
  calendarOf,
  clock,
  contentOf,
  detailsOf,
  editOf,
  type Example,
  EXAMPLES,
  leavingWrites,
  textOf,
} from "../../../../../client-core/test/seriesEdits"
import { isRepeat } from "../../../../../client-core/test/sync/dateParts"
import { askSeries, editSeries } from "../../calendar/store/seriesEdits"
import { openServer } from "../testing/oneServer"
import { readContent, readRows, storeContent } from "../testing/seriesContent"

// Every example of an edit of a series, through the real store of an account: what it
// saves, what it sends and in which order, and what its undo gives back.

type Browser = Awaited<ReturnType<ReturnType<typeof openServer>["openBrowser"]>>

const NAMES = [
  ...new Set(
    EXAMPLES.flatMap(({ events, tasks, marks, steps }) => [
      ...events,
      ...tasks,
      ...marks.map(({ date }) => date.event),
      ...steps.map(({ open }) => open.event),
    ]),
  ),
].filter((name) => !/^(date of|new) /u.test(name))

type Ids = Map<string, string>

/** The id of an app for a name of the examples. `chosen` has those of the store. */
function idOf(name: string, chosen: Ids): string {
  const known = chosen.get(name)
  if (known) return known
  const [, event = "", day = ""] = /^date of (.+) (\S+)$/u.exec(name) ?? []
  if (event) return getDerivedId("changedDate", idOf(event, chosen), day)
  const rank = NAMES.indexOf(name)
  if (rank < 0) throw new Error(`Unknown name ${name}`)
  return `7a1f2c3d-0000-4000-8000-${String(rank + 1).padStart(12, "0")}`
}

const IDS = new Set(["id", "event", "personalEvent"])
const DATES = new Set(["startsAt", "endsAt"])
/** With the ids of an app in place of the names. */
const named = <T>(value: T, chosen: Ids = new Map()): T =>
  JSON.parse(JSON.stringify(value), (key, inside: unknown) => {
    if (typeof inside !== "string") return inside
    if (DATES.has(key)) return new Date(inside)
    return IDS.has(key) ? idOf(inside, chosen) : inside
  }) as T

const rangeOf = ({ from, to }: Example) => ({
  from: new Date(from),
  to: new Date(to),
})
/** The dates that show, whole, with their tasks. */
const shownBy = (content: SeriesContent, example: Example) =>
  calendarOf(content, rangeOf(example)).map(detailsOf).toSorted()

/** This account does not take a rule of a newer app. */
const isKnown = (example: Example) =>
  [
    ...contentOf(example).events,
    ...example.steps.flatMap(({ writes, undo }) =>
      [...(writes ?? []), ...(undo ?? [])].map(
        (write) => (write as { fields?: object }).fields ?? {},
      ),
    ),
  ].every((one) => {
    const { repeat } = one as { repeat?: unknown }
    return !repeat || isRepeat(repeat as Parameters<typeof isRepeat>[0])
  })

const KNOWN = EXAMPLES.filter(isKnown).map((it) => [it.name, it] as const)

type Sent = {
  do: string
  kind: string
  record: string
  fields?: object
  by?: string
}

/** What leaves the browser, without the ids that it chose. */
const queueOf = async ({ storage }: Browser) =>
  (await storage.read([])).queue.map(({ action, kind, fields, at }) =>
    [
      action,
      kind,
      action === "delete" ? "" : fields.toSorted().join(),
      at === null && action !== "delete" ? "repair" : "typed",
    ].join(" "),
  )

/**
 * One row for each record that is made or goes, and for each field that changes. A field
 * goes out once, in its last place, and not at all for an event that goes after it.
 */
const wantedQueue = (writes: readonly Sent[]) =>
  writes.flatMap(
    ({ do: action, kind, record, fields = {}, by = "student" }, rank) => {
      const later = writes.slice(rank + 1).filter((it) => it.record === record)
      const who = by === "repair" ? "repair" : "typed"
      const names = Object.keys(fields)
      if (action !== "change")
        return `${action} ${kind} ${names.toSorted().join()} ${who}`
      return names
        .filter(
          (name) =>
            !later.some(
              (it) => it.do === "delete" || name in (it.fields ?? {}),
            ),
        )
        .map((name) => `set ${kind} ${name} ${who}`)
    },
  )

/** Changes the title of all of the series of one date, the same one on each calendar. */
async function renameAll({ write }: Browser, example: Example) {
  const { value: rows } = await write(readRows)
  const [first] = calendarOf(rows, rangeOf(example))
    .filter(({ date }) => date.day !== null)
    .toSorted((a, b) => (detailsOf(a) < detailsOf(b) ? -1 : 1))
  if (!first) return
  const opened = dateFormValuesOf(first.date)
  const saved = { ...opened, title: "Other" }
  const request: SeriesRequest = {
    open: { event: first.date.event.id, day: first.date.day },
    shownAt: opened.startsAt,
    edit: { do: "change", form: { opened, saved } },
  }
  const { value: asked } = await write(askSeries(request))
  if (!asked) return
  const { question } = asked
  const answer = question.ask === "choose" ? "all" : question.answer
  await write(editSeries(request, asked, answer))
}

/** Each step, then a sync. */
async function play(example: Example, until = example.steps.length) {
  const server = openServer()
  const browser = await server.openBrowser()
  await browser.write(storeContent(named(contentOf(example))))
  await server.settle([browser])
  const results = []
  const chosen: Ids = new Map()
  for (const step of example.steps.slice(0, until)) {
    const before = await readContent(browser)
    const { open, edit } = named(
      { open: step.open, edit: editOf(step) },
      chosen,
    )
    const date = findDate(before, open, clock)
    // The date of one example is hidden: it showed at midnight, for all that it matters.
    const shownAt = date?.startsAt ?? new Date(`${open.day}T00:00`)
    const request: SeriesRequest = { open, shownAt, edit }
    const { value: asked } = await browser.write(askSeries(request))
    const at = new Date()
    const { value: result } = await browser.write(
      editSeries(
        request,
        // The dates of now, with the question of the example, which can be too old.
        {
          ...(asked ?? { at, date: shownAt, dates: {}, deleted: null }),
          question: askedIn(step),
        },
        step.answer,
      ),
    )
    results.push({
      step,
      request,
      before,
      result,
      queue: await queueOf(browser),
    })
    await server.settle([browser])
    // The names that the examples give to the ids of the store. Two dates at the same time
    // are in the order of their ids, which is another one here.
    const shown = calendarOf(await readContent(browser), rangeOf(example))
    for (const line of step.calendar ?? []) {
      const name = HOLDER.exec(line)?.groups?.event
      const rank = shown.findIndex((one) => textOf(one) === withoutIds(line))
      const [one] = rank < 0 ? [] : shown.splice(rank, 1)
      if (name && one) chosen.set(name, one.date.event.id)
    }
  }
  return { ...server, browser, results }
}

const HOLDER = / \((?<event>.+?)(?: \d{4}-\d\d-\d\d)?\)$/u
const withoutIds = (line: string) => line.replace(HOLDER, "")

describe("an example, in the store of an account", () => {
  it("is nearly every example", () => {
    expect([EXAMPLES.length, KNOWN.length]).toEqual([186, 185])
  })

  it.each(KNOWN)("sends what it writes in order: %s", async (_, example) => {
    const { results } = await play(example)
    for (const { step, queue } of results)
      expect(queue).toEqual(wantedQueue((step.writes ?? []) as Sent[]))
  })

  it.each(KNOWN)(
    "shows the same calendar, and its undo: %s",
    async (_, example) => {
      const { browser, results, settle } = await play(example)
      const last = results.at(-1)!
      const { step, before, result } = last
      if (!step.writes) {
        expect(result.status).toBe("changed")
        return
      }
      if (result.status !== "saved") throw new Error("Not saved")
      const after = await readContent(browser)
      // Two dates at the same time are in the order of their ids.
      expect(
        calendarOf(after, rangeOf(example)).map(textOf).toSorted(),
      ).toEqual(step.calendar?.map(withoutIds).toSorted())
      await browser.write(result.undo)
      await settle([browser])
      const undone = await readContent(browser)
      expect(shownBy(undone, example)).toEqual(shownBy(before, example))

      // Two series had the names of these dates: now one of them has names of its own.
      if (leavingWrites(step.writes as SeriesWrite[]).length > 0) return
      // The dates that an edit made one by one still follow their series.
      const other = await openServer().openBrowser()
      await other.write(storeContent(before))
      await renameAll(other, example)
      await renameAll(browser, example)
      expect(shownBy(await readContent(browser), example)).toEqual(
        shownBy(await readContent(other), example),
      )
    },
  )
})
