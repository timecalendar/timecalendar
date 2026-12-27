import "fake-indexeddb/auto"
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
  ask,
  addSecondPart,
  BASKETS,
  cutTwice as cutInTwo,
  deletion,
  edit,
  moveBy,
  rename,
  requestOn,
  type Write,
} from "../../sync/testing/seriesElsewhere"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import { addTask, removeTask, setTaskDone } from "../store/taskEdits"
import type { WorkspaceWork } from "../store/workspaceWriter"
import { openElsewhere, OTHER_PLACES } from "../testing/elsewhere"
import { BASKET } from "../testing/weeklySeries"
import type { WorkspaceEvent } from "../types"
import { datesInRange } from "./eventDates"
import { buildTaskList } from "./taskList"
import type { Task } from "./tasks"
import { useTaskEditing } from "./useTaskEditing"
import { useWorkspaceEvents } from "./useWorkspaceEvents"

// A text is typed in the tasks of an event, and is not saved yet. Another tab, or another
// device of the account, changes the event: which date shows the text, and which one saves
// it when its details close.

const RANGE = { start: new Date("2026-10-01"), end: new Date("2026-12-31") }
const dayOf = (start: string) => start.slice(5, 10)
type Undo = WorkspaceWork<void>

let write: Write
let settle: () => Promise<void>
let elsewhere: Awaited<ReturnType<typeof openElsewhere>>["elsewhere"]

const show = () => {
  const { result } = renderHook(() => {
    const editing = useTaskEditing()
    return { editing, ...useWorkspaceEvents(editing.edited) }
  })
  const { editing } = result.current
  const dates = () => datesInRange(result.current.events, RANGE)
  const on = (day: string, title?: string): WorkspaceEvent => {
    const date = dates().find(
      (one) => dayOf(one.start) === day && (!title || one.title === title),
    )
    if (!date) throw new Error(`No date on ${day}`)
    return date
  }
  const tasksOn = (day: string) => result.current.tasks.tasksOf(on(day))
  const close = async (event: WorkspaceEvent) => {
    await act(async () => {
      await editing.leave(event)
    })
    await settle()
  }
  return {
    on,
    editing,
    tasksOn,
    days: () => dates().map(({ start }) => dayOf(start)),
    type: (day: string, text: string) => editing.typeNew(on(day), text),
    /** The task of this rank, on a day, gets another text that is not saved. */
    edit: (day: string, text: string, rank = 0) => {
      const task = tasksOn(day)[rank]
      if (!task) throw new Error("No such task")
      act(() => {
        editing.start(task, on(day))
        editing.type(task.id, text)
      })
    },
    close,
    save: async (event: WorkspaceEvent) => {
      await act(async () => {
        await editing.add(event)
      })
      await settle()
    },
    /** The button that deletes: whether what is typed lets it. */
    canDelete: async (event: WorkspaceEvent) =>
      (await act(() => editing.saveAll(event))) === null,
    /** The days whose field has a text. */
    shown: () =>
      dates()
        .filter((date) => editing.newTextOf(date) !== "")
        .map(({ start }) => dayOf(start)),
    /** Opens each date and closes it, without typing. */
    closeAll: async () => {
      for (const date of dates()) await close(date)
    },
    /** In the page of the tasks, those that no event has, with what is typed. */
    waiting: () => {
      const { taskEvents, tasks } = result.current
      return buildTaskList(taskEvents, tasks, new Date()).withoutClass.map(
        ({ id }: Task) => editing.textOf(id),
      )
    },
  }
}

/** The day and the event of each task, with its text. */
const saved = () => {
  const { tasks, personalEvents } = useWorkspaceStore.getState()
  return tasks
    .map(({ owner, text, done }) => {
      const event = personalEvents.find(({ id }) => id === owner)
      const place = event ? `${dayOf(event.time.start)} ${event.title}` : "none"
      return `${place}: ${text}${done ? " (done)" : ""}`
    })
    .toSorted()
}
/** Whether a message says that something is not saved. */
const isTold = () => useWorkspaceStore.getState().failure !== null
const forget = () => useWorkspaceStore.setState({ failure: null })

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

