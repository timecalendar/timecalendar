import type { Day, EventFields } from "@timecalendar/client-core/events"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { AccountRows } from "../../sync/store/accountRows"
import { createAccountStore } from "../../sync/store/accountStore"
import { join } from "../../sync/testing/memory"
import { datesInRange } from "../business/eventDates"
import { buildTaskList, type TaskList } from "../business/taskList"
import { countTasksLeftBy } from "../business/tasks"
import { useWorkspaceEvents } from "../business/useWorkspaceEvents"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
  storeSeries,
} from "../testing/weeklySeries"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
  readEvents,
} from "../testing/workspace"
import type { CalendarEventData } from "../types"
import { useWorkspaceStore, workspaceActions } from "./calendarStore"
import * as taskEdits from "./taskEdits"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import type { PersonalEventRow, TaskRow } from "./workspaceRows"
import { type WorkspaceWork, writeWorkspace } from "./workspaceWriter"

const NOW = new Date("2026-12-14T00:00:00.000Z")
const algo = makeEventData({ uid: "algo-1", title: "Algo TD" })
const maths = makeEventData({ uid: "maths-1", title: "Maths" })
/** The school gives the class another time. */
const moved = {
  ...algo,
  start: "2026-12-14T13:30:00.000Z",
  end: "2026-12-14T15:30:00.000Z",
}
const eventFields: EventFields = {
  title: "Dentiste",
  color: "#E91E63",
  time: {
    startsAt: new Date("2026-12-16T08:30:00.000Z"),
    endsAt: new Date("2026-12-16T09:00:00.000Z"),
  },
  location: null,
  description: null,
}

/** The storage of an account that was joined in this browser. */
const openAccountBackend = async (): Promise<WorkspaceBackend> => {
  const { workspace, storage, begin } = createAccountStore(
    createMemoryBackend<AccountRows>(),
    { keeps: "nothing", queueEdit },
  )
  await begin(new Map())
  await join(storage)
  const account = { leavesNoTrace: true, check: () => {} }
  return { ...workspace, account }
}

let backend: WorkspaceBackend
let refreshes = 0
/** Gives each calendar its timetable, as a refresh does. */
const refresh = async (feeds: Record<string, CalendarEventData[]>) => {
  refreshes += 1
  await workspaceActions.applySyncResults(
    Object.entries(feeds).map(([token, events]) =>
      makeSynced(token, token, events),
    ),
    new Date(Date.UTC(2026, 0, 1, 0, refreshes)).toISOString(),
  )
}
const inOtherTab = <R>(work: WorkspaceWork<R>) => writeWorkspace(backend, work)
const open = async (opened?: WorkspaceBackend) => {
  backend = await openTestWorkspace(opened)
  await workspaceActions.addCalendar({ token: "a", name: "A" })
  await refresh({ a: [algo, maths] })
}

const savedRows = () => backend.transaction((tables) => tables.all("tasks"))
const classOf = (uid: string) => {
  const event = readEvents().find((candidate) => candidate.uid === uid)
  if (!event) throw new Error(`No class ${uid}`)
  return event
}
const workspace = () => renderHook(() => useWorkspaceEvents()).result.current
/** The page of the tasks, and its groups as "title start: texts". */
const readPage = () => {
  const { taskEvents, tasks } = workspace()
  const page = buildTaskList(taskEvents, tasks, NOW)
  const textsOf = (own: readonly { text: string }[]) =>
    own.map(({ text }) => text)
  const describeAll = (groups: TaskList["upcoming"]) =>
    groups.map(({ title, start, event, tasks: own }) => ({
      title,
      start,
      isOpenable: event !== null,
      tasks: textsOf(own),
    }))
  return {
    dated: [...describeAll(page.upcoming), ...describeAll(page.past)],
    withoutClass: textsOf(page.withoutClass),
  }
}
const countOnPage = () => {
  const { dated, withoutClass } = readPage()
  return dated.reduce(
    (sum, { tasks }) => sum + tasks.length,
    withoutClass.length,
  )
}
const add = async (
  target: Parameters<typeof workspaceActions.addTask>[0],
  ...texts: string[]
) => {
  for (const text of texts)
    expect((await workspaceActions.addTask(target, text))?.value).toBe(true)
}
const addEvent = async () => {
  const saved = await workspaceActions.addPersonalEvent(eventFields)
  if (!saved) throw new Error("Not saved")
  return saved.value
}
/** An event as the timetable shows it. */
const personalEvent = (id: string) => {
  const event = workspace().events.once.find(
    ({ personalId }) => personalId === id,
  )
  if (!event) throw new Error(`No event ${id}`)
  return event
}
const textsOf = (target: Parameters<typeof workspaceActions.addTask>[0]) =>
  workspace()
    .tasks.tasksOf(target)
    .map(({ text }) => text)
