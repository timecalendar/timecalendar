import { act, fireEvent, render, screen } from "@testing-library/react-native"
import * as Localization from "expo-localization"
import { StyleSheet } from "react-native"

import { type TimedCalendarEventV1 } from "@/features/calendar/data"
import { type HourRange } from "@/features/home/data"
import { resolveEventAppearance } from "@/theme"

import { TodayTimeline } from "./today-timeline"

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 400,
    height: 800,
    scale: 2,
    fontScale: mockFontScale,
  }),
}))

// Presentational (70% floor): the today mini-timeline. The salvaged overlap/grid
// math has its own data-layer tests; here we assert tile placement reacts to the
// MEASURED tile-area width (R-3 responsiveness) instead of a fixed px multiplier,
// and that taps route through.

function event(
  overrides: Partial<TimedCalendarEventV1> = {},
): TimedCalendarEventV1 {
  const start = new Date(2026, 5, 15, 9, 0, 0, 0)
  const end = new Date(2026, 5, 15, 10, 0, 0, 0)
  return {
    version: 1,
    kind: "timed",
    identity: { source: "synced", uid: "ev-1" },
    id: "ev-1",
    title: "Algorithms",
    color: "#1E88E5",
    startsAt: start,
    endsAt: end,
    location: "Room A1",
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: undefined,
    ...overrides,
  }
}

const range: HourRange = { startHour: 7, endHour: 21 }
const noChecklistProgress = new Map()

// Fixtures above are device-local Dates; the machine zone preserves their
// intent on any CI host. The now-indicator zone proof pins Nouméa below.
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

function tileWidth(): number {
  const style = screen.getByTestId("today-tile-ev-1").props.style
  const flat = Array.isArray(style) ? Object.assign({}, ...style) : style
  return flat.width as number
}

async function reportTileAreaWidth(width: number) {
  await act(async () => {
    fireEvent(screen.getByTestId("today-tile-area"), "layout", {
      nativeEvent: { layout: { width, height: 0 } },
    })
  })
}

