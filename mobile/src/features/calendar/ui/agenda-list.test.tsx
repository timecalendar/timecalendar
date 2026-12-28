import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { router } from "expo-router"
import { cloneElement, createRef } from "react"
import {
  Alert,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  VirtualizedList,
} from "react-native"

import { haptics } from "@/design"
import type {
  CalendarEvent,
  TimedCalendarEventV1,
} from "@/features/calendar/data"
import { useHideActions } from "@/features/hidden-events/data"
import { usePersonalEventEdit } from "@/features/personal-events/edits/use-personal-event-edit"
import { usePlatform } from "@/test-support/platform"
import { dateKey, inSeries } from "@/test-support/weekly-series"
import { Colors, Spacing, TypeRamp } from "@/theme"

import {
  agendaKeyExtractor,
  AgendaList,
  type AgendaListHandle,
  OPENING_HOLD_MS,
  OPENING_SCROLL_SETTLE_MS,
} from "./agenda-list"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))
jest.mock("@/design/haptics", () => ({
  haptics: {
    selection: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  },
}))
jest.mock("@/features/hidden-events/data", () => ({
  useHideActions: jest.fn(),
}))
jest.mock("@/features/personal-events/edits/use-personal-event-edit", () => ({
  usePersonalEventEdit: jest.fn(),
}))

const ZONE = "Europe/Paris"
const hideByUid = jest.fn(() => true)
/** The question has its own test. */
const startEdit = jest.fn()

function event(
  id: string,
  source: "synced" | "personal",
  overrides: Partial<TimedCalendarEventV1> = {},
): CalendarEvent {
  return {
    version: 1,
    kind: "timed",
    identity: { source, uid: id },
    id,
    title: `Event ${id}`,
    color: "#1E88E5",
    startsAt: new Date("2026-06-16T07:00:00Z"),
    endsAt: new Date("2026-06-16T08:00:00Z"),
    location: undefined,
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: source === "synced" ? "calendar-1" : undefined,
    ...overrides,
  } as CalendarEvent
}

async function renderAgenda(
  events: CalendarEvent[],
  window = { fromDay: "2026-06-09", toDay: "2026-07-31" },
) {
  const onPressEvent = jest.fn()
  const onShowEarlier = jest.fn()
  const onShowLater = jest.fn()
  const view = await render(
    <AgendaList
      events={events}
      window={window}
      focusKey="2026-06-16"
      todayKey="2026-06-16"
      now={new Date("2026-06-16T06:00:00Z")}
      checklistProgress={new Map()}
      locale="en"
      displayZone={ZONE}
      onPressEvent={onPressEvent}
      onShowEarlier={onShowEarlier}
      onShowLater={onShowLater}
    />,
  )
  // Lets the opening scroll's frame run inside act.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  return { onPressEvent, onShowEarlier, onShowLater, view }
}

const flatStyle = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style)

/** Long-press opens the row's menu (the Android path; iOS is a native context menu). */
async function openRowMenu(id: string) {
  await fireEvent(screen.getByTestId(`agenda-event-${id}`), "longPress")
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useHideActions).mockReturnValue({
    hideByUid,
    hideByName: jest.fn(),
    showAgain: jest.fn(),
    undo: jest.fn(),
    failed: false,
  } as never)
  startEdit.mockReset().mockResolvedValue("saved")
  jest.mocked(usePersonalEventEdit).mockReturnValue({
    start: startEdit,
    question: <Text>which dates?</Text>,
    failure: null,
  })
})

