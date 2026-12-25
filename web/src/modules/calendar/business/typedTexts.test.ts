import { act, renderHook } from "@testing-library/react"
import type { SeriesAnswer } from "@timecalendar/client-core/events"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { storeContent } from "../../sync/testing/seriesContent"
import {
  BASKETS,
  deletion,
  edit,
  moveBy,
  rename,
  type Write,
} from "../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../store/calendarStore"
import { addTask } from "../store/taskEdits"
import { type WorkspaceWork, writeWorkspace } from "../store/workspaceWriter"
import { BASKET } from "../testing/weeklySeries"
import { openTestWorkspace } from "../testing/workspace"
import type { WorkspaceEvent } from "../types"
import { datesInRange } from "./eventDates"
import { useTaskEditing } from "./useTaskEditing"
import { useWorkspaceEvents } from "./useWorkspaceEvents"

// A new task is typed for one date of a series, and is not saved yet. Another tab changes
// the series: which date shows the text, and which one saves it when its details close.

const RANGE = { start: new Date("2026-10-01"), end: new Date("2026-12-31") }
const dayOf = (start: string) => start.slice(5, 10)

/** The other tab. */
let write: Write
const elsewhere = (work: () => Promise<unknown>) =>
  act(async () => {
    await work()
  })

const show = () => {
  const { result } = renderHook(() => {
    const editing = useTaskEditing()
    return { editing, ...useWorkspaceEvents(editing.edited) }
  })
  const dates = () => datesInRange(result.current.events, RANGE)
  const on = (day: string): WorkspaceEvent => {
    const date = dates().find(({ start }) => dayOf(start) === day)
    if (!date) throw new Error(`No date on ${day}`)
    return date
  }
  const { editing } = result.current
  return {
    on,
    type: (day: string, text: string) => editing.typeNew(on(day), text),
    close: (event: WorkspaceEvent) =>
      act(async () => {
        await editing.leave(event)
      }),
    save: (event: WorkspaceEvent) =>
      act(async () => {
        await editing.add(event)
      }),
    /** The days whose field has a text. */
    shown: () =>
      dates()
        .filter((date) => editing.newTextOf(date) !== "")
        .map(({ start }) => dayOf(start)),
    /** Opens each date and closes it, without typing. */
    closeAll: () =>
      act(async () => {
        for (const date of dates()) await editing.leave(date)
      }),
  }
}

/** The day of each task, with its text. */
const saved = () => {
  const { tasks, personalEvents } = useWorkspaceStore.getState()
  return tasks.map(({ owner, text }) => {
    const event = personalEvents.find(({ id }) => id === owner)
    return `${event ? dayOf(event.time.start) : "nowhere"} ${text}`
  })
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  vi.setSystemTime(new Date("2026-10-12T08:00:00Z"))
  const backend = await openTestWorkspace()
  write = (work) => writeWorkspace(backend, work)
  // What cannot be saved is said, and reported.
  const reported = vi.spyOn(console, "error").mockReturnValue()
  return () => {
    reported.mockRestore()
    vi.useRealTimers()
  }
})

