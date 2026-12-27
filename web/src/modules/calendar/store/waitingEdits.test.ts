import "fake-indexeddb/auto"
import {
  type AskedQuestion,
  type EventFormValues,
  pickIn,
  type SeriesEdit,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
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
  BASKETS,
  deletion,
  linesOf,
  moveBy,
  rename,
  requestOn,
  THURSDAYS,
  type Write,
} from "../../sync/testing/seriesElsewhere"
import { seenDateOf } from "../business/personalEvents"
import { openElsewhere, OTHER_PLACES } from "../testing/elsewhere"
import { dateOn } from "../testing/seriesScreen"
import { BASKET } from "../testing/weeklySeries"
import { useWorkspaceStore, workspaceActions } from "./calendarStore"
import { seriesContentOf } from "./seriesEdits"

// The student is faster than the storage: an edit is asked for while the one before it is
// still being written, from a screen that shows what was there before both.

const [EVENT] = BASKETS.events
const { repeat: WEEKLY, ...ONCE } = EVENT!
const state = () => useWorkspaceStore.getState()
const lines = () => linesOf(seriesContentOf(state()))
const line = (day: string) => lines().filter((one) => one.startsWith(day))
const { addTask, askSeries, editSeries, removePersonalEvent } = workspaceActions

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(OTHER_PLACES)("an edit that waits, %s", (_name, open) => {
  let write: Write
  let settle: () => Promise<void>
  const show = async (content: typeof BASKETS) => {
    await write(storeContent(content))
    await settle()
  }
  beforeEach(async () => {
    vi.setSystemTime(new Date("2026-10-12T08:00:00Z"))
    const reported = vi.spyOn(console, "error").mockReturnValue()
    ;({ write, settle } = await openElsewhere(open))
    return () => {
      reported.mockRestore()
      vi.useRealTimers()
    }
  })
  /** What the question over a date needs, before anything is written. */
  const questionOn = async (
    day: string,
    editOf: (opened: EventFormValues) => SeriesEdit,
  ): Promise<[SeriesRequest, AskedQuestion]> => {
    const request = await requestOn(write, day, editOf)
    return [request, await ask(write, request)]
  }
  const isAllSaved = () => expect(state().failure).toBeNull()

  it("adds each task to the date that the first one made an event of its own", async () => {
    await show({
      ...BASKETS,
      tasks: [
        {
          id: "old",
          text: "Older",
          owner: { personalEvent: BASKET.id },
          position: "a",
          done: false,
        },
      ],
    })
    const date = dateOn("2026-10-15")
    await Promise.all([
      addTask(date, "Shoes"),
      addTask(date, "Socks"),
      workspaceActions.setTaskDone("old", true),
      // Typed there, and left when the details closed.
      addTask(date, "Water", seenDateOf(BASKET.id, date)),
    ])
    await settle()
    isAllSaved()
    expect(line("10-15")).toHaveLength(1)
    const [first] = line("10-15")
    for (const text of ["Older", "Shoes", "Socks", "Water"])
      expect(first).toContain(text)
    expect(state().tasks.find(({ id }) => id === "old")?.done).toBe(true)
  })

  it.each([
    { answer: "this", moved: "10-30" },
    { answer: "following", moved: "10-30" },
    { answer: "all", moved: "10-30" },
  ] as const)(
    "adds a task to the date that was just moved ($answer)",
    async ({ answer, moved }) => {
      await show(BASKETS)
      const date = dateOn("2026-10-29")
      const moving = await questionOn("10-29", moveBy(1))
      await Promise.all([editSeries(...moving, answer), addTask(date, "Shoes")])
      await settle()
      isAllSaved()
      expect(line(moved)).toEqual([`${moved} Basket Shoes`])
    },
  )

  it("does not add it to the date that takes the place of the moved one", async () => {
    await show(BASKETS)
    const date = dateOn("2026-10-29")
    const moving = await questionOn("10-29", moveBy(7))
    await Promise.all([editSeries(...moving, "all"), addTask(date, "Shoes")])
    await settle()
    isAllSaved()
    expect(line("10-29")).toEqual(["10-29 Basket"])
    expect(line("11-05")).toEqual(["11-05 Basket Shoes"])
  })

  it("does not add it where the one before put a date, for another date", async () => {
    await show(BASKETS)
    const [opened, other] = [dateOn("2026-10-29"), dateOn("2026-11-05")]
    const moving = await questionOn("10-29", moveBy(7))
    await Promise.all([
      editSeries(...moving, "this"),
      addTask(opened, "Shoes"),
      addTask(other, "Water"),
    ])
    await settle()
    isAllSaved()
    expect(line("11-05").toSorted()).toEqual([
      "11-05 Basket Shoes",
      "11-05 Basket Water",
    ])
  })

  it("adds nothing to a date that was just deleted", async () => {
    await show(BASKETS)
    const date = dateOn("2026-10-29")
    const deleting = await questionOn("10-29", deletion)
    const [, added] = await Promise.all([
      editSeries(...deleting, "this"),
      addTask(date, "Shoes"),
    ])
    await settle()
    expect(added).toBeNull()
    expect(state().failure).toEqual({ reason: "eventChanged" })
    expect(state().tasks).toEqual([])
    expect(line("10-29")).toEqual([])
  })

  it.each([
    { name: "deletes", editOf: deletion, after: [] },
    { name: "changes", editOf: rename, after: ["10-29 Handball Shoes"] },
  ])(
    "$name the date that a task just made an event of its own",
    async ({ editOf, after }) => {
      await show(BASKETS)
      const date = dateOn("2026-10-29")
      const request = await requestOn(write, "10-29", editOf)
      const [, asked] = await Promise.all([
        addTask(date, "Shoes"),
        askSeries(request),
      ])
      // The answer is about the date that the question was asked for.
      const done = await editSeries(request, asked!.value!, "this")
      expect(done?.status).toBe("saved")
      await settle()
      isAllSaved()
      expect(line("10-29")).toEqual(after)
    },
  )

  it("saves without a question what is left of a series, once it has a task", async () => {
    await show({
      ...BASKETS,
      events: [{ ...ONCE, repeat: { ...WEEKLY!, until: "2026-10-15" } }],
    })
    const date = dateOn("2026-10-15")
    const request = await requestOn(write, "10-15", rename)
    const [, asked] = await Promise.all([
      addTask(date, "Shoes"),
      askSeries(request),
    ])
    const { question } = asked!.value!
    expect(question.ask).toBe("nothing")
    const done = await editSeries(request, asked!.value!, pickIn(question))
    expect(done?.status).toBe("saved")
    await settle()
    expect(lines()).toEqual(["10-15 Handball Shoes"])
  })

  it("deletes an event that shows once where it was just moved", async () => {
    await show({ ...BASKETS, events: [ONCE] })
    const date = dateOn("2026-10-15")
    const [, removed] = await Promise.all([
      workspaceActions.changePersonalEvent(BASKET.id, {
        time: {
          startsAt: new Date("2026-10-16T16:30:00.000Z"),
          endsAt: new Date("2026-10-16T18:00:00.000Z"),
        },
      }),
      removePersonalEvent(BASKET.id, {
        shownAt: new Date(date.start),
        tasks: [],
      }),
    ])
    await settle()
    isAllSaved()
    expect(removed?.value).toBe(true)
    expect(lines()).toEqual([])
  })

  it("makes a task again on its date that was just moved", async () => {
    await show({ ...BASKETS, events: [ONCE] })
    const date = dateOn("2026-10-15")
    await addTask(date, "Ball")
    await settle()
    const [row] = state().tasks
    const task = { ...row!, owner: { personalEvent: BASKET.id } }
    const on = seenDateOf(BASKET.id, date)
    const [, , saved] = await Promise.all([
      workspaceActions.changePersonalEvent(BASKET.id, {
        time: {
          startsAt: new Date("2026-10-17T16:30:00.000Z"),
          endsAt: new Date("2026-10-17T18:00:00.000Z"),
        },
      }),
      workspaceActions.removeTask(task.id),
      workspaceActions.saveTaskText(task, "Big ball", "again", on),
    ])
    await settle()
    isAllSaved()
    expect(saved?.value).toBe(true)
    expect(lines()).toEqual(["10-17 Basket Big ball"])
  })

  it("is written after one that could not be", async () => {
    await show(BASKETS)
    const date = dateOn("2026-10-29")
    const [refused, added] = await Promise.all([
      removePersonalEvent(BASKET.id, {
        shownAt: new Date("2026-12-01"),
        tasks: [],
      }),
      addTask(date, "Shoes"),
    ])
    await settle()
    expect(refused).toBeNull()
    expect(added?.value).toBe(true)
    expect(lines()).toHaveLength(THURSDAYS.length)
    expect(line("10-29")).toEqual(["10-29 Basket Shoes"])
  })
})