const { repeat: WEEKLY, ...ONCE } = BASKETS.events[0]!
const remove = (answer: SeriesAnswer, day = "10-29") =>
  edit(write, day, deletion, answer)
/** "Jamais" on a date, for the following ones. */
const endThere = () =>
  edit(
    write,
    "10-29",
    (opened) => ({
      do: "change",
      form: { opened, saved: opened, zone: "Europe/Paris" },
      repeat: null,
    }),
    "following",
  )

const cutTwice = () => cutInTwo(write)

let screen: ReturnType<typeof show>
const storeWeekly = () => elsewhere(() => write(storeContent(BASKETS)))
const storeOnce = () =>
  elsewhere(() => write(storeContent({ ...BASKETS, events: [ONCE] })))
const addTasks = async (day: string, ...texts: string[]) => {
  for (const text of texts)
    await elsewhere(() => write(addTask(screen.on(day), text)))
}

/** The same tests with another tab, and with another device of the account. */
const describeBoth = (name: string, tests: () => void) =>
  describe.each(OTHER_PLACES)(`${name}, %s`, (_name, open) => {
    beforeEach(async () => {
      vi.setSystemTime(new Date("2026-10-12T08:00:00Z"))
      ;({ write, settle, elsewhere } = await openElsewhere(open))
      // What cannot be saved is said, and reported.
      const reported = vi.spyOn(console, "error").mockReturnValue()
      screen = show()
      return () => {
        reported.mockRestore()
        vi.useRealTimers()
      }
    })
    tests()
  })

type Case = {
  name: string
  /** The date goes: what is typed is not saved, and its details close. */
  remove?: SeriesAnswer
  next: (undo: Undo | undefined) => Promise<unknown>
  shown: string[]
  saved: string[]
  hasTask?: boolean
}
const undoIt: Case["next"] = async (undo) => undo && write(undo)
const cases: Case[] = [
  {
    name: "deleted them all, and undid it",
    remove: "all",
    next: undoIt,
    shown: ["10-29"],
    saved: [],
  },
  {
    name: "deleted this one, and undid it",
    remove: "this",
    next: undoIt,
    shown: ["10-29"],
    saved: ["10-29 Basket: Shoes"],
  },
  {
    name: "deleted this one with its task, and undid it",
    hasTask: true,
    remove: "this",
    next: undoIt,
    shown: ["10-29"],
    saved: ["10-29 Basket: Ball"],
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
    // The field goes with the name. The text goes to the day where it was typed.
    next: () => edit(write, "10-15", moveBy(7), "all"),
    shown: ["11-05"],
    saved: ["10-29 Basket: Shoes"],
  },
  {
    name: "changed this one and the following ones",
    next: () => edit(write, "10-29", rename, "following"),
    shown: ["10-29"],
    saved: [],
  },
  {
    name: "chose that it never repeats after this one",
    next: endThere,
    shown: ["10-29"],
    saved: [],
  },
  {
    name: "moved this one alone",
    next: () => edit(write, "10-29", moveBy(1), "this"),
    shown: ["10-30"],
    saved: [],
  },
  {
    name: "and a third one both cut the series there",
    next: cutTwice,
    shown: ["10-28", "10-29"],
    saved: [],
  },
]

