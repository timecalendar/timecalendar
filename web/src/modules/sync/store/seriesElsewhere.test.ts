import "fake-indexeddb/auto"
import {
  dateFormValuesOf,
  type EventFormValues,
  findDate,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
} from "@timecalendar/client-core/events"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { calendarOf, clock } from "../../../../../client-core/test/seriesEdits"
import {
  askSeries,
  editSeries,
  seriesContentOf,
  type SeriesRequest,
} from "../../calendar/store/seriesEdits"
import {
  EventChangedError,
  UndoRefusedError,
} from "../../calendar/store/storeErrors"
import {
  addTask,
  removeTask,
  saveTaskText,
} from "../../calendar/store/taskEdits"
import { createMemoryBackend } from "../../calendar/store/workspaceBackend"
import {
  undoWork,
  type WorkspaceWork,
  writeWorkspace,
} from "../../calendar/store/workspaceWriter"
import { BASKET } from "../../calendar/testing/weeklySeries"
import { makeEventData } from "../../calendar/testing/workspace"
import { openServer } from "../testing/oneServer"
import { readRows, storeContent } from "../testing/seriesContent"

// What the student does to a series while another device or tab changes it: an edit, a
// task or an undo that would be about something else writes nothing.

const BASKETS: SeriesContent = seriesContentOf({
  personalEvents: [
    { ...BASKET, repeat: { ...BASKET.repeat, until: "2026-11-12" } },
  ],
  dateMarks: [],
  tasks: [],
})
const THURSDAYS = ["10-15", "10-22", "10-29", "11-05", "11-12"]
const FRIDAYS = ["10-16", "10-23", "10-30", "11-06", "11-13"]
const DAY_MS = 24 * 60 * 60 * 1000
const RANGE = { from: new Date("2026-01-01"), to: new Date("2027-12-31") }

type Write = <R>(
  work: WorkspaceWork<R>,
) => Promise<Awaited<ReturnType<typeof writeWorkspace<R>>>>

/** Two tabs of a browser. */
function openTabs() {
  const backend = createMemoryBackend()
  const write: Write = (work) => writeWorkspace(backend, work)
  return Promise.resolve({ a: write, b: write, sync: () => Promise.resolve() })
}

/** Two browsers of an account. */
async function openBrowsers() {
  const server = openServer()
  const [a, b] = [await server.openBrowser(), await server.openBrowser()]
  return {
    a: a.write,
    b: b.write,
    sync: async () => {
      await a.client.syncNow()
      await b.client.syncNow()
      await server.settle([a, b])
    },
  }
}

const read = async (write: Write) => (await write(readRows)).value

/** "10-15 Basket", with the texts of its tasks. */
const linesOf = (content: SeriesContent) =>
  calendarOf(content, RANGE).map(({ date, tasks }) =>
    [
      date.startsAt.toISOString().slice(5, 10),
      date.event.title,
      ...tasks.map(({ text }) => text),
    ].join(" "),
  )
const named = (days: readonly string[], title = "Basket") =>
  days.map((day) => `${day} ${title}`)

const requestOn = async (
  write: Write,
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
): Promise<SeriesRequest> => {
  const date = calendarOf(await read(write), RANGE).find(({ date: one }) =>
    one.startsAt.toISOString().startsWith(`2026-${day}`),
  )?.date
  if (!date) throw new Error(`No date on ${day}`)
  return {
    open: { event: date.event.id, day: date.day },
    shownAt: date.startsAt,
    edit: editOf(dateFormValuesOf(date)),
  }
}
const deletion = (): SeriesEdit => ({ do: "delete" })
const change =
  (changes: (opened: EventFormValues) => Partial<EventFormValues>) =>
  (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: { ...opened, ...changes(opened) } },
  })
const rename = change(() => ({ title: "Handball" }))
const moveByADay = change(({ startsAt, endsAt }) => ({
  startsAt: new Date(startsAt.getTime() + DAY_MS),
  endsAt: new Date(endsAt.getTime() + DAY_MS),
}))

async function ask(write: Write, request: SeriesRequest) {
  const { value: asked } = await write(askSeries(request))
  if (!asked) throw new Error("Nothing to ask")
  return asked
}

/** Gives the undo. */
async function edit(
  write: Write,
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
  answer: SeriesAnswer,
) {
  const request = await requestOn(write, day, editOf)
  const asked = await ask(write, request)
  const { value: result } = await write(editSeries(request, asked, answer))
  if (result.status !== "saved") throw new Error("Not saved")
  return result.undo
}

/** The date of a day, as a screen gives it. */
async function targetOn(write: Write, day: string) {
  const { open, shownAt } = await requestOn(write, day, deletion)
  const found = findDate(await read(write), open, clock)
  if (!found) throw new Error(`No date on ${day}`)
  return {
    ...makeEventData({
      start: shownAt.toISOString(),
      end: found.endsAt.toISOString(),
    }),
    personalId: open.event,
    ...(open.day !== null && found.event.repeat ? { day: open.day } : {}),
  }
}

