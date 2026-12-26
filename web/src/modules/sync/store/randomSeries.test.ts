import "fake-indexeddb/auto"
import {
  type AskedQuestion,
  dateFormValuesOf,
  type EventFormValues,
  familyOf,
  planSeriesEdit,
  seenOf,
  type SeriesContent,
  type SeriesEvent,
  type SeriesQuestion,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
import { describe, expect, it } from "vitest"
import {
  calendarOf,
  clock,
  createIds,
  detailsOf,
  receiveAll,
  type Row,
  textOf,
} from "../../../../../client-core/test/seriesEdits"
import { createRandom } from "../../../../../client-core/test/sync/simulator/script"
import { askSeries, editSeries } from "../../calendar/store/seriesEdits"
import { UndoRefusedError } from "../../calendar/store/storeErrors"
import { addTask, removeTask } from "../../calendar/store/taskEdits"
import type { WorkspaceWork } from "../../calendar/store/workspaceWriter"
import { makeEventData } from "../../calendar/testing/workspace"
import { openServer } from "../testing/oneServer"
import { readContent, storeContent } from "../testing/seriesContent"

// Two browsers of one student edit the dates of a family at random, take edits back, and
// answer questions that are too old. Each edit is compared with what the rules say of the
// same rows, and after each sync the browsers and the account hold the same.

const env = import.meta.env as Record<string, string | undefined>
const FAMILIES = Number(env.VITE_RANDOM_FAMILIES ?? 12)
const FIRST = Number(env.VITE_RANDOM_FIRST ?? 1)
const EDITS = 8

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const RANGE = { from: new Date("2026-01-01"), to: new Date("2027-12-31") }

type Random = ReturnType<typeof createRandom>
type Browser = Awaited<ReturnType<ReturnType<typeof openServer>["openBrowser"]>>

const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10)

/** From one to a dozen dates, over the change of hour of October. */
function drawFamily(random: Random): SeriesContent {
  const from = dayAfter("2026-10-05", random.upTo(20))
  const startsAt = new Date(`${from}T${random.pick(["16:30", "21:00"])}:00Z`)
  const unit = random.pick(["day", "week", "week", "month"] as const)
  const length = { day: 12, week: 70, month: 300 }[unit]
  const event: SeriesEvent = {
    id: crypto.randomUUID(),
    title: "Basket",
    color: "#E91E63",
    time: {
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2.5 * HOUR_MS),
    },
    location: "Gymnase",
    description: null,
    exam: null,
    repeat: {
      from,
      shift: 0,
      every: 1,
      unit,
      weekdays: null,
      until: random.isTrue(0.8) ? dayAfter(from, random.upTo(length)) : null,
      zone: "Europe/Paris",
    },
    partOf: null,
  }
  const task = {
    id: crypto.randomUUID(),
    owner: { personalEvent: event.id },
    text: "Chaussures",
    done: false,
    position: "V",
  }
  return { events: [event], marks: [], tasks: random.isTrue() ? [task] : [] }
}

let count = 0

/** What the student does to one date of the screen. */
function drawRequest(random: Random, { date }: Row): SeriesRequest {
  const seen = seenOf(date)
  if (random.isTrue(0.35)) return { ...seen, edit: { do: "delete" } }
  const opened = dateFormValuesOf(date)
  const saved: EventFormValues = { ...opened }
  count += 1
  if (random.isTrue(0.6)) saved.title = `Title ${count}`
  if (random.isTrue(0.2)) saved.location = `Place ${count}`
  if (random.isTrue(0.4)) {
    const days = random.upTo(9) - 4
    const hours = random.pick([-2, 0, 0, 1])
    const moved = days * DAY_MS + hours * HOUR_MS
    saved.startsAt = new Date(opened.startsAt.getTime() + moved)
    saved.endsAt = new Date(opened.endsAt.getTime() + moved)
  }
  return { ...seen, edit: { do: "change", form: { opened, saved } } }
}