describeBoth(
  "a new task typed on 29 October, once another place changed it",
  () => {
    it.each(cases)("$name", async (one) => {
      const { on, type, close, closeAll, shown } = screen
      await storeWeekly()
      if (one.hasTask) await addTasks("10-29", "Ball")
      type("10-29", "Shoes")
      const opened = on("10-29")
      let undo: Undo | undefined
      const { remove: answer } = one
      if (answer) {
        undo = await elsewhere(() => remove(answer))
        await close(opened)
        expect(isTold()).toBe(true)
      }
      await elsewhere(() => one.next(undo))
      // Only an edit of this page says where it puts a date.
      expect(useWorkspaceStore.getState().moves).toEqual([])
      expect(shown()).toEqual(one.shown)
      forget()
      await closeAll()
      expect(saved()).toEqual(one.saved)
      // Shown and not saved: the student is told once, and can still submit it.
      const isSaved = one.saved.some((text) => text.endsWith("Shoes"))
      expect(isTold()).toBe(one.shown.length > 0 && !isSaved && !one.remove)
      forget()
      await closeAll()
      expect(isTold()).toBe(false)
    })

    it("does not lose the text of a deleted date that moved meanwhile", async () => {
      const { on, type, close, closeAll, shown } = screen
      await storeWeekly()
      type("10-29", "Shoes")
      const opened = on("10-29")
      await elsewhere(() => remove("this"))
      await close(opened)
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
      expect(saved()).toEqual(["10-29 Basket: Shoes"])
    })

    it("goes to the date on screen when the student submits it", async () => {
      const { on, type, save, shown } = screen
      await storeWeekly()
      type("10-29", "Shoes")
      const undo = await elsewhere(() => remove("all"))
      await elsewhere(() => write(undo))
      await elsewhere(cutTwice)
      await save(on("10-28"))
      expect(shown()).toEqual([])
      expect(saved()).toEqual(["10-28 Swimming: Shoes"])
    })

    it("holds back the removal of a date where it was not typed", async () => {
      const { on, type, canDelete, shown } = screen
      await storeWeekly()
      type("10-29", "Shoes")
      const undo = await elsewhere(() => remove("all"))
      await elsewhere(() => write(undo))
      // The student is told at each press.
      for (const _press of [1, 2]) {
        forget()
        expect(await canDelete(on("10-29"))).toBe(false)
        expect(isTold()).toBe(true)
      }
      expect(shown()).toEqual(["10-29"])
      expect(saved()).toEqual([])
      forget()
      await screen.close(on("10-29"))
      expect(isTold()).toBe(false)
      // Typed there, it goes with that date.
      type("10-29", "Ball")
      expect(await canDelete(on("10-29"))).toBe(true)
      await settle()
      expect(shown()).toEqual([])
      expect(saved()).toEqual(["10-29 Basket: Ball"])
    })
  },
)