describe.each([
  ["without an account", openTabs],
  ["in an account", openBrowsers],
])("a series that changes elsewhere, %s", (_name, open) => {
  let a: Write
  let b: Write
  let sync: () => Promise<void>

  beforeEach(async () => {
    vi.setSystemTime(new Date("2026-10-12T08:00:00Z"))
    ;({ a, b, sync } = await open())
    await a(storeContent(BASKETS))
    await sync()
    expect(linesOf(await read(b))).toEqual(named(THURSDAYS))
  })
  afterEach(() => void vi.useRealTimers())

  const isRefused = async (undo: WorkspaceWork<void>) => {
    const before = await read(a)
    await expect(a(undo)).rejects.toThrow(UndoRefusedError)
    expect(await read(a)).toEqual(before)
    await sync()
  }

  describe("the undo of an edit", () => {
    it("loses no date, once the dates before are deleted", async () => {
      const undo = await edit(a, "10-29", rename, "following")
      await sync()
      await edit(b, "10-15", deletion, "all")
      await sync()
      await isRefused(undo)
      const left = named(THURSDAYS.slice(2), "Handball")
      expect(linesOf(await read(a))).toEqual(left)
      expect(linesOf(await read(b))).toEqual(left)
    })

    it("leaves no date on the day of the edit, once one got a task", async () => {
      const undo = await edit(a, "10-15", moveByADay, "all")
      await sync()
      await b(addTask(await targetOn(b, "11-06"), "Shoes"))
      await sync()
      await isRefused(undo)
      expect(linesOf(await read(a))).toEqual(
        named(FRIDAYS).map((line) =>
          line.startsWith("11-06") ? `${line} Shoes` : line,
        ),
      )
    })

    it("is refused once a date is removed", async () => {
      const undo = await edit(a, "10-15", moveByADay, "all")
      await sync()
      await edit(b, "10-30", deletion, "this")
      await sync()
      await isRefused(undo)
      expect(linesOf(await read(a))).toEqual(
        named(FRIDAYS.filter((day) => day !== "10-30")),
      )
    })

    it("still gives the days back when only the title changed since", async () => {
      const undo = await edit(a, "10-15", moveByADay, "all")
      await sync()
      await b((tx) => tx.set("personalEvents", BASKET.id, { title: "Judo" }))
      await sync()
      await a(undo)
      await sync()
      expect(linesOf(await read(b))).toEqual(named(THURSDAYS, "Judo"))
    })

    it("does not delete the note that another device wrote since", async () => {
      const undo = await edit(a, "10-29", rename, "following")
      await sync()
      const { open: second } = await requestOn(b, "10-29", deletion)
      await b((tx) =>
        tx.set("personalEvents", second.event, { description: "New hall" }),
      )
      await sync()
      await isRefused(undo)
      const { events } = await read(a)
      expect(events.map(({ description }) => description)).toContain("New hall")
    })
  })

  describe("a task", () => {
    const taskNamed = async (write: Write, text: string) => {
      const task = (await read(write)).tasks.find((one) => one.text === text)
      if (!task) throw new Error(`No task ${text}`)
      return task
    }

    it("is not saved for a series that was deleted", async () => {
      const target = await targetOn(a, "10-29")
      await edit(b, "10-15", deletion, "all")
      await sync()
      await expect(a(addTask(target, "Shoes"))).rejects.toThrow(
        EventChangedError,
      )
      expect(await read(a)).toEqual({ events: [], marks: [], tasks: [] })
    })

    it("does not come back alone with the text that was typed in it", async () => {
      await a(addTask(await targetOn(a, "10-29"), "Shoes"))
      await sync()
      const shown = await taskNamed(a, "Shoes")
      await edit(b, "10-29", deletion, "this")
      await sync()
      await expect(a(saveTaskText(shown, "Shoes, ball"))).rejects.toThrow(
        EventChangedError,
      )
      expect((await read(a)).tasks).toEqual([])
    })

    it("does not come back with an undo, once its date is deleted", async () => {
      await a(addTask(await targetOn(a, "10-29"), "Shoes"))
      const { id } = await taskNamed(a, "Shoes")
      const { changes } = await a(removeTask(id))
      await sync()
      await edit(b, "10-29", deletion, "this")
      await sync()
      await isRefused(undoWork(changes))
      expect((await read(b)).tasks).toEqual([])
    })
  })

  describe("the answer to a question", () => {
    it("is for the days that it named: another day is asked again", async () => {
      const request = await requestOn(a, "10-29", deletion)
      const asked = await ask(a, request)
      await edit(b, "10-15", moveByADay, "all")
      await sync()
      const { value } = await a(editSeries(request, asked, "this"))
      if (value.status !== "changed") throw new Error("It was written")
      expect(linesOf(await read(a))).toEqual(named(FRIDAYS))
      const start = value.asked?.dates.this?.first.startsAt.toISOString()
      expect(start).toContain("2026-10-30")
      // The student saw this one.
      await a(editSeries(request, value.asked!, "this"))
      expect(linesOf(await read(a))).toEqual(
        named(FRIDAYS.filter((day) => day !== "10-30")),
      )
    })

    it("is still good when a date is over since", async () => {
      const request = await requestOn(a, "10-29", deletion)
      const asked = await ask(a, request)
      expect(asked.dates.all?.past).toBe(0)
      vi.setSystemTime(new Date("2026-10-23T08:00:00Z"))
      const { value } = await a(editSeries(request, asked, "all"))
      expect(value.status).toBe("saved")
      expect(await read(a)).toMatchObject({ events: [] })
    })
  })
})