describe("AgendaList", () => {
  it("opens an event with a selection haptic", async () => {
    const { onPressEvent } = await renderAgenda([event("a", "synced")])
    await fireEvent.press(screen.getByTestId("agenda-event-a"))
    expect(onPressEvent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "a" }),
    )
    expect(haptics.selection).toHaveBeenCalledTimes(1)
  })

  it("crosses out a cancelled class, says so, and never marks it as up next", async () => {
    await renderAgenda([
      event("off", "synced", { title: "Algebra", canceled: true }),
      event("on", "synced", {
        title: "Physics",
        startsAt: new Date("2026-06-16T09:00:00Z"),
        endsAt: new Date("2026-06-16T10:00:00Z"),
      }),
    ])
    expect(StyleSheet.flatten(screen.getByText("Algebra").props.style)).toEqual(
      expect.objectContaining({ textDecorationLine: "line-through" }),
    )
    expect(flatStyle("agenda-event-off").backgroundColor).toBe(
      Colors.light.background,
    )
    expect(screen.getByText(/^Cancelled, /)).toBeOnTheScreen()
    expect(
      screen.getByTestId("agenda-event-off").props.accessibilityLabel,
    ).toMatch(/^Cancelled, Algebra/)

    expect(
      StyleSheet.flatten(screen.getByText("Physics").props.style)
        .textDecorationLine,
    ).toBeUndefined()
    expect(
      screen.getByTestId("agenda-event-on").props.accessibilityLabel,
    ).toMatch(/^Up next, Physics/)
  })

  it.each([
    // An empty week between today and the event was read: it is no hole.
    ["from today on", "2026-06-16", "Up next, Event far"],
    ["from tomorrow on", "2026-06-17", "Event far"],
    ["of a far date only", "2026-10-07", "Event far"],
  ])(
    "marks the next event only when no day before it is unknown: days %s",
    async (_, fromDay, name) => {
      await renderAgenda(
        [
          event("far", "synced", {
            startsAt: new Date("2026-10-14T07:00:00Z"),
            endsAt: new Date("2026-10-14T08:00:00Z"),
          }),
        ],
        { fromDay, toDay: "2026-11-28" },
      )
      expect(
        screen.getByTestId("agenda-event-far").props.accessibilityLabel,
      ).toMatch(new RegExp(`^${name}`))
      expect(screen.queryAllByTestId("agenda-upcoming-indicator")).toHaveLength(
        name.startsWith("Up next") ? 1 : 0,
      )
    },
  )

  it("loads more days once per window end as the list scrolls to it", async () => {
    const { onShowLater } = await renderAgenda([event("a", "synced")])
    const list = screen.getByTestId("agenda-section-list")
    await fireEvent(list, "endReached")
    await fireEvent(list, "endReached")
    expect(onShowLater).toHaveBeenCalledTimes(1)
    // The footer stays as the explicit, accessible trigger.
    await fireEvent.press(screen.getByTestId("agenda-show-later"))
    expect(onShowLater).toHaveBeenCalledTimes(2)
  })

  it("loads earlier days at the start only once the user has dragged the list", async () => {
    const { onShowEarlier } = await renderAgenda([event("a", "synced")])
    const list = screen.getByTestId("agenda-section-list")
    expect(list.props.onStartReachedThreshold).toBe(0.5)
    // The list opens at its top before the opening scroll lands: no load.
    await fireEvent(list, "startReached", { distanceFromStart: 0 })
    expect(onShowEarlier).not.toHaveBeenCalled()

    await fireEvent(list, "scrollBeginDrag")
    await fireEvent(list, "startReached", { distanceFromStart: 0 })
    await fireEvent(list, "startReached", { distanceFromStart: 0 })
    expect(onShowEarlier).toHaveBeenCalledTimes(1)
    // The header stays as the explicit, accessible trigger.
    await fireEvent.press(screen.getByTestId("agenda-show-earlier"))
    expect(onShowEarlier).toHaveBeenCalledTimes(2)
  })

  it("loads one earlier stretch per drag, never a runaway as the days land", async () => {
    const onShowEarlier = jest.fn()
    const props = {
      events: [event("a", "synced")],
      focusKey: "2026-06-16",
      todayKey: "2026-06-16",
      now: new Date("2026-06-16T06:00:00Z"),
      checklistProgress: new Map(),
      locale: "en" as const,
      displayZone: ZONE,
      onPressEvent: jest.fn(),
      onShowEarlier,
      onShowLater: jest.fn(),
    }
    const view = await render(
      <AgendaList
        {...props}
        window={{ fromDay: "2026-06-09", toDay: "2026-07-31" }}
      />,
    )
    const list = () => screen.getByTestId("agenda-section-list")
    await fireEvent(list(), "scrollBeginDrag")
    await fireEvent(list(), "startReached", { distanceFromStart: 0 })
    expect(onShowEarlier).toHaveBeenCalledTimes(1)

    // The earlier stretch lands; maintainVisibleContentPosition moves the
    // offset natively, so the list may report its start again (and again as
    // each later stretch would land) before JS hears of the new offset.
    for (const fromDay of ["2026-05-26", "2026-05-12", "2026-04-28"]) {
      await view.rerender(
        <AgendaList {...props} window={{ fromDay, toDay: "2026-07-31" }} />,
      )
      await fireEvent(list(), "startReached", { distanceFromStart: 0 })
    }
    expect(onShowEarlier).toHaveBeenCalledTimes(1)

    // A new drag up reads the next stretch.
    await fireEvent(list(), "scrollBeginDrag")
    await fireEvent(list(), "startReached", { distanceFromStart: 0 })
    expect(onShowEarlier).toHaveBeenCalledTimes(2)
  })

  it("keeps the visible day in place while earlier days land above it", async () => {
    await renderAgenda([event("a", "synced")])
    // The first day section: the scroll view counts the "Show earlier days"
    // header as its child 0.
    expect(
      screen.getByTestId("agenda-section-list").props
        .maintainVisibleContentPosition,
    ).toEqual({ minIndexForVisible: 1 })
  })

  it("draws a compact card: a two-line semibold title over footnote time and location", async () => {
    await renderAgenda([event("a", "synced", { location: "Amphi Ribot" })])
    expect(flatStyle("agenda-event-a")).toMatchObject({
      paddingVertical: Spacing.two + Spacing.half,
      paddingHorizontal: Spacing.twoHalf,
    })
    const title = screen.getByText("Event a")
    expect(title.props.numberOfLines).toBe(2)
    expect(StyleSheet.flatten(title.props.style)).toMatchObject(
      TypeRamp.label.style,
    )
    const card = within(screen.getByTestId("agenda-event-a"))
    for (const text of [card.getByText(/10:00/), card.getByText("Amphi Ribot")])
      expect(StyleSheet.flatten(text.props.style)).toMatchObject(
        TypeRamp.footnote.style,
      )
  })
})

describe("AgendaList cards on iOS", () => {
  usePlatform("ios")

  it("gives each card the row's measured width inside the context menu", async () => {
    await renderAgenda([event("a", "synced")])
    expect(flatStyle("agenda-menu-a-slot")).toMatchObject({ flex: 1 })
    expect(flatStyle("agenda-menu-a-trigger")).toEqual({ width: "100%" })

    await fireEvent(screen.getByTestId("agenda-menu-a-slot"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 318, height: 62 } },
    })
    expect(flatStyle("agenda-menu-a-trigger")).toEqual({ width: 318 })
    // The card sizes its own height: a flex or flexGrow inside the hosted
    // column would stretch it to the whole height SwiftUI offers.
    const card = flatStyle("agenda-event-a")
    expect(card.flex).toBeUndefined()
    expect(card.flexGrow).toBeUndefined()
    expect(card.height).toBeUndefined()
    expect(
      within(screen.getByTestId("agenda-menu-a-trigger")).getByTestId(
        "agenda-event-a",
      ),
    ).toBeOnTheScreen()
  })
})