describe("a text typed on 29 October, once another tab", () => {
  const remove = (answer: SeriesAnswer) =>
    edit(write, "10-29", deletion, answer)

  type Case = {
    name: string
    /** The date goes: what is typed is not saved, and its details close. */
    remove?: SeriesAnswer
    next: (undo: WorkspaceWork<void> | undefined) => Promise<unknown>
    shown: string[]
    saved: string[]
    hasTask?: boolean
  }
  const undoIt: Case["next"] = async (undo) => undo && write(undo)
  const cutTwice = async () => {
    await edit(write, "10-29", rename, "following")
    await write(async (tx) => {
      const rows = await tx.all("personalEvents")
      const part = rows.find(({ id }) => id !== BASKET.id)!
      await tx.add("personalEvents", { ...part, id: "other-part" })
    })
  }
  const cases: Case[] = [
    {
      name: "deleted them all, and undid it",
      remove: "all",
      next: undoIt,
      shown: ["10-29"],
      saved: ["10-29 Shoes"],
    },
    {
      name: "deleted this one, and undid it",
      remove: "this",
      next: undoIt,
      shown: ["10-29"],
      saved: ["10-29 Shoes"],
    },
    {
      name: "deleted this one with its task, and undid it",
      hasTask: true,
      remove: "this",
      next: undoIt,
      shown: ["10-29"],
      saved: ["10-29 Ball", "10-29 Shoes"],
    },
    {
      name: "deleted this one, and moved them all by 7 days",
      remove: "this",
      next: () => edit(write, "10-15", moveBy(7), "all"),
      shown: [],
      saved: [],
    },
    {
      name: "moved them all by 7 days",
      next: () => edit(write, "10-15", moveBy(7), "all"),
      shown: ["11-05"],
      saved: ["11-05 Shoes"],
    },
    {
      name: "changed this one and the following ones",
      next: () => edit(write, "10-29", rename, "following"),
      shown: ["10-29"],
      saved: ["10-29 Shoes"],
    },
    {
      name: "chose that it never repeats after this one",
      next: () =>
        edit(
          write,
          "10-29",
          (opened) => ({
            do: "change",
            form: { opened, saved: opened },
            repeat: null,
          }),
          "following",
        ),
      shown: ["10-29"],
      saved: ["10-29 Shoes"],
    },
    {
      name: "and another device both cut the series there",
      next: cutTwice,
      shown: ["10-29", "10-29"],
      saved: [],
    },
  ]

  it.each(cases)("$name", async (one) => {
    const { on, type, close, closeAll, shown } = show()
    await elsewhere(() => write(storeContent(BASKETS)))
    if (one.hasTask) await elsewhere(() => write(addTask(on("10-29"), "Ball")))
    type("10-29", "Shoes")
    const open = on("10-29")
    let undo: WorkspaceWork<void> | undefined
    const { remove: answer } = one
    if (answer) {
      await elsewhere(async () => (undo = await remove(answer)))
      await close(open)
    }
    await elsewhere(() => one.next(undo))
    expect(shown()).toEqual(one.shown)
    await closeAll()
    expect(saved()).toEqual(one.saved)
  })

  it("does not lose the text of a deleted date that moved meanwhile", async () => {
    const { on, type, close, closeAll, shown } = show()
    await elsewhere(() => write(storeContent(BASKETS)))
    type("10-29", "Shoes")
    const open = on("10-29")
    await elsewhere(() => remove("this"))
    await close(open)
    await elsewhere(() => edit(write, "10-15", moveBy(7), "all"))
    await closeAll()
    // The date is shown again.
    await elsewhere(() =>
      write(async (tx) => {
        for (const { id } of await tx.all("dateMarks"))
          await tx.set("dateMarks", id, { hidden: false })
      }),
    )
    expect(shown()).toEqual(["11-05"])
    await closeAll()
    expect(saved()).toEqual(["11-05 Shoes"])
  })

  it("goes to one of two events of the same name when the student saves it", async () => {
    const { on, type, save, shown } = show()
    await elsewhere(() => write(storeContent(BASKETS)))
    type("10-29", "Shoes")
    await elsewhere(cutTwice)
    await save(on("10-29"))
    expect(shown()).toEqual([])
    expect(saved()).toEqual(["10-29 Shoes"])
  })
})

it("a text goes with an event that shows once, also when it starts to repeat", async () => {
  const { type, closeAll, shown } = show()
  const { events } = BASKETS
  const { repeat, ...basket } = events[0]!
  await elsewhere(() => write(storeContent({ ...BASKETS, events: [basket] })))
  type("10-15", "Shoes")
  const time = {
    start: "2026-10-16T16:30:00.000Z",
    end: "2026-10-16T18:00:00.000Z",
  }
  await elsewhere(() =>
    write((tx) => tx.set("personalEvents", basket.id, { time })),
  )
  expect(shown()).toEqual(["10-16"])
  const from = "2026-10-16"
  await elsewhere(() =>
    write((tx) =>
      tx.set("personalEvents", basket.id, { repeat: { ...repeat, from } }),
    ),
  )
  expect(shown()).toEqual(["10-16"])
  await closeAll()
  expect(saved()).toEqual(["10-16 Shoes"])
})