describeBoth("a new task typed on one of two parts that have this date", () => {
  beforeEach(async () => {
    await storeWeekly()
    await elsewhere(cutTwice)
  })

  it("is saved there", async () => {
    const opened = screen.on("10-29", "Handball")
    screen.type("10-29", "Handball shoes")
    await screen.close(opened)
    expect(saved()).toEqual(["10-29 Handball: Handball shoes"])
  })

  it("is not saved on the other one, once its own is deleted", async () => {
    const { on, type, editing, close, shown } = screen
    type("10-29", "Handball shoes")
    const opened = on("10-29", "Handball")
    await elsewhere(() =>
      write((tx) => tx.remove("personalEvents", opened.personalId!)),
    )
    await close(opened)
    expect(isTold()).toBe(true)
    // Once is enough: the student knows that it waits.
    forget()
    await close(on("10-28"))
    expect(isTold()).toBe(false)
    expect(saved()).toEqual([])
    // It is no text of the other one, which does not show it either.
    expect(shown()).toEqual([])
    const swimming = on("10-28")
    await addTasks("10-28", "Towel")
    expect(on("10-28").personalId).not.toBe(swimming.personalId)
    editing.follow(swimming, on("10-28"))
    await close(on("10-28"))
    expect(saved()).toEqual(["10-28 Swimming: Towel"])
    // What the student types there is another text.
    type("10-28", "Goggles")
    await close(on("10-28"))
    expect(saved()).toEqual([
      "10-28 Swimming: Goggles",
      "10-28 Swimming: Towel",
    ])
  })

  it("has a text of its own on each of them", async () => {
    const { on, type, editing, save, shown } = screen
    const textOn = (day: string) => editing.newTextOf(on(day))
    type("10-29", "Shoes")
    expect(shown()).toEqual(["10-29"])
    type("10-28", "Goggles")
    expect([textOn("10-28"), textOn("10-29")]).toEqual(["Goggles", "Shoes"])
    type("10-29", "")
    expect(shown()).toEqual(["10-28"])
    type("10-29", "Ball")
    await save(on("10-28"))
    expect(saved()).toEqual(["10-28 Swimming: Goggles"])
    expect(shown()).toEqual(["10-29"])
    await save(on("10-29"))
    expect(saved()).toEqual(["10-28 Swimming: Goggles", "10-29 Handball: Ball"])
    expect(shown()).toEqual([])
  })

  it.each([
    { typedOn: "10-29", isThere: true },
    { typedOn: "10-28", isThere: false },
  ])(
    "typed on $typedOn, is there on a late event of the 29th: $isThere",
    async ({ typedOn, isThere }) => {
      const { on, type, shown } = screen
      type(typedOn, "Shoes")
      // From a device that knew one part only: it has the name that both give.
      await elsewhere(() =>
        write(async (tx) => {
          const rows = await tx.all("personalEvents")
          const handball = rows.find(({ title }) => title === "Handball")!
          await tx.add("personalEvents", {
            ...handball,
            id: "late",
            title: "Final",
            repeat: null,
          })
        }),
      )
      expect(on("10-29").title).toBe("Final")
      expect(shown()).toEqual(isThere ? ["10-29"] : [])
    },
  )

  it("is not joined with one of the other part when it is refused", async () => {
    const { on, type, editing, close, shown } = screen
    type("10-28", "Goggles")
    type("10-29", "Shoes")
    const opened = on("10-29", "Handball")
    const undo = await elsewhere(() => remove("all"))
    await close(opened)
    expect(isTold()).toBe(true)
    expect(shown()).toEqual(["10-28"])
    expect(editing.newTextOf(on("10-28"))).toBe("Goggles")
    // Its own part comes back with it.
    await elsewhere(() => write(undo))
    expect(shown()).toEqual(["10-28", "10-29"])
    expect(editing.newTextOf(on("10-29"))).toBe("Shoes")
  })

  it("is saved with the one before, which separates the two parts", async () => {
    const { on, type, editing, close, shown } = screen
    const opened = on("10-29", "Handball")
    type("10-29", "First")
    await act(async () => {
      const adding = editing.add(opened)
      editing.typeNew(opened, "Second")
      await adding
    })
    await settle()
    expect(shown()).toEqual(["10-29"])
    editing.follow(opened, on("10-29"))
    await close(on("10-29"))
    expect(saved()).toEqual(["10-29 Handball: First", "10-29 Handball: Second"])
    expect(isTold()).toBe(false)
  })

  it("is not saved on the other one, once its own shows this date no more", async () => {
    const { on, type, close, shown } = screen
    type("10-29", "Handball shoes")
    const opened = on("10-29", "Handball")
    await elsewhere(() => remove("this"))
    await close(opened)
    expect(isTold()).toBe(true)
    // Its series is still there, with the other dates.
    expect(on("11-05").title).toBe("Handball")
    forget()
    await close(on("10-28"))
    expect(isTold()).toBe(false)
    expect(saved()).toEqual([])
    // Each part is a series of its own since, so the text is of no date of the other one.
    expect(shown()).toEqual([])
  })
})

describeBoth(
  "a new task of a first series, which shares its first date",
  () => {
    beforeEach(async () => {
      await storeWeekly()
      await elsewhere(() =>
        write(async (tx) => {
          const [basket] = await tx.all("personalEvents")
          await tx.add("personalEvents", {
            ...basket!,
            id: "another-part",
            title: "Swimming",
            time: {
              start: "2026-10-14T16:30:00.000Z",
              end: "2026-10-14T18:00:00.000Z",
            },
            repeat: { ...WEEKLY!, from: "2026-10-14", shift: -1 },
            partOf: { event: BASKET.id, day: "2026-10-15" },
          })
        }),
      )
      screen.type("10-15", "Shoes")
      expect(screen.shown()).toEqual(["10-15"])
    })

    it("is not in the field of the other part once the series is gone", async () => {
      await elsewhere(() =>
        write((tx) => tx.remove("personalEvents", BASKET.id)),
      )
      expect(screen.on("10-14").dateOf?.event).toBe(BASKET.id)
      expect(screen.shown()).toEqual([])
    })

    it("stays with its date, which moves by an hour", async () => {
      await elsewhere(() => edit(write, "10-15", moveBy(1 / 24), "this"))
      expect(screen.on("10-15").personalId).not.toBe(BASKET.id)
      expect(screen.shown()).toEqual(["10-15"])
    })
  },
)