// Android opens the anchored menu from the surface's long press; iOS wraps the
// row in a native context menu the mock cannot long-press.
describe("AgendaList row menu on android", () => {
  usePlatform("android")

  it("mounts no native menu until a row is long-pressed, and drops it once used", async () => {
    await renderAgenda([event("s", "synced"), event("t", "synced")])
    expect(screen.queryByTestId("agenda-menu-s")).toBeNull()
    expect(screen.queryByTestId("agenda-menu-t")).toBeNull()

    await openRowMenu("s")
    expect(screen.getByTestId("agenda-menu-s")).toBeOnTheScreen()
    expect(screen.queryByTestId("agenda-menu-t")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-hide"))
    expect(screen.queryByTestId("agenda-menu-s")).toBeNull()
  })

  it("offers Open and Hide for a synced event and hides it", async () => {
    await renderAgenda([event("s", "synced")])
    await openRowMenu("s")
    expect(screen.getByTestId("menu-action-open")).toBeOnTheScreen()
    expect(screen.queryByTestId("menu-action-edit")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-hide"))
    expect(hideByUid).toHaveBeenCalledWith("s")
    expect(haptics.success).toHaveBeenCalledTimes(1)
  })

  it("offers Edit and Delete for a personal event", async () => {
    await renderAgenda([event("p", "personal")])
    await openRowMenu("p")
    expect(screen.queryByTestId("menu-action-hide")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-edit"))
    expect(router.push).toHaveBeenCalledWith("/personal-event-form?uid=p")

    await openRowMenu("p")
    await fireEvent.press(screen.getByTestId("menu-action-delete"))
    expect(haptics.warning).toHaveBeenCalledTimes(1)
    expect(startEdit).toHaveBeenCalledWith({
      date: expect.objectContaining({
        uid: "p",
        startsAt: new Date("2026-06-16T07:00:00Z"),
      }),
      title: "Event p",
      edit: { do: "delete" },
    })
    expect(haptics.success).toHaveBeenCalledTimes(1)
    expect(screen.getByText("which dates?")).toBeOnTheScreen()
  })

  it.each([
    ["cancelled", 0],
    ["failed", 1],
    ["changed", 1],
  ])(
    "says so when nothing was deleted, unless the student wanted it: %s",
    async (outcome, times) => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
      startEdit.mockResolvedValueOnce(outcome)
      await renderAgenda([event("p", "personal")])
      await openRowMenu("p")
      await fireEvent.press(screen.getByTestId("menu-action-delete"))
      expect(alert).toHaveBeenCalledTimes(times)
      expect(haptics.error).toHaveBeenCalledTimes(times)
      expect(haptics.success).not.toHaveBeenCalled()
      alert.mockRestore()
    },
  )

  it("edits and deletes the date that was pressed", async () => {
    const practice = (day: string) =>
      event("practice", "personal", {
        identity: { source: "personal", uid: "practice", day },
      })
    await renderAgenda([practice("2026-06-15"), practice("2026-06-16")])
    await openRowMenu(dateKey("practice", "2026-06-15"))
    await fireEvent.press(screen.getByTestId("menu-action-edit"))
    expect(router.push).toHaveBeenCalledWith(
      "/personal-event-form?uid=practice&day=2026-06-15",
    )

    await openRowMenu(dateKey("practice", "2026-06-16"))
    await fireEvent.press(screen.getByTestId("menu-action-delete"))
    expect(startEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        date: expect.objectContaining({ uid: "practice", day: "2026-06-16" }),
      }),
    )
  })

  it("exposes the row's menu commands as accessibility actions", async () => {
    await renderAgenda([event("s", "synced")])
    const row = screen.getByTestId("agenda-event-s")
    expect(row.props.accessibilityActions).toEqual([
      { name: "hide", label: "Hide this occurrence" },
    ])
    await fireEvent(row, "accessibilityAction", {
      nativeEvent: { actionName: "hide" },
    })
    expect(hideByUid).toHaveBeenCalledWith("s")
  })

  it("exposes a personal row's Edit and Delete, including the inline section", async () => {
    await renderAgenda([event("p", "personal")])
    expect(
      screen.getByTestId("agenda-event-p").props.accessibilityActions,
    ).toEqual([
      { name: "edit", label: "Edit" },
      { name: "delete", label: "Delete event" },
    ])
  })

  describe("an event that repeats", () => {
    const practice = (isInSeries: boolean, values = {}) =>
      event("practice", "personal", {
        ...(isInSeries && { series: inSeries(values) }),
      })

    it("has its symbol, and says that it repeats", async () => {
      await renderAgenda([practice(true)])
      expect(
        screen.getByTestId("agenda-repeat-practice", {
          includeHiddenElements: true,
        }),
      ).toBeOnTheScreen()
      expect(
        screen.getByTestId("agenda-event-practice").props.accessibilityLabel,
      ).toMatch(/repeats/)
    })

    it("is edited and deleted as any other", async () => {
      await renderAgenda([practice(true)])
      expect(
        screen.getByTestId("agenda-event-practice").props.accessibilityActions,
      ).toHaveLength(2)
      await openRowMenu("practice")
      expect(screen.getByTestId("menu-action-edit")).toBeOnTheScreen()
      expect(screen.getByTestId("menu-action-delete")).toBeOnTheScreen()
    })

    it("only opens when this version cannot read its rule", async () => {
      await renderAgenda([practice(true, { rule: null })])
      expect(
        screen.getByTestId("agenda-event-practice").props.accessibilityActions,
      ).toEqual([])
      await openRowMenu("practice")
      expect(screen.getByTestId("menu-action-open")).toBeOnTheScreen()
      expect(screen.queryByTestId("menu-action-edit")).toBeNull()
      expect(screen.queryByTestId("menu-action-delete")).toBeNull()
    })

    it("draws nothing on an event that shows once", async () => {
      await renderAgenda([practice(false)])
      expect(
        screen.queryByTestId("agenda-repeat-practice", {
          includeHiddenElements: true,
        }),
      ).toBeNull()
      expect(
        screen.getByTestId("agenda-event-practice").props.accessibilityLabel,
      ).not.toMatch(/repeats/)
    })
  })

  it("extracts keys for both event rows and VirtualizedSectionList section header tokens", () => {
    expect(agendaKeyExtractor(event("s", "synced"), 0)).toBe("synced:s")
    expect(
      agendaKeyExtractor(
        {
          key: "2026-06-16",
          day: new Date("2026-06-16T00:00:00Z"),
          isToday: true,
          monthLabel: "June 2026",
          data: [],
        },
        0,
      ),
    ).toBe("2026-06-16")
  })
})