const rowsOf = (content: SeriesContent) => calendarOf(content, RANGE)
const wholeOf = (content: SeriesContent) =>
  rowsOf(content).map(detailsOf).toSorted()
const linesOf = (content: SeriesContent) =>
  rowsOf(content).map(textOf).toSorted()

/** When each date is. The titles can be of another edit. */
const datesOf = (content: SeriesContent) =>
  rowsOf(content)
    .map(({ date }) => `${date.startsAt.toISOString()} ${date.day}`)
    .toSorted()

/** The date on which each of these tasks shows. */
const tasksOf = (
  content: SeriesContent,
  isWanted: (task: { text: string }) => boolean,
) =>
  rowsOf(content)
    .flatMap(({ date, tasks }) =>
      tasks
        .filter(isWanted)
        .map(({ text }) => `${text} ${date.startsAt.toISOString()}`),
    )
    .toSorted()

const pickAnswer = (random: Random, question: SeriesQuestion) =>
  question.ask === "choose"
    ? random.pick(question.answers).answer
    : question.answer

/** The names that dates show under, when one shows twice. */
function twiceIn(content: SeriesContent): string[] {
  const names = rowsOf(content).flatMap(({ date: { event, day } }) => {
    const partOf = event.partOf as { event: string; day: string } | null
    if (event.repeat) return [`${partOf?.event ?? event.id} ${day}`]
    return partOf ? [`${partOf.event} ${partOf.day}`] : []
  })
  return names.filter((name, rank) => names.indexOf(name) !== rank)
}

