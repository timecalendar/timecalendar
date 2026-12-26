import "fake-indexeddb/auto"
import { act, renderHook } from "@testing-library/react"
import type {
  EventFormValues,
  SeenDate,
  SeriesContent,
  SeriesEdit,
} from "@timecalendar/client-core/events"
import { useEffect, useRef } from "react"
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
  edit,
  moveBy,
  deletion,
  rename,
  requestOn,
  type Write,
} from "../../sync/testing/seriesElsewhere"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import { askSeries } from "../store/seriesEdits"
import { addTask } from "../store/taskEdits"
import { openElsewhere, OTHER_PLACES } from "../testing/elsewhere"
import { BASKET, DENTIST } from "../testing/weeklySeries"
import { datesInRange } from "./eventDates"
import { useEventSelection } from "./useEventSelection"
import { useTaskEditing } from "./useTaskEditing"
import { useWorkspaceEvents } from "./useWorkspaceEvents"

// The details of an event stay open, with a text that is typed in its tasks, while its
// series starts, moves or stops: here, in another tab, or on another device.

const RANGE = { start: new Date("2026-10-01"), end: new Date("2026-12-31") }
const HOUR_MS = 60 * 60 * 1000
const [WEEKLY] = BASKETS.events
/** 22 October, before it repeated. */
const THURSDAY: SeriesContent = {
  ...BASKETS,
  events: [
    {
      ...WEEKLY!,
      time: {
        startsAt: new Date("2026-10-22T16:30:00Z"),
        endsAt: new Date("2026-10-22T18:00:00Z"),
      },
      repeat: null,
    },
  ],
}
/** At 00:30 in Paris: 25 October has 25 hours, and two dates of a series in UTC. */
const DAILY: SeriesContent = {
  ...BASKETS,
  events: [
    {
      ...WEEKLY!,
      time: {
        startsAt: new Date("2026-10-24T22:30:00Z"),
        endsAt: new Date("2026-10-24T22:45:00Z"),
      },
      repeat: {
        ...WEEKLY!.repeat,
        from: "2026-10-24",
        unit: "day",
        zone: "UTC",
      },
    },
  ],
}

let write: Write
let settle: () => Promise<void>
let elsewhere: Awaited<ReturnType<typeof openElsewhere>>["elsewhere"]
const goTo = () => {}

/** The timetable and the details, as the page puts them together. */
const show = () => {
  const { result } = renderHook(() => {
    const editing = useTaskEditing()
    const { events } = useWorkspaceEvents(editing.edited)
    const selection = useEventSelection(events, goTo)
    const { selectedEvent } = selection
    const shown = useRef(selectedEvent)
    useEffect(() => {
      const from = shown.current
      if (from && selectedEvent && from !== selectedEvent)
        editing.follow(from, selectedEvent)
      shown.current = selectedEvent
    }, [editing, selectedEvent])
    return { editing, events, selection }
  })
  const selected = () => result.current.selection.selectedEvent!
  return {
    openOn: (start: string) => {
      const date = datesInRange(result.current.events, RANGE).find((one) =>
        one.start.startsWith(start),
      )
      if (!date) throw new Error(`No date at ${start}`)
      act(() => result.current.selection.openEvent(date))
    },
    titlesOn: (day: string) =>
      datesInRange(result.current.events, RANGE)
        .filter(({ start }) => start.startsWith(day))
        .map(({ title }) => title),
    isGone: () => result.current.selection.isGone,
    /** An edit of this page, and its undo. */
    follow: (next: SeenDate | null, from: SeenDate) => {
      if (next) result.current.editing.carry(from, next)
      result.current.selection.follow(next)
    },
    goBack: (from: SeenDate, to: SeenDate) => {
      result.current.editing.carry(from, to)
      result.current.selection.goBack(from, to)
    },
    /** Where the details are. */
    place: () => `${selected().start.slice(5, 16)} ${selected().title}`,
    type: (text: string) => result.current.editing.typeNew(selected(), text),
    typed: () => result.current.editing.newTextOf(selected()),
    leave: async () => {
      await act(async () => {
        await result.current.editing.leave(selected())
      })
      await settle()
    },
    selected,
  }
}

/** The day and the event of each task, with its text. */
const saved = () => {
  const { tasks, personalEvents } = useWorkspaceStore.getState()
  return tasks
    .map(({ owner, text }) => {
      const event = personalEvents.find(({ id }) => id === owner)
      return `${event?.time.start.slice(5, 10)} ${event?.title}: ${text}`
    })
    .toSorted()
}
const isTold = () => useWorkspaceStore.getState().failure !== null

/** "Jamais", with other hours in the same form. */
const stopAt =
  (hours: number) =>
  (opened: EventFormValues): SeriesEdit => {
    const move = (time: Date) => new Date(time.getTime() + hours * HOUR_MS)
    const { startsAt, endsAt } = opened
    const saved = { ...opened, startsAt: move(startsAt), endsAt: move(endsAt) }
    return { do: "change", form: { opened, saved }, repeat: null }
  }

/** Another place gives the event of 22 October a rule. */
const repeatIt = () =>
  write((tx) =>
    tx.set("personalEvents", BASKET.id, {
      repeat: { ...BASKET.repeat, from: "2026-10-22", until: "2026-11-12" },
    }),
  )
/** "Jamais" on its first date, with the same hours. */
const stopElsewhere = () =>
  write((tx) => tx.set("personalEvents", BASKET.id, { repeat: null }))