describeBoth("a new task typed before the other part came", () => {
  it.each([true, false])(
    "is never in the field of the other one (still open: %s)",
    async (isOpen) => {
      const { on, type, editing, close, shown } = screen
      await storeWeekly()
      await elsewhere(() => edit(write, "10-29", rename, "following"))
      type("10-29", "Shoes")
      const opened = on("10-29")
      await elsewhere(() => addSecondPart(write))
      expect(shown()).toEqual(["10-29"])
      if (!isOpen) return
      const again = on("10-29", "Handball")
      editing.follow(opened, again)
      // Its own part goes, and the other one keeps the name.
      await elsewhere(() =>
        write((tx) => tx.remove("personalEvents", opened.personalId!)),
      )
      await close(again)
      expect(isTold()).toBe(true)
      expect(shown()).toEqual([])
    },
  )
})

describeBoth("a new task typed on a part that has another name since", () => {
  beforeEach(async () => {
    await storeWeekly()
    await elsewhere(cutTwice)
  })

  /** Its date became an event of its own too: the open details lost it. */
  const loseSwimming = async () => {
    const { on, type, close, shown } = screen
    type("10-28", "Goggles")
    const opened = on("10-28", "Swimming")
    await elsewhere(async () => {
      await remove("all")
      const request = await requestOn(write, "10-28", deletion)
      await write(
        addTask(
          { ...opened, personalId: request.event },
          "Towel",
          undefined,
          request,
        ),
      )
    })
    await close(opened)
    expect(isTold()).toBe(true)
    expect(saved()).toEqual(["10-28 Swimming: Towel"])
    expect(shown()).toEqual(["10-28"])
    forget()
  }

  it("is in its field there, and is saved when the student submits it", async () => {
    await loseSwimming()
    // Closing the details again saves nothing: the student decides.
    await screen.close(screen.on("10-28"))
    expect(isTold()).toBe(false)
    expect(saved()).toEqual(["10-28 Swimming: Towel"])
    await screen.save(screen.on("10-28"))
    expect(saved()).toEqual([
      "10-28 Swimming: Goggles",
      "10-28 Swimming: Towel",
    ])
    expect(screen.shown()).toEqual([])
  })

  it("stays in its field while the student goes on typing", async () => {
    await loseSwimming()
    screen.type("10-28", "Goggles and cap")
    expect(screen.shown()).toEqual(["10-28"])
    await screen.close(screen.on("10-28"))
    expect(saved()).toEqual([
      "10-28 Swimming: Goggles and cap",
      "10-28 Swimming: Towel",
    ])
    expect(screen.shown()).toEqual([])
  })

  it("goes away when the student empties the field", async () => {
    await loseSwimming()
    screen.type("10-28", "")
    expect(screen.shown()).toEqual([])
  })

  it("is in its field on a changed date, which only its own had", async () => {
    const handball = screen.on("10-29", "Handball").personalId!
    const repeat = { ...WEEKLY!, from: "2026-10-29", until: "2026-10-29" }
    await elsewhere(() =>
      write(async (tx) => {
        await tx.set("personalEvents", handball, { repeat })
        const rows = await tx.all("personalEvents")
        const swimming = rows.find(({ title }) => title === "Swimming")!
        await tx.add("personalEvents", {
          ...swimming,
          id: "changed",
          title: "Swimming final",
          time: {
            start: "2026-11-04T17:30:00.000Z",
            end: "2026-11-04T19:00:00.000Z",
          },
          repeat: null,
          partOf: { event: BASKET.id, day: "2026-11-05" },
        })
      }),
    )
    const name = screen.on("11-04").dateOf
    screen.type("11-04", "Goggles")
    await elsewhere(() => remove("all"))
    expect(screen.on("11-04").dateOf).not.toEqual(name)
    expect(screen.shown()).toEqual(["11-04"])
    await screen.save(screen.on("11-04"))
    expect(saved()).toEqual(["11-04 Swimming final: Goggles"])
  })

  const moveByAnHour = () => edit(write, "10-28", moveBy(1 / 24), "this")

  it("is not in its field once it starts at another hour", async () => {
    await loseSwimming()
    await elsewhere(moveByAnHour)
    expect(screen.shown()).toEqual([])
  })

  it("is not there either when only its closing said that it is not saved", async () => {
    const { on, type, close, shown } = screen
    type("10-28", "Goggles")
    await elsewhere(() => remove("all"))
    await addTasks("10-28", "Towel")
    await close(on("10-28"))
    expect(isTold()).toBe(true)
    expect(shown()).toEqual(["10-28"])
    await elsewhere(moveByAnHour)
    expect(shown()).toEqual([])
  })

  it("is not joined with a newer one that is refused", async () => {
    const { on, type, editing, save } = screen
    await loseSwimming()
    const goBack = await elsewhere(moveByAnHour)
    type("10-28", "Cap")
    await elsewhere(() => write(goBack))
    const opened = on("10-28")
    expect(editing.newTextOf(opened)).toBe("Cap")
    const undo = await elsewhere(() => remove("this", "10-28"))
    await save(opened)
    expect(isTold()).toBe(true)
    await elsewhere(() => write(undo))
    expect(editing.newTextOf(on("10-28"))).toBe("Cap")
    // Then the older one is there.
    type("10-28", "")
    expect(editing.newTextOf(on("10-28"))).toBe("Goggles")
  })
})