async function play(seed: number) {
  const random = createRandom(seed)
  const server = openServer()
  const browsers = [await server.openBrowser(), await server.openBrowser()]
  const settle = async () => {
    // The first one then receives what the second one sends.
    for (const { client } of browsers) await client.syncNow()
    await server.settle(browsers)
  }
  await browsers[0]!.write(storeContent(drawFamily(random)))
  await settle()

  const seen = { saved: 0, changed: 0, undone: 0, refused: 0, tasks: 0 }
  const undos: {
    browser: Browser
    undo: WorkspaceWork<void>
    /** Around the edit. */
    before: SeriesContent
    after: SeriesContent
  }[] = []

  const pickRow = async (browser: Browser) => {
    const rows = rowsOf(await readContent(browser))
    return rows.length > 0 ? random.pick(rows) : null
  }

  /** The rules, on the rows of the moment, say what must be there afterwards. */
  const answer = async (
    browser: Browser,
    request: SeriesRequest,
    asked: AskedQuestion,
  ) => {
    const { question } = asked
    const picked = pickAnswer(random, question)
    const before = await readContent(browser)
    const { value: result } = await browser.write(
      editSeries(request, asked, picked),
    )
    const after = await readContent(browser)
    if (result.status === "changed") {
      seen.changed += 1
      expect(after).toEqual(before)
      return
    }
    seen.saved += 1
    const plan = planSeriesEdit({
      ...request,
      content: before,
      clock,
      question,
      answer: picked,
      ids: createIds(),
    })
    // Null when its series was cut meanwhile: the store followed the date.
    if (plan)
      expect(linesOf(after)).toEqual(linesOf(receiveAll(before, plan.writes)))
    if (random.isTrue(0.5)) {
      await browser.write(result.undo)
      expect(wholeOf(await readContent(browser))).toEqual(wholeOf(before))
      seen.undone += 1
    } else undos.push({ browser, undo: result.undo, before, after })
  }

  const edit = async (browser: Browser, meanwhile?: () => Promise<void>) => {
    const row = await pickRow(browser)
    if (!row) return
    const request = drawRequest(random, row)
    const { value: asked } = await browser.write(askSeries(request))
    if (!asked) return
    await meanwhile?.()
    await answer(browser, request, asked)
  }

  /** A task typed on a date, then taken back or not. */
  const editTask = async (browser: Browser) => {
    const row = await pickRow(browser)
    if (!row) return
    const { event, day, startsAt, endsAt } = row.date
    const target = {
      ...makeEventData({
        start: startsAt.toISOString(),
        end: endsAt.toISOString(),
      }),
      personalId: event.id,
      ...(event.repeat && day !== null
        ? { day, dateOf: { event: familyOf(event), day } }
        : {}),
    }
    count += 1
    const text = `Task ${count}`
    const before = await readContent(browser)
    const { value } = await browser.write(addTask(target, text))
    expect(value).toBe(true)
    const after = await readContent(browser)
    const [holder, ...others] = rowsOf(after).filter(({ tasks }) =>
      tasks.some((task) => task.text === text),
    )
    expect(others).toEqual([])
    expect(holder?.date.startsAt).toEqual(startsAt)
    const linesWithoutTasks = (content: SeriesContent) =>
      linesOf({ ...content, tasks: [] })
    expect(linesWithoutTasks(after)).toEqual(linesWithoutTasks(before))
    seen.tasks += 1
    if (random.isTrue()) return
    const added = after.tasks.find((task) => task.text === text)!
    await browser.write(removeTask(added.id))
    expect(wholeOf(await readContent(browser))).toEqual(wholeOf(before))
  }

  const undoLater = async () => {
    const given = undos.pop()
    if (!given) return
    const { browser, undo } = given
    const now = await readContent(browser)
    try {
      await browser.write(undo)
    } catch (error) {
      if (!(error instanceof UndoRefusedError)) throw error
      seen.refused += 1
      expect(await readContent(browser)).toEqual(now)
      return
    }
    seen.undone += 1
    const undone = await readContent(browser)
    expect(datesOf(undone)).toEqual(datesOf(given.before))
    // Those of before the edit, with what was done to them since.
    const isOf = (content: SeriesContent) => {
      const texts = new Set(content.tasks.map(({ text }) => text))
      return ({ text }: { text: string }) => texts.has(text)
    }
    const [wasLeft, isThere] = [isOf(given.after), isOf(now)]
    const isRemovedSince = (task: { text: string }) =>
      wasLeft(task) && !isThere(task)
    const added = now.tasks.filter((task) => !wasLeft(task))
    const names = new Set(added.map(({ text }) => text))
    expect(tasksOf(undone, ({ text }) => !names.has(text))).toEqual(
      tasksOf(given.before, (task) => !isRemovedSince(task)),
    )
    expect(tasksOf(undone, ({ text }) => names.has(text))).toHaveLength(
      added.length,
    )
  }

  for (let step = 0; step < EDITS; step += 1) {
    const [here, there] = random.isTrue() ? browsers : browsers.toReversed()
    if (!here || !there) throw new Error("No browser")
    const kind = random.upTo(9)
    if (kind <= 3) await edit(here)
    // The other tab, which reads the same database.
    else if (kind === 4) await edit(here, () => edit(here))
    // The other browser, and a sync brings its edit under the question.
    else if (kind <= 6)
      await edit(here, async () => {
        await edit(there)
        await settle()
      })
    else if (kind === 7) await editTask(here)
    else await undoLater()
    await settle()
    expect(twiceIn(await readContent(here))).toEqual([])
  }
  return seen
}

describe("random edits of a family, in two browsers", () => {
  it("lose no date, and show none twice", { timeout: 110_000 }, async () => {
    const total: Record<string, number> = {}
    for (let seed = FIRST; seed < FIRST + FAMILIES; seed += 1) {
      const seen = await play(seed).catch((error: unknown) => {
        throw new Error(`Family ${seed}`, { cause: error })
      })
      for (const [name, times] of Object.entries(seen))
        total[name] = (total[name] ?? 0) + times
    }
    // Each kind of moment really came.
    for (const times of Object.values(total)) expect(times).toBeGreaterThan(0)
  })
})