// Runs React Native's own scrollToLocation on cells measured as on a device: a
// sticky header's cell sits inside a wrapper, so it always reports y = 0.
describe("AgendaList scroll position", () => {
  const HEADER = 40
  const ROW = 80
  const DAY = HEADER + ROW

  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const agenda = (ready: boolean, ref: React.Ref<AgendaListHandle>) => (
    <AgendaList
      ref={ref}
      events={["2026-06-14", "2026-06-15", "2026-06-16"].map((day) =>
        event(day, "synced", {
          startsAt: new Date(`${day}T07:00:00Z`),
          endsAt: new Date(`${day}T08:00:00Z`),
        }),
      )}
      ready={ready}
      window={{ fromDay: "2026-06-09", toDay: "2026-07-31" }}
      focusKey="2026-06-16"
      todayKey="2026-06-16"
      now={new Date("2026-06-16T06:00:00Z")}
      checklistProgress={new Map()}
      locale="en"
      displayZone={ZONE}
      onPressEvent={jest.fn()}
      onShowEarlier={jest.fn()}
      onShowLater={jest.fn()}
    />
  )

  // Each one-event day is three cells: its header, its event, an empty footer.
  async function measureCells() {
    const cells = screen
      .getByTestId("agenda-section-list")
      .queryAll((node) => node.props.onFocusCapture && node.props.onLayout)
    expect(cells).toHaveLength(9)
    for (const [index, cell] of cells.entries()) {
      const day = Math.floor(index / 3) * DAY
      const layout = [
        { y: 0, height: HEADER },
        { y: day + HEADER, height: ROW },
        { y: day + DAY, height: 0 },
      ][index % 3]
      await fireEvent(cell, "layout", {
        nativeEvent: { layout: { x: 0, width: 400, ...layout } },
      })
    }
  }

  it("puts the focus day's header at the top on opening and on request", async () => {
    const scrollToOffset = jest
      .spyOn(VirtualizedList.prototype, "scrollToOffset")
      .mockImplementation(() => undefined)
    const ref = createRef<AgendaListHandle>()
    const view = await render(agenda(false, ref))
    await measureCells()

    await view.rerender(agenda(true, ref))
    await act(async () => jest.runOnlyPendingTimers())
    const today = { animated: false, offset: 2 * DAY }
    expect(scrollToOffset.mock.calls).toEqual([[today]])

    await act(async () => ref.current?.scrollToToday())
    await act(async () => ref.current?.scrollToFocus())
    expect(scrollToOffset.mock.calls).toEqual([[today], [today], [today]])
    scrollToOffset.mockRestore()
  })
})