describeBoth("a new task, while the screen is older than what is saved", () => {
  beforeEach(storeWeekly)
  /** Saved in this browser already: the write reads it, and the screen did not. */
  const leaveLate = async (
    work: () => Promise<unknown>,
    day: string,
    how: "close" | "save",
  ) => {
    const opened = screen.on(day)
    await elsewhere(work)
    await screen[how](opened)
  }

  it.each(["close", "save"] as const)(
    "is saved on none of two parts (%s)",
    async (how) => {
      screen.type("10-29", "Shoes")
      await leaveLate(cutTwice, "10-29", how)
      expect(saved()).toEqual([])
      expect(isTold()).toBe(true)
      expect(screen.shown()).toEqual(["10-28", "10-29"])
    },
  )

  it("is not saved on the event that its ordinary event became there", async () => {
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", BASKET.id, { repeat: null })),
    )
    screen.type("10-15", "Shoes")
    const opened = screen.on("10-15")
    await leaveLate(
      async () => {
        await write((tx) =>
          tx.set("personalEvents", BASKET.id, { repeat: WEEKLY }),
        )
        await edit(write, "10-15", rename, "this")
      },
      "10-15",
      "close",
    )
    expect(saved()).toEqual([])
    expect(isTold()).toBe(true)
    // It waits, and the student can still submit it there.
    screen.editing.follow(opened, screen.on("10-15"))
    expect(screen.shown()).toEqual(["10-15"])
    await screen.save(screen.on("10-15"))
    expect(saved()).toEqual(["10-15 Handball: Shoes"])
  })

  it("is saved on none of two parts, when it saw the first one", async () => {
    screen.type("10-29", "Shoes")
    await elsewhere(() => edit(write, "10-29", rename, "following"))
    await leaveLate(() => addSecondPart(write), "10-29", "close")
    expect(saved()).toEqual([])
    expect(isTold()).toBe(true)
    expect(screen.shown()).toEqual(["10-28", "10-29"])
  })
})