const idOf = (text: string) => {
  const task = useWorkspaceStore
    .getState()
    .tasks.find((row) => row.text === text)
  if (!task) throw new Error(`No task ${text}`)
  return task.id
}

beforeEach(async () => {
  vi.spyOn(console, "error").mockReturnValue()
  await open()
})

describe("the page and the browser hold the same tasks", () => {
  const start = algo.start
  const group = (title: string, tasks: string[], at = start) => ({
    title,
    start: at,
    isOpenable: true,
    tasks,
  })
  const maths1 = group("Maths", ["Exercice 4"])

  it.each<{
    name: string
    change: () => Promise<unknown>
    dated: object[]
    withoutClass?: string[]
  }>([
    {
      name: "a class that did not change",
      change: () => refresh({ a: [algo, maths] }),
      dated: [group("Algo TD", ["Lire", "Rendre le TP"]), maths1],
    },
    {
      name: "a class at another time",
      change: () => refresh({ a: [moved, maths] }),
      dated: [
        maths1,
        group("Algo TD", ["Lire", "Rendre le TP"], "2026-12-14T13:30:00.000Z"),
      ],
    },
    {
      name: "a class under another id",
      change: () => refresh({ a: [{ ...algo, uid: "algo-new" }, maths] }),
      dated: [group("Algo TD", ["Lire", "Rendre le TP"]), maths1],
    },
    {
      name: "a class that disappeared",
      change: () => refresh({ a: [maths] }),
      dated: [maths1],
      withoutClass: ["Lire", "Rendre le TP"],
    },
    {
      name: "a class that came back",
      change: async () => {
        await refresh({ a: [maths] })
        await refresh({ a: [algo, maths] })
      },
      dated: [group("Algo TD", ["Lire", "Rendre le TP"]), maths1],
    },
    {
      name: "a class that cannot be told from another one",
      change: () =>
        refresh({
          a: [
            { ...algo, uid: "algo-new", location: "B1" },
            { ...algo, uid: "algo-other", location: "B2" },
            maths,
          ],
        }),
      dated: [maths1],
      withoutClass: ["Lire", "Rendre le TP"],
    },
    {
      name: "a hidden class",
      change: () => workspaceActions.hideClass(classOf("algo-1"), "occurrence"),
      dated: [group("Algo TD", ["Lire", "Rendre le TP"]), maths1],
    },
    {
      name: "a calendar switched off",
      change: () => {
        const [calendar] = useWorkspaceStore.getState().calendars
        return workspaceActions.toggleCalendar(calendar!.id)
      },
      dated: [group("Algo TD", ["Lire", "Rendre le TP"]), maths1],
    },
    {
      name: "a calendar that was removed",
      change: () => {
        const [calendar] = useWorkspaceStore.getState().calendars
        return workspaceActions.removeCalendar(calendar!.id)
      },
      dated: [],
      withoutClass: ["Lire", "Rendre le TP", "Exercice 4"],
    },
    {
      name: "a class that is gone while another calendar still loads",
      change: async () => {
        await refresh({ a: [maths] })
        await workspaceActions.addCalendar({ token: "b", name: "B" })
      },
      dated: [
        maths1,
        {
          ...group("Algo TD", ["Lire", "Rendre le TP"], "2026-12-14T08:30:00Z"),
          isOpenable: false,
        },
      ],
    },
  ])("$name", async ({ change, dated, withoutClass = [] }) => {
    await add(classOf("algo-1"), "Lire", "Rendre le TP")
    await add(classOf("maths-1"), "Exercice 4")
    const before = await savedRows()
    await change()

    const page = readPage()
    expect(page.dated).toHaveLength(dated.length)
    expect(page.dated).toEqual(expect.arrayContaining(dated))
    expect([...page.withoutClass].sort()).toEqual([...withoutClass].sort())
    expect(countOnPage()).toBe(3)
    // The copy of the class is never written again.
    expect(await savedRows()).toEqual(before)
  })

  it("with an owner that this browser does not know", async () => {
    const task: TaskRow = {
      id: "from-a-phone",
      owner: { classId: "algo-1" },
      text: "Lire",
      done: false,
      position: "",
    }
    await inOtherTab((tx) => tx.add("tasks", task))
    await inOtherTab((tx) =>
      tx.add("tasks", { ...task, id: "lost", owner: "no-event", text: "TP" }),
    )
    expect(readPage()).toEqual({ dated: [], withoutClass: ["Lire", "TP"] })
    const attached = await workspaceActions.attachTask(
      "from-a-phone",
      classOf("algo-1"),
    )
    expect(textsOf(classOf("algo-1"))).toEqual(["Lire"])
    const owners = (await savedRows()).map(({ owner }) => owner)
    expect(owners).toEqual([
      expect.not.objectContaining({ classId: "algo-1" }),
      "no-event",
    ])
    await attached?.undo()
    expect((await savedRows())[0]).toEqual(task)
  })

  it("and the removal of a calendar says how many it leaves", async () => {
    await add(classOf("algo-1"), "Lire", "Rendre le TP")
    await add(personalEvent(await addEvent()), "Radio")
    const { calendars, eventCache, personalEvents, tasks } =
      useWorkspaceStore.getState()
    const leftBy = (id: string) =>
      countTasksLeftBy(id, tasks, calendars, eventCache, personalEvents)
    expect(leftBy(calendars[0]!.id)).toBe(2)
    expect(leftBy("another")).toBe(0)
  })
})