describe("AgendaList scrolling", () => {
  let scrollToLocation: jest.SpyInstance

  beforeEach(() => {
    jest.useFakeTimers()
    scrollToLocation = jest
      .spyOn(SectionList.prototype, "scrollToLocation")
      .mockImplementation(() => undefined)
  })
  afterEach(() => {
    scrollToLocation.mockRestore()
    jest.useRealTimers()
  })

  const at = (id: string, day: string) =>
    event(id, "synced", {
      startsAt: new Date(`${day}T07:00:00Z`),
      endsAt: new Date(`${day}T08:00:00Z`),
    })

  function agenda(
    events: CalendarEvent[],
    ref?: React.Ref<AgendaListHandle>,
    todayKey = "2026-06-16",
    onAwayFromTodayChange?: (away: boolean) => void,
  ) {
    return (
      <AgendaList
        ref={ref}
        onAwayFromTodayChange={onAwayFromTodayChange}
        events={events}
        ready
        window={{ fromDay: "2026-06-09", toDay: "2026-07-31" }}
        focusKey="2026-06-16"
        todayKey={todayKey}
        now={new Date(`${todayKey}T06:00:00Z`)}
        checklistProgress={new Map()}
        locale="en"
        displayZone={ZONE}
        onPressEvent={jest.fn()}
        onShowEarlier={jest.fn()}
        onShowLater={jest.fn()}
      />
    )
  }

  // One frame only: the opening scroll's own time limits must not elapse.
  async function flushFrames() {
    await act(async () => {
      jest.advanceTimersByTime(20)
    })
  }

  const sectionIndices = () =>
    scrollToLocation.mock.calls.map(
      ([params]: [{ sectionIndex: number }]) => params.sectionIndex,
    )

  const grow = async (view: Awaited<ReturnType<typeof render>>) => {
    await fireEvent(
      view.getByTestId("agenda-section-list"),
      "contentSizeChange",
      400,
      900,
    )
    await flushFrames()
  }

  it("repeats the opening scroll as the list grows until the focus day is first on screen", async () => {
    const view = await render(
      agenda([at("a", "2026-06-10"), at("b", "2026-06-16")]),
    )
    await flushFrames()
    expect(sectionIndices()).toEqual([1])

    const list = view.getByTestId("agenda-section-list")
    // The focus day is on screen, but still under an earlier day.
    await showSections(view, [0, 1])
    await grow(view)
    expect(sectionIndices()).toEqual([1, 1])
    // The tab bar takes its space: the list can scroll further.
    await fireEvent(list, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 700 } },
    })
    await flushFrames()
    expect(sectionIndices()).toEqual([1, 1, 1])

    await showSections(view, [1])
    await grow(view)
    expect(sectionIndices()).toEqual([1, 1, 1])
  })

  it.each([
    ["a drag", "agenda-section-list", "scrollBeginDrag"],
    ["a touch", "agenda-section-list", "touchStart"],
    ["a tap on the status bar", "agenda-section-list", "scrollToTop"],
    ["Show earlier days", "agenda-show-earlier", "press"],
    ["Show more days", "agenda-show-later", "press"],
  ])("stops repeating the opening scroll after %s", async (_, id, action) => {
    const view = await render(
      agenda([at("a", "2026-06-10"), at("b", "2026-06-16")]),
    )
    await flushFrames()
    await fireEvent(view.getByTestId(id), action)
    await fireEvent(
      view.getByTestId("agenda-section-list"),
      "contentSizeChange",
      400,
      900,
    )
    await flushFrames()
    expect(sectionIndices()).toEqual([1])
  })

  it("stops repeating the opening scroll after a pull to refresh", async () => {
    const onRefresh = jest.fn()
    const view = await render(
      cloneElement(agenda([at("a", "2026-06-10"), at("b", "2026-06-16")]), {
        refreshControl: (
          <RefreshControl refreshing={false} onRefresh={onRefresh} />
        ),
      }),
    )
    await flushFrames()
    const list = view.getByTestId("agenda-section-list")
    // The refresh container takes the gesture: no drag is reported.
    await act(async () => list.props.refreshControl.props.onRefresh())
    expect(onRefresh).toHaveBeenCalledTimes(1)
    await grow(view)
    expect(sectionIndices()).toEqual([1])
  })

  const layOut = (height = 730) =>
    fireEvent(screen.getByTestId("agenda-section-list"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height } },
    })

  describe("when the user takes over before the opening scroll", () => {
    const events = [at("a", "2026-06-10"), at("b", "2026-06-16")]
    const withRefresh = (ready: boolean, shown = events) =>
      cloneElement(agenda(shown), {
        ready,
        refreshControl: <RefreshControl refreshing={false} />,
      })
    const list = () => screen.getByTestId("agenda-section-list")
    const refresh = () =>
      act(async () => list().props.refreshControl.props.onRefresh())
    const takeovers = [
      ["a drag", () => fireEvent(list(), "scrollBeginDrag")],
      ["a touch", () => fireEvent(list(), "touchStart")],
      ["a pull to refresh", refresh],
      [
        "Show earlier days",
        () => fireEvent.press(screen.getByTestId("agenda-show-earlier")),
      ],
    ] as const

    it.each(takeovers)(
      "drops it after %s before the read settles",
      async (_, takeOver) => {
        const view = await render(withRefresh(false))
        await takeOver()
        await view.rerender(withRefresh(true))
        await flushFrames()
        expect(scrollToLocation).not.toHaveBeenCalled()
      },
    )

    it.each(takeovers)(
      "drops it after %s while its frame is queued",
      async (_, takeOver) => {
        await render(withRefresh(true))
        await takeOver()
        await flushFrames()
        expect(scrollToLocation).not.toHaveBeenCalled()
      },
    )

    it("keeps it for the first days when an empty list is refreshed", async () => {
      const view = await render(withRefresh(true, []))
      await refresh()
      await view.rerender(withRefresh(true))
      await flushFrames()
      expect(sectionIndices()).toEqual([1])
    })
  })

  describe("a scroll queued as the opening ends", () => {
    const events = [at("a", "2026-06-10"), at("b", "2026-06-16")]
    const wait = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms)
      })
    const queueOpeningScroll = () =>
      fireEvent(
        screen.getByTestId("agenda-section-list"),
        "contentSizeChange",
        400,
        900,
      )

    describe("on a phone whose frames come late", () => {
      const FRAME = 200
      let frames: jest.SpyInstance[]
      beforeEach(() => {
        frames = [
          jest
            .spyOn(globalThis, "requestAnimationFrame")
            .mockImplementation(
              (run) => setTimeout(run, FRAME) as unknown as number,
            ),
          jest
            .spyOn(globalThis, "cancelAnimationFrame")
            .mockImplementation((frame) => clearTimeout(frame as number)),
        ]
      })
      afterEach(() => frames.forEach((spy) => spy.mockRestore()))

      it("does not run once the time is over", async () => {
        await render(agenda(events))
        await layOut()
        await wait(FRAME)
        expect(sectionIndices()).toEqual([1])
        await wait(OPENING_HOLD_MS - FRAME / 2)
        scrollToLocation.mockClear()
        await queueOpeningScroll()
        await wait(FRAME * 2)
        expect(scrollToLocation).not.toHaveBeenCalled()
      })

      it("still runs when it belongs to a Today request", async () => {
        const ref = createRef<AgendaListHandle>()
        const view = await render(agenda(events, ref))
        await layOut()
        await wait(FRAME)
        await wait(OPENING_HOLD_MS - FRAME / 2)
        await act(async () => ref.current?.scrollToToday())
        scrollToLocation.mockClear()
        await failScroll(view)
        await wait(FRAME * 2)
        expect(sectionIndices()).toEqual([1])
      })
    })

    it("does not run once the focus day is first on screen", async () => {
      const view = await render(agenda(events))
      await flushFrames()
      scrollToLocation.mockClear()
      await queueOpeningScroll()
      await showSections(view, [1])
      await flushFrames()
      expect(scrollToLocation).not.toHaveBeenCalled()
    })
  })

  it("leaves a short list alone on a later refresh when the focus day cannot be first", async () => {
    const view = await render(
      agenda([at("a", "2026-06-10"), at("b", "2026-06-16")]),
    )
    await layOut()
    await flushFrames()
    // The list is at its end, with the earlier day still above.
    await showSections(view, [0, 1])
    await act(async () => {
      jest.advanceTimersByTime(60_000)
    })
    scrollToLocation.mockClear()

    await view.rerender(
      agenda([
        at("a", "2026-06-10"),
        at("b", "2026-06-16"),
        at("c", "2026-06-17"),
      ]),
    )
    await grow(view)
    expect(scrollToLocation).not.toHaveBeenCalled()
  })

  describe("when the phone scrolls before it has the list's new height", () => {
    const events = [at("a", "2026-06-10"), at("b", "2026-06-16")]
    const list = () => screen.getByTestId("agenda-section-list")
    const wait = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms)
      })
    // The phone's report after a scroll, with the height it has by then.
    const report = (y: number, contentHeight: number) =>
      fireEvent.scroll(list(), {
        nativeEvent: {
          contentOffset: { x: 0, y },
          contentSize: { width: 400, height: contentHeight },
          layoutMeasurement: { width: 400, height: 730 },
        },
      })

    // The app knows the final sizes before it scrolls: no size event follows.
    async function open(contentHeight = 1113) {
      const view = await render(agenda(events))
      await layOut()
      await fireEvent(list(), "contentSizeChange", 400, contentHeight)
      await flushFrames()
      expect(sectionIndices()).toEqual([1])
      scrollToLocation.mockClear()
      return view
    }

    it("repeats the opening scroll until the phone reports the full range", async () => {
      const view = await open()
      // Stopped at the end of the old list, 812 high.
      await report(82, 812)
      await showSections(view, [0])
      await wait(200)
      expect(sectionIndices()).toEqual([1])
      await wait(200)
      expect(sectionIndices()).toEqual([1, 1])

      // The whole range is there: as far as the list goes, today first or not.
      await report(383, 1113)
      await showSections(view, [0, 1])
      await wait(2000)
      expect(sectionIndices()).toEqual([1, 1])
    })

    it("repeats the opening scroll while only other days are on screen", async () => {
      const view = await open()
      await report(383, 1113)
      await showSections(view, [0])
      await wait(200)
      expect(sectionIndices()).toEqual([1])
      await showSections(view, [0, 1])
      await wait(2000)
      expect(sectionIndices()).toEqual([1])
    })

    it("lets the list leave a day that was on screen, as the status bar does", async () => {
      const view = await open()
      await report(383, 1113)
      await showSections(view, [0, 1])
      await wait(200)
      scrollToLocation.mockClear()
      // On its way to the top: the phone reports the tap only once there.
      await showSections(view, [0])
      await wait(400)
      expect(scrollToLocation).not.toHaveBeenCalled()
    })

    describe("on Android", () => {
      usePlatform("android")

      it("asks again for a day that was on screen, then left it", async () => {
        const view = await open()
        await report(383, 1113)
        await showSections(view, [0, 1])
        await wait(200)
        scrollToLocation.mockClear()
        await showSections(view, [0])
        await wait(200)
        expect(sectionIndices()).toEqual([1])
      })
    })

    it("repeats nothing for a list shorter than the screen", async () => {
      await open(600)
      await report(0, 500)
      await wait(OPENING_HOLD_MS)
      expect(scrollToLocation).not.toHaveBeenCalled()
    })

    it("repeats without any scroll event, until the opening is over", async () => {
      await open()
      await wait(200)
      expect(sectionIndices()).toEqual([1])
      await wait(OPENING_HOLD_MS)
      const repeats = scrollToLocation.mock.calls.length
      expect(repeats).toBeGreaterThan(1)
      await wait(60_000)
      expect(scrollToLocation).toHaveBeenCalledTimes(repeats)
    })

    it.each([
      ["the user drags", () => fireEvent(list(), "scrollBeginDrag")],
      [
        "the focus day is first",
        (view: Awaited<ReturnType<typeof render>>) => showSections(view, [1]),
      ],
    ])("repeats nothing once %s", async (_, end) => {
      const view = await open()
      await report(82, 812)
      await end(view)
      await wait(OPENING_HOLD_MS)
      expect(scrollToLocation).not.toHaveBeenCalled()
    })
  })

  describe("until the opening scroll lands", () => {
    const list = () => screen.getByTestId("agenda-section-list")
    const isHidden = () => StyleSheet.flatten(list().props.style)?.opacity === 0
    const wait = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms)
      })
    const events = [at("a", "2026-06-10"), at("b", "2026-06-16")]
    type View = Awaited<ReturnType<typeof render>>

    it.each([
      ["the focus day is at the top", (view: View) => showSections(view, [1])],
      [
        "a short list is at its end",
        async (view: View) => {
          await showSections(view, [0, 1])
          await wait(200)
        },
      ],
      [
        "the user takes over",
        async () => {
          await fireEvent(list(), "scrollBeginDrag")
        },
      ],
      [
        "the scroll has not answered for 4 seconds",
        async () => {
          await wait(3900)
          expect(isHidden()).toBe(true)
          await wait(100)
        },
      ],
    ])("hides the first days, and shows the list once %s", async (_, land) => {
      const view = await render(agenda(events))
      expect(isHidden()).toBe(true)
      await layOut()
      await flushFrames()
      expect(isHidden()).toBe(true)
      await land(view)
      expect(isHidden()).toBe(false)
      // Earlier days that come later never hide it again.
      await view.rerender(agenda([at("z", "2026-06-09"), ...events]))
      expect(isHidden()).toBe(false)
    })

    it.each([
      ["is empty", []],
      ["opens on its first day", [at("b", "2026-06-16")]],
      ["has only later days", [at("c", "2026-06-20"), at("d", "2026-06-21")]],
    ])("never hides a list that %s", async (_, shown) => {
      await render(agenda(shown))
      expect(isHidden()).toBe(false)
      await flushFrames()
      expect(isHidden()).toBe(false)
    })

    describe("on Android", () => {
      usePlatform("android")

      it("never hides the list", async () => {
        await render(agenda(events))
        expect(isHidden()).toBe(false)
        await flushFrames()
        expect(isHidden()).toBe(false)
      })
    })

    it("still opens on the focus day when a busy phone lays it out late", async () => {
      const view = await render(agenda(events))
      await flushFrames()
      await wait(60_000)
      scrollToLocation.mockClear()
      await layOut()
      await flushFrames()
      expect(sectionIndices()).toEqual([1])
      expect(isHidden()).toBe(true)
      await showSections(view, [1])
      expect(isHidden()).toBe(false)
    })

    it("still appears when a second link asks for the same day", async () => {
      const ref = createRef<AgendaListHandle>()
      const view = await render(agenda(events, ref))
      await layOut()
      await flushFrames()
      scrollToLocation.mockClear()
      await act(async () => ref.current?.scrollToFocus())
      expect(sectionIndices()).toEqual([1])
      expect(isHidden()).toBe(true)
      await showSections(view, [1])
      expect(isHidden()).toBe(false)
    })

    it("appears at once when Today is asked for", async () => {
      const ref = createRef<AgendaListHandle>()
      await render(agenda(events, ref))
      await layOut()
      await flushFrames()
      await act(async () => ref.current?.scrollToToday())
      expect(isHidden()).toBe(false)
    })

    it.each([
      ["adds the focus day", [at("b", "2026-06-16"), at("c", "2026-06-20")]],
      ["removes the day it heads for", [at("d", "2026-06-25")]],
    ])("heads for the right day when a sync %s", async (_, synced) => {
      const first = at("a", "2026-06-10")
      const view = await render(agenda([first, at("c", "2026-06-20")]))
      await layOut()
      await flushFrames()
      expect(sectionIndices()).toEqual([1])
      scrollToLocation.mockClear()

      await view.rerender(agenda([first, ...synced]))
      expect(sectionIndices()).toEqual([1])
      expect(isHidden()).toBe(true)
      await showSections(view, [1])
      expect(isHidden()).toBe(false)
    })

    it("opens on the focus day when a sync empties the list on the way", async () => {
      const view = await render(agenda(events))
      await layOut()
      await fireEvent(list(), "contentSizeChange", 400, 1113)
      await flushFrames()
      await view.rerender(agenda([]))
      await wait(6000)
      scrollToLocation.mockClear()

      await view.rerender(agenda(events))
      expect(isHidden()).toBe(false)
      await flushFrames()
      expect(sectionIndices()).toEqual([1])
      // This opening has its own checks: the phone has not answered yet.
      await wait(200)
      await wait(200)
      expect(sectionIndices().length).toBeGreaterThan(1)
    })

    it("hides nothing once the time of the opening is over", async () => {
      const view = await render(agenda(events))
      await layOut()
      await flushFrames()
      // The focus day is the first one for a while: nothing to hide.
      await view.rerender(agenda(events.slice(1)))
      await wait(5000)
      await view.rerender(agenda(events))
      expect(isHidden()).toBe(false)
    })

    it("follows no sync once the user has touched the list", async () => {
      const first = at("a", "2026-06-10")
      const last = at("c", "2026-06-20")
      const view = await render(agenda([first, last]))
      await layOut()
      await flushFrames()
      await fireEvent(list(), "touchStart")
      scrollToLocation.mockClear()
      await view.rerender(agenda([first, at("b", "2026-06-16"), last]))
      await wait(OPENING_HOLD_MS)
      expect(scrollToLocation).not.toHaveBeenCalled()
    })

    it("asks for the day again when the title bar gets its real height", async () => {
      const view = await render(agenda(events))
      await layOut(717)
      await flushFrames()
      await showSections(view, [1])
      await wait(1000)
      scrollToLocation.mockClear()

      await layOut(702)
      await flushFrames()
      expect(sectionIndices()).toEqual([1])
      await wait(OPENING_HOLD_MS)
      expect(sectionIndices()).toEqual([1, 1, 1])
      // The opening is over: a rotation leaves the list alone.
      await layOut(300)
      await wait(1000)
      expect(sectionIndices()).toEqual([1, 1, 1])
    })
  })

  it("waits for sections when the read settles on an empty list", async () => {
    const view = await render(agenda([]))
    await flushFrames()
    expect(scrollToLocation).not.toHaveBeenCalled()

    await view.rerender(agenda([at("a", "2026-06-10"), at("b", "2026-06-16")]))
    await flushFrames()
    expect(sectionIndices()).toEqual([1])
  })

  it("scrolls back to the focus day on request", async () => {
    const ref = createRef<AgendaListHandle>()
    await render(agenda([at("a", "2026-06-10"), at("b", "2026-06-16")], ref))
    await flushFrames()
    scrollToLocation.mockClear()

    await act(async () => ref.current?.scrollToFocus())
    expect(sectionIndices()).toEqual([1])
  })

  it("retries the latest requested section and resets the retry budget per request", async () => {
    const ref = createRef<AgendaListHandle>()
    const view = await render(
      agenda(
        [at("a", "2026-06-10"), at("b", "2026-06-16"), at("c", "2026-06-20")],
        ref,
        "2026-06-20",
      ),
    )
    await flushFrames()
    const list = view.getByTestId("agenda-section-list")
    const fail = async () => {
      await fireEvent(list, "scrollToIndexFailed", {
        index: 3,
        averageItemLength: 40,
        highestMeasuredFrameIndex: 0,
      })
      await flushFrames()
    }
    // The opening scroll exhausts its retry budget.
    for (let attempt = 0; attempt < 6; attempt += 1) await fail()
    scrollToLocation.mockClear()
    await fail()
    expect(scrollToLocation).not.toHaveBeenCalled()

    // Today is a new request: a fresh budget, retrying today's section.
    await act(async () => ref.current?.scrollToToday())
    await fail()
    expect(sectionIndices()).toEqual([2, 2])
  })

  // Reports the headers of `sections` (indices into the rendered sections) as
  // on screen. VirtualizedSectionList flattens each one-event section into a
  // header, the event and a footer, so section `i` starts at flat index `3i`.
  const showSections = async (
    view: Awaited<ReturnType<typeof render>>,
    sections: number[],
  ) =>
    fireEvent(view.getByTestId("agenda-section-list"), "viewableItemsChanged", {
      viewableItems: sections.map((section) => ({
        index: section * 3,
        key: `header-${section}`,
        item: {},
        isViewable: true,
      })),
      changed: [],
    })

  it("does not offer Today while the opening scroll is still landing on the focus day", async () => {
    const away = jest.fn()
    const view = await render(
      agenda(
        [at("a", "2026-06-10"), at("b", "2026-06-16")],
        undefined,
        "2026-06-16",
        away,
      ),
    )
    // The list still shows its first day while the opening scroll is pending.
    await showSections(view, [0])
    await flushFrames()
    expect(sectionIndices()).toEqual([1])
    await showSections(view, [0])
    expect(away).not.toHaveBeenCalledWith(true)

    // The scroll lands on today: settled, and today is on screen.
    await showSections(view, [1])
    expect(away).not.toHaveBeenCalledWith(true)
    // The user scrolling back up now does offer Today.
    await showSections(view, [0])
    expect(away).toHaveBeenLastCalledWith(true)
  })

  it("settles the opening scroll on a user drag or after a fallback delay", async () => {
    const away = jest.fn()
    const events = [at("a", "2026-06-10"), at("b", "2026-06-16")]
    const view = await render(agenda(events, undefined, "2026-06-16", away))
    await layOut()
    await flushFrames()
    await showSections(view, [0])
    expect(away).not.toHaveBeenCalledWith(true)
    await act(async () => {
      jest.advanceTimersByTime(OPENING_SCROLL_SETTLE_MS)
    })
    expect(away).toHaveBeenLastCalledWith(true)

    const dragged = jest.fn()
    await view.unmount()
    const second = await render(
      agenda(events, undefined, "2026-06-16", dragged),
    )
    await flushFrames()
    await showSections(second, [0])
    expect(dragged).not.toHaveBeenCalledWith(true)
    await fireEvent(
      second.getByTestId("agenda-section-list"),
      "scrollBeginDrag",
    )
    expect(dragged).toHaveBeenLastCalledWith(true)
  })

  it("keeps an opening on the first section instant", async () => {
    const away = jest.fn()
    const view = await render(
      agenda(
        [at("b", "2026-06-16"), at("c", "2026-06-20")],
        undefined,
        "2026-06-20",
        away,
      ),
    )
    await flushFrames()
    expect(scrollToLocation).not.toHaveBeenCalled()
    await showSections(view, [0])
    expect(away).toHaveBeenLastCalledWith(true)
  })

  const failScroll = async (view: Awaited<ReturnType<typeof render>>) =>
    fireEvent(view.getByTestId("agenda-section-list"), "scrollToIndexFailed", {
      index: 3,
      averageItemLength: 40,
      highestMeasuredFrameIndex: 0,
    })

  it("drops a retry whose section no longer exists", async () => {
    const ref = createRef<AgendaListHandle>()
    const events = [
      at("a", "2026-06-10"),
      at("b", "2026-06-16"),
      at("c", "2026-06-20"),
    ]
    const view = await render(agenda(events, ref, "2026-06-20"))
    await flushFrames()
    await act(async () => ref.current?.scrollToToday())
    scrollToLocation.mockClear()
    await failScroll(view)
    // The sections shrink before the retry frame runs.
    await view.rerender(agenda([at("a", "2026-06-10")], ref, "2026-06-20"))
    await flushFrames()
    expect(scrollToLocation).not.toHaveBeenCalled()
  })

  it.each([
    ["the opening", false],
    ["a Today request", true],
  ])("drops the queued retry of %s once the user drags", async (_, today) => {
    const ref = createRef<AgendaListHandle>()
    const view = await render(
      agenda([at("a", "2026-06-10"), at("b", "2026-06-16")], ref),
    )
    await flushFrames()
    if (today) await act(async () => ref.current?.scrollToToday())
    scrollToLocation.mockClear()
    await failScroll(view)
    await fireEvent(view.getByTestId("agenda-section-list"), "scrollBeginDrag")
    await flushFrames()
    expect(scrollToLocation).not.toHaveBeenCalled()
  })

  it.each([
    ["the opening", false],
    ["a Today request", true],
  ])(
    "retries %s on the same day when a day lands above it",
    async (_, today) => {
      const ref = createRef<AgendaListHandle>()
      const events = [at("a", "2026-06-10"), at("b", "2026-06-16")]
      const view = await render(agenda(events, ref))
      await flushFrames()
      if (today) await act(async () => ref.current?.scrollToToday())
      scrollToLocation.mockClear()
      await failScroll(view)
      await view.rerender(agenda([at("z", "2026-06-09"), ...events], ref))
      await flushFrames()
      expect(sectionIndices()).toEqual([2])
    },
  )

  it("cancels a pending retry frame on unmount", async () => {
    const ref = createRef<AgendaListHandle>()
    const view = await render(
      agenda([at("a", "2026-06-10"), at("b", "2026-06-16")], ref),
    )
    await flushFrames()
    scrollToLocation.mockClear()
    const request = jest.spyOn(globalThis, "requestAnimationFrame")
    const cancel = jest.spyOn(globalThis, "cancelAnimationFrame")
    try {
      await failScroll(view)
      const first = request.mock.results.at(-1)?.value as number
      await failScroll(view)
      const second = request.mock.results.at(-1)?.value as number
      // A second failure replaces the first retry instead of stacking it.
      expect(cancel).toHaveBeenCalledWith(first)
      expect(cancel).not.toHaveBeenCalledWith(second)
      await view.unmount()
      expect(cancel).toHaveBeenCalledWith(second)
    } finally {
      request.mockRestore()
      cancel.mockRestore()
    }
  })
})