describeBoth("the text of a task that is there", () => {
  it("never goes to another task of the same text", async () => {
    const { on, tasksOn, edit: editTask, close, canDelete, waiting } = screen
    await storeWeekly()
    await addTasks("10-29", "Socks", "Socks")
    await elsewhere(() => write(setTaskDone(tasksOn("10-29")[0]!.id, true)))
    editTask("10-29", "Socks for the final", 1)
    const opened = on("10-29")
    const undo = await elsewhere(() => remove("this"))
    await close(opened)
    expect(isTold()).toBe(true)
    await elsewhere(() => write(undo))
    await close(on("10-29"))
    const both = ["10-29 Basket: Socks", "10-29 Basket: Socks (done)"]
    expect(saved()).toEqual(both)
    expect(waiting()).toEqual(["Socks for the final"])
    expect(await canDelete(on("10-29"))).toBe(true)
    expect(saved()).toEqual(both)
  })

  it("does not replace what another place wrote in it", async () => {
    const { on, tasksOn, edit: editTask, close, canDelete, waiting } = screen
    await storeWeekly()
    await addTasks("10-29", "Socks")
    editTask("10-29", "Long socks")
    const opened = on("10-29")
    const { id } = tasksOn("10-29")[0]!
    await elsewhere(() => write((tx) => tx.set("tasks", id, { text: "Shoes" })))
    const undo = await elsewhere(() => remove("this"))
    await close(opened)
    await elsewhere(() => write(undo))
    await close(on("10-29"))
    expect(saved()).toEqual(["10-29 Basket: Shoes"])
    expect(waiting()).toEqual(["Long socks"])
    expect(await canDelete(on("10-29"))).toBe(true)
  })

  it("never holds back the removal of another date, once it is gone", async () => {
    const { on, tasksOn, edit: editTask, close, canDelete, editing } = screen
    const long = "é".repeat(2001)
    await storeOnce()
    await addTasks("10-15", "Read")
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", BASKET.id, { repeat: WEEKLY })),
    )
    editTask("10-15", long)
    const { id } = tasksOn("10-15")[0]!
    const opened = on("10-15")
    // Too long for a task that is there: the date must stay.
    expect(await canDelete(opened)).toBe(false)
    await elsewhere(() => remove("this", "10-15"))
    await close(opened)
    expect(await canDelete(on("10-22"))).toBe(true)
    // It is not lost.
    expect(editing.textOf(id)).toBe(long)
  })

  it("stays off the next date of an event that repeats since", async () => {
    const { on, edit: editTask, close, canDelete } = screen
    await storeOnce()
    await addTasks("10-15", "Read")
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", BASKET.id, { repeat: WEEKLY })),
    )
    editTask("10-15", "Read two pages")
    const opened = on("10-15")
    const undo = await elsewhere(() => remove("this", "10-15"))
    await close(opened)
    expect(isTold()).toBe(true)
    await close(on("10-22"))
    expect(saved()).toEqual([])
    expect(await canDelete(on("10-22"))).toBe(true)
    await elsewhere(() => write(undo))
    await close(on("10-15"))
    expect(saved()).toEqual(["10-15 Basket: Read"])
  })

  it("makes it again when only the task was removed", async () => {
    const { on, tasksOn, edit: editTask, close } = screen
    await storeOnce()
    await addTasks("10-15", "Read")
    editTask("10-15", "Read two pages")
    const { id } = tasksOn("10-15")[0]!
    await elsewhere(() => write(removeTask(id)))
    await close(on("10-15"))
    expect(saved()).toEqual(["10-15 Basket: Read two pages"])
  })
})