describe("the tasks of a class", () => {
  it("are added at the end, moved one place, and moved back", async () => {
    await add(classOf("algo-1"), "Un", "Deux", " Trois ")
    expect(textsOf(classOf("algo-1"))).toEqual(["Un", "Deux", "Trois"])
    const before = await savedRows()

    const up = await workspaceActions.moveTask(
      classOf("algo-1"),
      idOf("Trois"),
      "up",
    )
    expect(textsOf(classOf("algo-1"))).toEqual(["Un", "Trois", "Deux"])
    // Two tabs that move two tasks both keep their move.
    const after = await savedRows()
    expect(after.filter((row, index) => row !== before[index])).toHaveLength(1)

    await up?.undo()
    expect(textsOf(classOf("algo-1"))).toEqual(["Un", "Deux", "Trois"])
  })

  it("keep the changes of two tabs", async () => {
    await add(classOf("algo-1"), "Un", "Deux", "Trois")
    const [first, last] = [idOf("Un"), idOf("Trois")]
    const target = classOf("algo-1")
    await inOtherTab(taskEdits.moveTask(target, last, "up"))
    await workspaceActions.setTaskDone(last, true)
    await inOtherTab(taskEdits.addTask(target, "Quatre"))
    await workspaceActions.moveTask(target, first, "down")
    expect(textsOf(target)).toEqual(["Trois", "Un", "Deux", "Quatre"])
    expect(
      workspace().events.once.map(({ taskCount }) => taskCount),
    ).toContainEqual({ done: 1, total: 4 })
  })

  it("take a text of any allowed length, and refuse the others", async () => {
    const target = classOf("algo-1")
    const longest = "é".repeat(2000)
    await add(target, longest)
    for (const text of ["", " \n", `${longest}é`])
      expect((await workspaceActions.addTask(target, text))?.value).toBe(false)
    const [task] = workspace().tasks.tasksOf(target)
    const changed = await workspaceActions.saveTaskText(task!, `${longest}é`)
    expect(changed?.value).toBe(false)
    expect((await savedRows()).map(({ text }) => text)).toEqual([longest])
  })

  it("come back with the text typed while another tab removed them", async () => {
    await add(classOf("algo-1"), "Lire")
    const [task] = workspace().tasks.tasksOf(classOf("algo-1"))
    await inOtherTab(taskEdits.removeTask(task!.id))
    const saved = await workspaceActions.saveTaskText(task!, "Lire les pages 2")
    expect(saved?.value).toBe(true)
    expect(textsOf(classOf("algo-1"))).toEqual(["Lire les pages 2"])
    // An account never takes a deleted id again.
    expect((await savedRows())[0]?.id).not.toBe(task!.id)
  })

  it("go to the class as it is now when the screen is older", async () => {
    const before = classOf("algo-1")
    await refresh({ a: [moved, maths] })
    await add(before, "Lire")
    expect((await savedRows())[0]?.owner).toMatchObject({
      start: "2026-12-14T13:30:00Z",
    })
    expect(textsOf(classOf("algo-1"))).toEqual(["Lire"])
  })
})

