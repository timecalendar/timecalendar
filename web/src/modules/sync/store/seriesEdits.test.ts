import "fake-indexeddb/auto"
import {
  dateFormValuesOf,
  findDate,
  type SeriesContent,
  type SeriesRequest,
  type SeriesWrite,
} from "@timecalendar/client-core/events"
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
import {
  HOLDER,
  type Ids,
  KNOWN,
  linesOfQueue,
  named,
  rangeOf,
  type Sent,
  wantedQueue,
  withoutIds,
} from "../../../../../client-core/test/storedExamples"
import { askSeries, editSeries } from "../../calendar/store/seriesEdits"
import { openServer } from "../testing/oneServer"
import { readContent, readRows, storeContent } from "../testing/seriesContent"

// Every example of an edit of a series, through the real store of an account: what it
// saves, what it sends and in which order, and what its undo gives back.

type Browser = Awaited<ReturnType<ReturnType<typeof openServer>["openBrowser"]>>

/** The dates that show, whole, with their tasks. */
const shownBy = (content: SeriesContent, example: Example) =>
  calendarOf(content, rangeOf(example)).map(detailsOf).toSorted()

/** What leaves the browser, without the ids that it chose. */
const queueOf = async ({ storage }: Browser) =>
  linesOfQueue((await storage.read([])).queue)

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
          ...(asked ?? { at, date: shownAt, dates: {} }),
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
    // The names that the examples give to the ids of the store.
    const shown = calendarOf(await readContent(browser), rangeOf(example))
    step.calendar?.forEach((line, rank) => {
      const name = HOLDER.exec(line)?.groups?.event
      const id = shown[rank]?.date.event.id
      if (name && id) chosen.set(name, id)
    })
  }
  return { ...server, browser, results }
}

describe("an example, in the store of an account", () => {
  it("is nearly every example", () => {
    expect([EXAMPLES.length, KNOWN.length]).toEqual([176, 175])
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