describeBoth("a new task, on one device alone", () => {
  /** An edit of this screen, as the form and the question save it. */
  const editHere = async (
    day: string,
    editOf: Parameters<typeof edit>[2],
    answer: SeriesAnswer,
  ) => {
    const request = await requestOn(write, day, editOf)
    const asked = await ask(write, request)
    await act(async () => {
      const done = await workspaceActions.editSeries(request, asked, answer)
      if (done?.status !== "saved") throw new Error("Not saved")
      undoLast = done.undo
    })
    await settle()
  }
  let undoLast: () => Promise<boolean>
  const undoHere = async () => {
    await act(async () => {
      expect(await undoLast()).toBe(true)
    })
    await settle()
  }

  it("goes with its own date, typed between two edits of the same one", async () => {
    const { on, type, editing, close } = screen
    await storeWeekly()
    await editHere("10-29", moveBy(1), "this")
    type("10-30", "Shoes")
    const opened = on("10-30")
    await editHere("10-30", moveBy(1), "this")
    editing.follow(opened, on("10-31"))
    await close(on("10-31"))
    expect(saved()).toEqual(["10-31 Basket: Shoes"])
  })

  it("stays on its own date, typed between two edits of another one", async () => {
    const { type, closeAll } = screen
    await storeWeekly()
    await editHere("10-15", rename, "this")
    type("10-29", "Shoes")
    await editHere("10-15", moveBy(1), "this")
    await closeAll()
    expect(saved()).toEqual(["10-29 Basket: Shoes"])
  })

  // After a move by a week, another date shows on the day of the first one.
  it.each([
    { typedOn: "11-05", savedOn: "10-29" },
    { typedOn: "10-29", savedOn: "10-29" },
    { typedOn: "11-12", savedOn: "11-12" },
  ])(
    "typed on $typedOn between an edit and its undo, is saved on $savedOn",
    async ({ typedOn, savedOn }) => {
      const { on, type, close, days } = screen
      await storeWeekly()
      await editHere("10-29", moveBy(7), "all")
      expect(days()).not.toContain("10-15")
      const opened = on(typedOn)
      type(typedOn, "Shoes")
      await undoHere()
      expect(days()).toContain("10-15")
      // The page that is left, whatever its field shows since.
      await close(opened)
      expect(saved()).toEqual([`${savedOn} Basket: Shoes`])
    },
  )

  it("is saved with the one before, which gave the date its own event", async () => {
    const { on, type, editing, close } = screen
    await storeWeekly()
    const opened = on("10-29")
    type("10-29", "First")
    await act(async () => {
      const adding = editing.add(opened)
      editing.typeNew(opened, "Second")
      await adding
    })
    await settle()
    editing.follow(opened, on("10-29"))
    await close(on("10-29"))
    expect(saved()).toEqual(["10-29 Basket: First", "10-29 Basket: Second"])
    expect(isTold()).toBe(false)
  })

  it("is saved with the one before, both submitted before the screen knows", async () => {
    const { on, type, editing } = screen
    await storeWeekly()
    const opened = on("10-29")
    type("10-29", "First")
    await act(async () => {
      const adding = editing.add(opened)
      editing.typeNew(opened, "Second")
      await Promise.all([adding, editing.add(opened)])
    })
    await settle()
    expect(saved()).toEqual(["10-29 Basket: First", "10-29 Basket: Second"])
    expect(isTold()).toBe(false)
  })

  // On the first date, the following ones are all of them.
  const moves = [
    { answer: "this", day: "10-15", moved: "10-16" },
    { answer: "all", day: "10-15", moved: "10-16" },
    { answer: "this", day: "10-29", moved: "10-30" },
    { answer: "following", day: "10-29", moved: "10-30" },
    { answer: "all", day: "10-29", moved: "10-30" },
  ] as const
  const withAndWithout = moves.flatMap((move) => [
    { ...move, tasks: ["Ball"] },
    { ...move, tasks: [] },
  ])
  it.each(withAndWithout)(
    "goes with the date of $day that it moves ($answer, tasks: $tasks)",
    async ({ answer, day, moved, tasks }) => {
      const { on, type, editing, close } = screen
      await storeWeekly()
      // A task gives the date an event of its own.
      await addTasks(day, ...tasks)
      type(day, "Shoes")
      const opened = on(day)
      await editHere(day, moveBy(1), answer)
      editing.follow(opened, on(moved))
      await close(on(moved))
      expect(saved()).toEqual(
        [...tasks, "Shoes"].map((text) => `${moved} Basket: ${text}`),
      )
      expect(isTold()).toBe(false)
    },
  )

  it("goes with an event that shows once and moves", async () => {
    const { on, type, editing, close, shown } = screen
    await storeOnce()
    type("10-15", "Shoes")
    const opened = on("10-15")
    await act(async () => {
      await workspaceActions.changePersonalEvent(BASKET.id, {
        time: {
          startsAt: new Date("2026-10-16T16:30:00.000Z"),
          endsAt: new Date("2026-10-16T18:00:00.000Z"),
        },
      })
    })
    await settle()
    const moved = on("10-16")
    editing.follow(opened, moved)
    expect(shown()).toEqual(["10-16"])
    await close(on("10-16"))
    expect(saved()).toEqual(["10-16 Basket: Shoes"])
  })
})

describeBoth("a new task of an event that shows once", () => {
  it("stays with it when it starts to repeat", async () => {
    const { on, type, close, shown, closeAll, editing } = screen
    await storeOnce()
    type("10-15", "Shoes")
    const opened = on("10-15")
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", BASKET.id, { repeat: WEEKLY })),
    )
    // Its dates have names now, and only the details that are open know which one it was.
    await closeAll()
    expect(shown()).toEqual([])
    expect(saved()).toEqual([])
    editing.follow(opened, on("10-15"))
    expect(shown()).toEqual(["10-15"])
    await close(on("10-15"))
    expect(saved()).toEqual(["10-15 Basket: Shoes"])
  })
})