describe("TodayTimeline", () => {
  afterEach(() => {
    mockFontScale = 1
  })

  it("scales a full-width tile to the measured tile-area width", async () => {
    await render(
      <TodayTimeline
        events={[event()]}
        range={range}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 9, 30, 0, 0)}
        checklistProgress={noChecklistProgress}
        onPressEvent={jest.fn()}
      />,
    )
    // No global-width guess: the ordered interactive presentation is used
    // until the tile-area owner reports its first positive width.
    expect(screen.getByTestId("today-timeline-list")).toBeTruthy()
    expect(screen.getByTestId("today-tile-ev-1")).toHaveProp(
      "accessibilityRole",
      "button",
    )
    const timeline = screen.getByTestId("today-timeline")
    const reflowedList = screen.getByTestId("today-timeline-list")
    const geometry = screen.getByTestId("today-timeline-geometry")
    expect(reflowedList.parent).toBe(timeline)
    expect(screen.getByTestId("today-tile-area").parent).toBe(geometry)
    expect(StyleSheet.flatten(geometry.props.style)).toMatchObject({
      height: 0,
      overflow: "hidden",
    })

    // After the tile area reports a real width, the single full-width event fills it.
    await reportTileAreaWidth(400)
    expect(tileWidth()).toBe(400)

    // A wider device → a wider tile (the px multiplier is dynamic, not fixed).
    await reportTileAreaWidth(700)
    expect(tileWidth()).toBe(700)
  })

  it.each([
    ["positioned", 400, "absolute"],
    ["reflowed", null, undefined],
  ] as const)(
    "draws the %s tile as an event surface with its label and hint",
    async (_layout, width, position) => {
      await render(
        <TodayTimeline
          events={[event()]}
          range={range}
          locale="en"
          displayZone={ZONE}
          isToday={false}
          now={new Date(2026, 5, 15, 9, 30, 0, 0)}
          checklistProgress={noChecklistProgress}
          onPressEvent={jest.fn()}
        />,
      )
      if (width !== null) await reportTileAreaWidth(width)
      const appearance = resolveEventAppearance({
        color: "#1E88E5",
        scheme: "light",
        increasedContrast: false,
      })
      const tile = screen.getByTestId("today-tile-ev-1")
      expect(tile.props.accessibilityRole).toBe("button")
      expect(tile.props.accessibilityLabel).toMatch(/^Algorithms, .+ Room A1$/)
      expect(tile.props.accessibilityHint).toBe("View event details")
      const style = StyleSheet.flatten(tile.props.style)
      expect(style.backgroundColor).toBe(appearance.surface)
      expect(style.position).toBe(position)
      expect(
        StyleSheet.flatten(
          screen.getByTestId("today-tile-ev-1-stripe").props.style,
        ),
      ).toMatchObject({ width: 3, backgroundColor: appearance.accent })
      for (const text of [
        screen.getByText("Algorithms"),
        screen.getByText("Room A1"),
      ]) {
        expect(StyleSheet.flatten(text.props.style).color).toBe(
          appearance.foreground,
        )
        expect(text.props.numberOfLines).toBeGreaterThan(0)
      }
    },
  )

  it("remeasures overlap pixels and reflows when the tile owner is too narrow", async () => {
    const overlapping = event({
      identity: { source: "synced", uid: "ev-2" },
      id: "ev-2",
      title: "Databases",
      startsAt: new Date(2026, 5, 15, 9, 15),
      endsAt: new Date(2026, 5, 15, 10, 15),
    })
    await render(
      <TodayTimeline
        events={[event(), overlapping]}
        range={range}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 9, 30)}
        checklistProgress={noChecklistProgress}
        onPressEvent={jest.fn()}
      />,
    )

    await reportTileAreaWidth(400)
    expect(tileWidth()).toBe(200)

    await reportTileAreaWidth(600)
    expect(tileWidth()).toBe(300)

    await reportTileAreaWidth(80)
    expect(screen.getByTestId("today-timeline-list")).toBeTruthy()
    expect(screen.getByTestId("today-tile-ev-2")).toHaveProp(
      "accessibilityRole",
      "button",
    )
  })

  it("fires the press handler with the tapped event", async () => {
    const onPress = jest.fn()
    await render(
      <TodayTimeline
        events={[event()]}
        range={range}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 9, 30, 0, 0)}
        checklistProgress={noChecklistProgress}
        onPressEvent={onPress}
      />,
    )
    fireEvent.press(screen.getByTestId("today-tile-ev-1"))
    expect(onPress).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ev-1" }),
    )
  })

  it("reflows short events into full-size list controls", async () => {
    const short = event({
      endsAt: new Date(2026, 5, 15, 9, 15),
    })
    await render(
      <TodayTimeline
        events={[short]}
        range={{ startHour: 9, endHour: 10 }}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 8)}
        checklistProgress={
          new Map([["ev-1", { completed: 1, total: 2, isComplete: false }]])
        }
        onPressEvent={jest.fn()}
      />,
    )
    expect(screen.getByTestId("today-timeline-list")).toBeTruthy()
    const style = StyleSheet.flatten(
      screen.getByTestId("today-tile-ev-1").props.style,
    )
    expect(style.minHeight).toBeGreaterThanOrEqual(44)
    expect(
      screen.getByText("1/2", { includeHiddenElements: true }),
    ).toBeTruthy()
    expect(
      screen.getByLabelText(/1 of 2 checklist items completed/),
    ).toBeTruthy()
  })

  it("keeps checklist progress in the forced Dynamic Type reflow", async () => {
    mockFontScale = 1.4
    await render(
      <TodayTimeline
        events={[event()]}
        range={range}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 9, 30)}
        checklistProgress={
          new Map([["ev-1", { completed: 2, total: 2, isComplete: true }]])
        }
        onPressEvent={jest.fn()}
      />,
    )

    expect(screen.getByTestId("today-timeline-list")).toBeTruthy()
    expect(
      screen.getByText("2/2", { includeHiddenElements: true }),
    ).toBeTruthy()
    expect(
      screen.getByLabelText(/2 of 2 checklist items completed/),
    ).toBeTruthy()
  })

  it("tucks the compact checklist ring into the bottom-right corner of grid tiles", async () => {
    await render(
      <TodayTimeline
        events={[event()]}
        range={range}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 9, 30)}
        checklistProgress={
          new Map([["ev-1", { completed: 1, total: 2, isComplete: false }]])
        }
        onPressEvent={jest.fn()}
      />,
    )

    await reportTileAreaWidth(300)
    const compact = screen.getByTestId("checklist-progress-compact", {
      includeHiddenElements: true,
    })
    expect(StyleSheet.flatten(compact.parent?.props.style)).toMatchObject({
      position: "absolute",
      right: 4,
      bottom: 4,
    })
    expect(compact.parent?.props.pointerEvents).toBe("none")
  })

  it("places the now indicator at the DISPLAY zone's minute-of-day", async () => {
    // 22:30Z = 09:30 in Nouméa (UTC+11): 2.5h past the 7:00 window start at
    // 70px/h → 175px, regardless of the machine TZ.
    const noumeaNow = new Date("2026-06-15T22:30:00.000Z")
    await render(
      <TodayTimeline
        events={[
          event({
            startsAt: new Date("2026-06-15T22:00:00.000Z"),
            endsAt: new Date("2026-06-15T23:00:00.000Z"),
          }),
        ]}
        range={range}
        locale="en"
        displayZone="Pacific/Noumea"
        isToday
        now={noumeaNow}
        checklistProgress={noChecklistProgress}
        onPressEvent={jest.fn()}
      />,
    )
    await reportTileAreaWidth(400)
    const style = StyleSheet.flatten(
      screen.getByTestId("today-now-indicator").props.style,
    )
    expect(style.top).toBe(175)
  })

  it("clips a cross-midnight event to the represented day", async () => {
    await render(
      <TodayTimeline
        events={[
          event({
            startsAt: new Date(2026, 5, 15, 23),
            endsAt: new Date(2026, 5, 16, 1),
          }),
        ]}
        range={{ startHour: 23, endHour: 24 }}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 20)}
        checklistProgress={noChecklistProgress}
        onPressEvent={jest.fn()}
      />,
    )
    await reportTileAreaWidth(400)
    const style = StyleSheet.flatten(
      screen.getByTestId("today-tile-ev-1").props.style,
    )
    expect(style.top + style.height).toBeLessThanOrEqual(70)
  })

  it.each([
    [true, ["23:00", "24:00"], "23:00 – 00:30"],
    [false, ["11 PM", "12 AM"], "11:00 PM – 12:30 AM"],
  ] as const)(
    "follows the device clock (24-hour: %s) for hour labels and tile times",
    async (uses24hourClock, hours, times) => {
      const calendars = Localization.getCalendars()
      const spy = jest
        .spyOn(Localization, "useCalendars")
        .mockReturnValue([{ ...calendars[0]!, uses24hourClock }])
      try {
        await render(
          <TodayTimeline
            events={[
              event({
                startsAt: new Date(2026, 5, 15, 23),
                endsAt: new Date(2026, 5, 16, 0, 30),
              }),
            ]}
            range={{ startHour: 23, endHour: 24 }}
            locale="en"
            displayZone={ZONE}
            isToday={false}
            now={new Date(2026, 5, 15, 20)}
            checklistProgress={noChecklistProgress}
            onPressEvent={jest.fn()}
          />,
        )
        // The reflowed list prints the time range; then the measured grid
        // draws the hour column.
        expect(screen.getByText(times)).toBeTruthy()
        await reportTileAreaWidth(400)
        for (const hour of hours) expect(screen.getByText(hour)).toBeTruthy()
      } finally {
        spy.mockRestore()
      }
    },
  )

  it("packs fall-back repeated-hour events side by side on the wall clock", async () => {
    // Paris falls back at 03:00 CEST → 02:00 CET on 2026-10-25: 00:00Z–01:00Z
    // (02:00–03:00 CEST) and 01:00Z–02:00Z (02:00–03:00 CET) never overlap as
    // instants, but occupy the same wall-clock hour, so they share the row.
    const zone = "Europe/Paris"
    const first = event({
      startsAt: new Date("2026-10-25T00:00:00.000Z"),
      endsAt: new Date("2026-10-25T01:00:00.000Z"),
    })
    const second = event({
      identity: { source: "synced", uid: "ev-2" },
      id: "ev-2",
      title: "Databases",
      startsAt: new Date("2026-10-25T01:00:00.000Z"),
      endsAt: new Date("2026-10-25T02:00:00.000Z"),
    })
    await render(
      <TodayTimeline
        events={[first, second]}
        range={{ startHour: 1, endHour: 4 }}
        locale="en"
        displayZone={zone}
        isToday={false}
        now={new Date("2026-10-25T10:00:00.000Z")}
        checklistProgress={noChecklistProgress}
        onPressEvent={jest.fn()}
      />,
    )
    await reportTileAreaWidth(400)
    const styles = ["today-tile-ev-1", "today-tile-ev-2"].map((id) =>
      StyleSheet.flatten(screen.getByTestId(id).props.style),
    )
    // Both drawn 02:00–03:00: one hour below the 01:00 window start, 70px tall.
    for (const style of styles) {
      expect(style.top).toBe(70)
      expect(style.height).toBe(70)
      expect(style.width).toBe(200)
    }
    expect(styles.map((style) => style.left).sort()).toEqual([0, 200])
  })

  it("keys tiles by source and uid so equal uids of two sources both render", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => {})
    const personal = event({
      identity: { source: "personal", uid: "ev-1" },
      startsAt: new Date(2026, 5, 15, 12),
      endsAt: new Date(2026, 5, 15, 13),
    })
    await render(
      <TodayTimeline
        events={[event(), personal]}
        range={range}
        locale="en"
        displayZone={ZONE}
        isToday={false}
        now={new Date(2026, 5, 15, 9, 30)}
        checklistProgress={noChecklistProgress}
        onPressEvent={jest.fn()}
      />,
    )
    await reportTileAreaWidth(400)
    expect(screen.getAllByTestId("today-tile-ev-1")).toHaveLength(2)
    expect(
      errors.mock.calls.some((call) => String(call[0]).includes("same key")),
    ).toBe(false)
    errors.mockRestore()
  })
})
