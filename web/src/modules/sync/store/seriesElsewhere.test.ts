import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  THURSDAYS_AND_SATURDAYS,
  WITH_FRIDAYS,
} from "../../../../../client-core/test/tasksOfAnswers"
import { editSeries } from "../../calendar/store/seriesEdits"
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
import { storeContent } from "../testing/seriesContent"
import {
  addSecondPart,
  ask,
  BASKETS,
  deletion,
  edit,
  FRIDAYS,
  linesOf,
  moveBy,
  named,
  read,
  rename,
  renameTo,
  requestOn,
  stopHere,
  THURSDAYS,
  type Write,
} from "../testing/seriesElsewhere"

// What the student does to a series while another device or tab changes it: an edit, a
// task or an undo that would be about something else writes nothing.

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

/** Adds a task on the date of a day, as a screen shows it now. */
async function typeOn(write: Write, day: string) {
  const seen = await requestOn(write, day, deletion)
  const start = seen.shownAt.toISOString()
  const target = {
    ...makeEventData({ start, end: start }),
    personalId: seen.event,
  }
  return (text: string) => addTask(target, text, undefined, seen)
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
      const undo = await edit(a, "10-15", moveBy(1), "all")
      await sync()
      await b((await typeOn(b, "11-06"))("Shoes"))
      await sync()
      await isRefused(undo)
      expect(linesOf(await read(a))).toEqual(
        named(FRIDAYS).map((line) =>
          line.startsWith("11-06") ? `${line} Shoes` : line,
        ),
      )
    })

    it("is refused once a date is removed", async () => {
      const undo = await edit(a, "10-15", moveBy(1), "all")
      await sync()
      await edit(b, "10-30", deletion, "this")
      await sync()
      await isRefused(undo)
      expect(linesOf(await read(a))).toEqual(
        named(FRIDAYS.filter((day) => day !== "10-30")),
      )
    })

    it("still gives the days back when only the title changed since", async () => {
      const undo = await edit(a, "10-15", moveBy(1), "all")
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
      const second = await requestOn(b, "10-29", deletion)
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
      const add = await typeOn(a, "10-29")
      await edit(b, "10-15", deletion, "all")
      await sync()
      await expect(a(add("Shoes"))).rejects.toThrow(EventChangedError)
      expect(await read(a)).toEqual({ events: [], marks: [], tasks: [] })
    })

    it("does not come back alone with the text that was typed in it", async () => {
      await a((await typeOn(a, "10-29"))("Shoes"))
      await sync()
      const shown = await taskNamed(a, "Shoes")
      const on = await requestOn(a, "10-29", deletion)
      await edit(b, "10-29", deletion, "this")
      await sync()
      const change = saveTaskText(shown, "Shoes, ball", undefined, on)
      await expect(a(change)).rejects.toThrow(EventChangedError)
      expect((await read(a)).tasks).toEqual([])
    })

    it("does not come back with an undo, once its date is deleted", async () => {
      await a((await typeOn(a, "10-29"))("Shoes"))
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
    it("is for the days that it named: another last day is asked again", async () => {
      const request = await requestOn(a, "10-29", deletion)
      const asked = await ask(a, request)
      await edit(b, "11-12", deletion, "this")
      await sync()
      const { value } = await a(editSeries(request, asked, "following"))
      if (value.status !== "changed") throw new Error("It was written")
      expect(linesOf(await read(a))).toEqual(named(THURSDAYS.slice(0, 4)))
      const last = value.asked?.dates.following?.last?.startsAt.toISOString()
      expect(last).toContain("2026-11-05")
      // The student saw this one.
      await a(editSeries(request, value.asked!, "following"))
      expect(linesOf(await read(a))).toEqual(named(THURSDAYS.slice(0, 2)))
    })

    it("is for the task that it told of, and not for the one of another day", async () => {
      await edit(a, "10-15", deletion, "all")
      await a(storeContent(WITH_FRIDAYS))
      await sync()
      const request = await requestOn(a, "10-15", deletion)
      const asked = await ask(a, request)
      const repeat = THURSDAYS_AND_SATURDAYS
      await b((tx) => tx.set("personalEvents", "basket", { repeat }))
      await sync()
      const { value } = await a(editSeries(request, asked, "all"))
      if (value.status !== "changed") throw new Error("It was written")
      expect(value.asked?.question).toEqual(asked.question)
      expect(linesOf(await read(a))).toEqual(
        expect.arrayContaining(["10-30 Basket Ball", "10-31 Basket Shoes"]),
      )
    })

    it("is good for no other day than the one on screen", async () => {
      const request = await requestOn(a, "10-29", deletion)
      const asked = await ask(a, request)
      await edit(b, "10-15", moveBy(1), "all")
      await sync()
      const { value } = await a(editSeries(request, asked, "this"))
      expect(value).toEqual({ status: "changed", asked: null })
      expect(linesOf(await read(a))).toEqual(named(FRIDAYS))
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

it("a deleted date that two parts give stays deleted, after Jamais on a third browser", async () => {
  const server = openServer()
  const [a, b, c] = [
    await server.openBrowser(),
    await server.openBrowser(),
    await server.openBrowser(),
  ]
  await a.write(storeContent(BASKETS))
  await server.settle([a, b, c])
  await edit(a.write, "10-29", rename, "following")
  await edit(a.write, "11-05", renameTo("Match"), "this")
  await addSecondPart(a.write)
  await server.settle([a, b])
  // It has neither part, and "Jamais" shows again the date that it deleted.
  await edit(c.write, "11-05", deletion, "this")
  await edit(c.write, "10-15", stopHere, "following")
  await edit(a.write, "11-05", deletion, "this")
  await server.settle([c, a, b, c])
  const lines = linesOf(await read(b.write))
  expect(lines).toContain("11-12 Handball")
  expect(lines.filter((line) => /^11-0[45]/.test(line))).toEqual([])
})