/** Another device made the first series longer than the parts after it. */
const goOnElsewhere = () =>
  write(async (tx) => {
    const { repeat } = (await tx.all("personalEvents")).find(
      ({ id }) => id === BASKET.id,
    )!
    await tx.set("personalEvents", BASKET.id, {
      repeat: { ...repeat!, until: "2026-12-17" },
    })
  })

const store = (content: SeriesContent) =>
  elsewhere(() => write(storeContent(content)))

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(OTHER_PLACES)("the open details, %s", (_name, open) => {
  let screen: ReturnType<typeof show>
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

  it("follow the date, and save no text of another day by itself", async () => {
    await store(THURSDAY)
    screen.openOn("2026-10-22")
    screen.type("Shoes")
    await elsewhere(repeatIt)
    expect(screen.place()).toBe("10-22T16:30 Basket")
    const target = { ...screen.selected() }
    await elsewhere(() => write(addTask(target, "Ball")))
    await elsewhere(() => edit(write, "10-29", moveBy(7), "all"))
    expect(screen.place()).toBe("10-29T17:30 Basket")
    expect(screen.isGone()).toBe(false)
    await screen.leave()
    expect(saved()).toEqual(["10-29 Basket: Ball"])
    expect(isTold()).toBe(true)
    expect(screen.typed()).toBe("Shoes")
  })

  it.each([
    ["2026-10-15", 0, "10-15T16:30 Basket"],
    ["2026-10-29", 0, "10-29T17:30 Basket"],
    ["2026-10-15", 3, "10-15T19:30 Basket"],
    ["2026-10-29", 3, "10-29T20:30 Basket"],
  ])(
    "stay on %s when the student stops it here, %s hours later, and after the undo",
    async (day, hours, place) => {
      await store(BASKETS)
      screen.openOn(day)
      const before = screen.place()
      screen.type("Shoes")
      const request = await requestOn(write, day.slice(5), stopAt(hours))
      const asked = await ask(write, request)
      const undo = await act(async () => {
        const result = await workspaceActions.editSeries(
          request,
          asked,
          "following",
        )
        if (result?.status !== "saved") throw new Error("Not saved")
        screen.follow(result.shown, request)
        return result.undo
      })
      await settle()
      expect(screen.place()).toBe(place)
      expect(screen.selected().repeat).toBeUndefined()
      expect(screen.isGone()).toBe(false)

      await act(async () => {
        await undo()
      })
      await settle()
      expect(screen.place()).toBe(before)
      expect(screen.isGone()).toBe(false)
      await screen.leave()
      expect(saved()).toEqual([`${day.slice(5)} Basket: Shoes`])
    },
  )

  // "Never" gives another day to the first date, and that day had a date of its own.
  const NEXT_DAY = { hours: 24, rule: { unit: "day", until: "2026-10-20" } }
  const NEXT_WEEK = { hours: 7 * 24, rule: {} }
  it.each([
    ["every day", NEXT_DAY, false],
    ["every day, and a sync comes first", NEXT_DAY, true],
    ["every week", NEXT_WEEK, false],
    ["every week, and a sync comes first", NEXT_WEEK, true],
  ] as const)(
    "go back to the first date with the undo here, %s",
    async (_what, { hours, rule }, isSynced) => {
      const [event] = BASKETS.events
      const repeat = { ...event!.repeat, ...rule }
      await store({ ...BASKETS, events: [{ ...event!, repeat }] })
      screen.openOn("2026-10-15")
      screen.type("Water")
      const request = await requestOn(write, "10-15", stopAt(hours))
      const asked = await ask(write, request)
      const result = await act(() =>
        workspaceActions.editSeries(request, asked, "following"),
      )
      if (result?.status !== "saved") throw new Error("Not saved")
      act(() => screen.follow(result.shown, request))
      await settle()
      expect(screen.place()).not.toMatch(/^10-15/)

      expect(await act(() => result.undo())).toBe(true)
      if (isSynced)
        await elsewhere(() => write((tx) => tx.add("personalEvents", DENTIST)))
      act(() => screen.goBack(result.shown!, request))
      await settle()
      expect(screen.place()).toBe("10-15T16:30 Basket")
      expect(screen.isGone()).toBe(false)
      await screen.leave()
      expect(saved()).toEqual(["10-15 Basket: Water"])
    },
  )

  it("are gone once their part is stopped, although the first one goes on", async () => {
    await store(BASKETS)
    await elsewhere(() => edit(write, "10-22", rename, "following"))
    screen.openOn("2026-10-29")
    screen.type("Shoes")
    const removal = await requestOn(write, "10-29", deletion)
    await elsewhere(async () => {
      await edit(write, "10-22", stopAt(0), "following")
      await goOnElsewhere()
    })
    // The first series has a date on that day: it is another event.
    expect(screen.titlesOn("2026-10-29")).toEqual(["Basket"])
    expect(screen.isGone()).toBe(true)
    await screen.leave()
    expect(saved()).toEqual([])
    expect(isTold()).toBe(true)
    // An answer that was asked before is for nothing any more.
    expect((await write(askSeries(removal))).value).toBeNull()
  })

  it.each([
    ["it is the date that is left", "2026-10-24T22:30"],
    ["another date of the same day is left", "2026-10-25T22:30"],
  ])("are gone when it is stopped elsewhere and %s", async (_what, start) => {
    await store(DAILY)
    screen.openOn(start)
    screen.type("Shoes")
    await elsewhere(stopElsewhere)
    expect(screen.isGone()).toBe(true)
    await screen.leave()
    expect(isTold()).toBe(true)
    expect(saved()).toEqual([])
    expect(screen.typed()).toBe("Shoes")
  })
})