describe.each([
  ["without an account", undefined],
  ["with an account open", openAccountBackend],
])("%s", (_, openBackend) => {
  beforeEach(async () => {
    if (openBackend) await open(await openBackend())
  })

  it("an event goes with its tasks, and one undo brings all back", async () => {
    const id = await addEvent()
    await add(personalEvent(id), "Un", "Deux", "Trois")
    await add(classOf("algo-1"), "Lire")
    await workspaceActions.setTaskDone(idOf("Deux"), true)
    await workspaceActions.moveTask(personalEvent(id), idOf("Trois"), "up")

    const removed = await workspaceActions.removePersonalEvent(id)
    expect(removed?.value).toBe(true)
    expect((await savedRows()).map(({ text }) => text)).toEqual(["Lire"])

    await removed?.undo()
    const [event, ...others] = useWorkspaceStore.getState().personalEvents
    expect(others).toEqual([])
    // An account never takes a deleted id again.
    expect(event!.id === id).toBe(openBackend === undefined)
    const back = personalEvent(event!.id)
    expect(textsOf(back)).toEqual(["Un", "Trois", "Deux"])
    expect(back.taskCount).toEqual({ done: 1, total: 3 })
    const rows = await savedRows()
    expect(rows).toHaveLength(4)
    expect(rows.filter(({ owner }) => owner === event!.id)).toHaveLength(3)
    expect(countOnPage()).toBe(4)
  })

  it("a task keeps its class through every edit and its undo", async () => {
    await add(classOf("algo-1"), "Un", "Deux")
    const removed = await workspaceActions.removeTask(idOf("Un"))
    expect(textsOf(classOf("algo-1"))).toEqual(["Deux"])
    await removed?.undo()
    expect(textsOf(classOf("algo-1"))).toEqual(["Un", "Deux"])

    await refresh({ a: [maths] })
    expect(readPage().withoutClass).toEqual(["Un", "Deux"])
    const attached = await workspaceActions.attachTask(
      idOf("Un"),
      classOf("maths-1"),
    )
    expect(textsOf(classOf("maths-1"))).toEqual(["Un"])
    await attached?.undo()
    expect(readPage().withoutClass).toEqual(["Un", "Deux"])
    await refresh({ a: [algo, maths] })
    expect(textsOf(classOf("algo-1"))).toEqual(["Un", "Deux"])
  })
})

describe("a task typed for a date of an event that repeats", () => {
  /** A practice, by its day on the clock of the rule. */
  const practice = (day: Day, date = day) => ({
    ...algo,
    calendarId: "personal",
    personalId: BASKET.id,
    day,
    repeat: { rule: null, isOwn: false, isChanged: false },
    start: `${date}T17:30:00.000Z`,
    end: `${date}T19:00:00.000Z`,
  })
  const changedDates = () =>
    useWorkspaceStore
      .getState()
      .personalEvents.filter(({ id }) => id !== BASKET.id)
  const shownDates = () => {
    const { events } = workspace()
    const range = {
      start: new Date("2026-10-01"),
      end: new Date("2027-01-01"),
    }
    return datesInRange(events, range).filter(
      ({ personalId }) => personalId !== undefined,
    )
  }
  const dates = () => shownDates().map(({ start }) => start.slice(0, 10))

  it("gives this date an event of its own, and nothing else moves", async () => {
    await open()
    await storeSeries(backend, { rows: [BASKET] })
    const before = dates()
    const added = await workspaceActions.addTask(
      practice("2026-10-29"),
      "Balle",
    )
    expect(added?.value).toBe(true)
    const [own, ...others] = changedDates()
    expect(others).toEqual([])
    expect(own).toMatchObject({
      title: BASKET.title,
      repeat: null,
      partOf: { event: BASKET.id, day: "2026-10-29" },
      time: {
        start: "2026-10-29T17:30:00.000Z",
        end: "2026-10-29T19:00:00.000Z",
      },
    })
    expect(await savedRows()).toMatchObject([{ owner: own!.id, text: "Balle" }])
    expect(dates()).toEqual(before)

    // The next one goes to the event that the first one moved the screen to.
    const { to } = useWorkspaceStore.getState().moves.at(-1)!
    expect(to?.event).toBe(own!.id)
    const next = shownDates().find(({ personalId }) => personalId === own!.id)!
    await workspaceActions.addTask(next, "Gourde")
    expect(changedDates()).toHaveLength(1)
    expect((await savedRows()).map(({ owner }) => owner)).toEqual([
      own!.id,
      own!.id,
    ])
  })

  it("goes with its undo, and the date stays", async () => {
    await open()
    await storeSeries(backend, { rows: [BASKET] })
    const before = dates()
    const added = await workspaceActions.addTask(
      practice("2026-10-29"),
      "Balle",
    )
    await added?.undo()
    expect(await savedRows()).toEqual([])
    expect(dates()).toEqual(before)
    expect(useWorkspaceStore.getState().failure).toBeNull()
  })

  it("is not saved for a date that another tab removed", async () => {
    await open()
    await storeSeries(backend, {
      rows: [BASKET],
      marks: [hideDate("2026-10-29")],
    })
    const reported = vi.spyOn(console, "error").mockReturnValue()
    const added = await workspaceActions.addTask(
      practice("2026-10-29"),
      "Balle",
    )
    reported.mockRestore()
    expect(added).toBeNull()
    expect(useWorkspaceStore.getState().failure).toEqual({
      reason: "eventChanged",
    })
    expect(await savedRows()).toEqual([])
    expect(changedDates()).toEqual([])
  })

  it("is not saved when another tab cut the series before it", async () => {
    await open()
    const until = "2026-10-22"
    const repeat = BASKET.repeat!
    const second: PersonalEventRow = {
      ...BASKET,
      id: "second",
      time: {
        start: "2026-10-29T17:30:00.000Z",
        end: "2026-10-29T19:00:00.000Z",
      },
      repeat: { ...repeat, from: "2026-10-29" },
      partOf: { event: BASKET.id, day: "2026-10-29" },
    }
    await storeSeries(backend, {
      rows: [{ ...BASKET, repeat: { ...repeat, until } }, second],
    })
    // The other part can be another event altogether, and nothing says so.
    const reported = vi.spyOn(console, "error").mockReturnValue()
    const added = await workspaceActions.addTask(
      practice("2026-11-12"),
      "Balle",
    )
    reported.mockRestore()
    expect(added).toBeNull()
    expect(await savedRows()).toEqual([])
  })

  it("goes to the date of the screen, once the event of the page repeats", async () => {
    await open()
    const { day: _, repeat: __, ...alone } = practice("2026-10-15")
    // The page still shows an event alone, on its first day.
    await storeSeries(backend, { rows: [BASKET] })
    const start = BASKET.time.start
    const added = await workspaceActions.addTask({ ...alone, start }, "Balle")
    expect(added?.value).toBe(true)
    expect(dates()).toHaveLength(10)
    expect(await savedRows()).toHaveLength(1)
  })

  it("is saved for a changed date, which has its own", async () => {
    await open()
    await storeSeries(backend, { rows: [BASKET, ON_FRIDAY] })
    const { id: personalId } = ON_FRIDAY
    const { day: _, repeat: __, ...target } = practice("2026-10-23")
    await workspaceActions.addTask({ ...target, personalId }, "Balle")
    expect(await savedRows()).toMatchObject([{ owner: ON_FRIDAY.id }])
    expect(changedDates()).toEqual([ON_FRIDAY])
  })
})
