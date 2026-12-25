import { fireEvent, render, screen } from "@testing-library/react-native"
import { StyleSheet } from "react-native"
import { getAnimatedStyle, type SharedValue } from "react-native-reanimated"

import {
  buildPagePresentation,
  type CalendarEvent,
  pageIndexOfInstant,
  type PagePresentationV1,
} from "@/features/calendar/data"
import i18n from "@/i18n"
import { Colors } from "@/theme"

import {
  ALL_DAY_MAX_ROWS,
  calendarDateHeaderHeight,
  type HeaderPage,
  layoutAllDayLane,
  liveAllDayLaneHeight,
  OwnedCalendarAllDayOverlay,
  OwnedCalendarDateHeader,
  pageAllDayRows,
} from "./owned-calendar-header"

const ZONE = "UTC"

function shared<T>(value: T): SharedValue<T> {
  return { get: () => value } as unknown as SharedValue<T>
}
const WEEK = { mode: "week", firstWeekday: 1 } as const
const INDEX = pageIndexOfInstant(WEEK, new Date("2026-06-15T00:00:00Z"), ZONE)

function dateOnly(uid: string, startDay: string, endDay: string) {
  return {
    version: 1,
    kind: "date-only",
    allDay: true,
    identity: { source: "synced", uid },
    id: uid,
    title: `Event ${uid}`,
    color: "#336699",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
    startDay,
    endDay,
    startsAt: new Date(`${startDay}T00:00:00.000Z`),
    endsAt: new Date(`${endDay}T00:00:00.000Z`),
  } as unknown as CalendarEvent
}

function presentation(
  index: number,
  events: readonly CalendarEvent[] = [],
): PagePresentationV1 {
  return buildPagePresentation({
    space: WEEK,
    index,
    status: "ready",
    events,
    checklist: new Map(),
    environment: {
      locale: "en",
      displayZone: ZONE,
      showWeekends: true,
      scheme: "light",
      increasedContrast: false,
      localizedNoTitle: "(No title)",
      t: i18n.t,
    },
  })
}

/** The weekday strip and the all-day overlay, as the shell stacks them. */
function chrome({
  pages,
  livePage,
  origin = livePage,
  committedAllDayRows,
  registerHeading = jest.fn(),
  pageWidth = 350,
  onAllDayPress = jest.fn(),
  onAllDayOverflow = jest.fn(),
}: {
  pages: readonly HeaderPage[]
  livePage: number
  origin?: number
  committedAllDayRows?: number
  registerHeading?: jest.Mock
  pageWidth?: number
  onAllDayPress?: jest.Mock
  onAllDayOverflow?: jest.Mock
}) {
  const slotSource = {
    livePage: shared(livePage),
    activeGeneration: shared(0),
    generation: 0,
    origin,
    pageWidth,
  }
  return (
    <>
      <OwnedCalendarDateHeader
        registerHeading={registerHeading}
        pages={pages}
        slotSource={slotSource}
        heading="Monday, June 15th, 2026"
        controlSymbol="‹ ›"
        previousPageLabel="Previous week"
        nextPageLabel="Next week"
        onAccessiblePageRequest={jest.fn()}
        todayKey="2026-06-17"
        todayLabel="Today"
      />
      <OwnedCalendarAllDayOverlay
        pages={pages}
        slotSource={slotSource}
        committedAllDayRows={committedAllDayRows}
        onAllDayPress={onAllDayPress}
        onAllDayOverflow={onAllDayOverflow}
      />
    </>
  )
}

function header({
  committed,
  registerHeading,
  pageWidth = 350,
  events = [],
  onAllDayPress = jest.fn(),
  onAllDayOverflow = jest.fn(),
}: {
  committed: boolean
  registerHeading: jest.Mock
  pageWidth?: number
  events?: readonly CalendarEvent[]
  onAllDayPress?: jest.Mock
  onAllDayOverflow?: jest.Mock
}) {
  return chrome({
    pages: [
      { presentation: presentation(INDEX, events), index: INDEX, committed },
    ],
    livePage: INDEX,
    registerHeading,
    pageWidth,
    onAllDayPress,
    onAllDayOverflow,
  })
}

const headerHeight = () =>
  StyleSheet.flatten(
    screen.getByTestId("owned-calendar-date-header").props.style,
  ).height
const readAnimatedStyle = getAnimatedStyle as unknown as (
  node: unknown,
) => Record<string, unknown>

/** The overlay's static style with its live (UI-thread) height on top. */
const overlayStyle = () => {
  const overlay = screen.getByTestId("owned-calendar-all-day-overlay", {
    includeHiddenElements: true,
  })
  return {
    ...StyleSheet.flatten(overlay.props.style),
    ...readAnimatedStyle(overlay),
  } as Record<string, unknown>
}
const overlayHeight = () => overlayStyle().height

// Jest's window reports a font scale of 2: the lane caps its text at 1.25×,
// so 22pt rows, a 2pt gap and 4pt padding above and below.
const ONE_ROW = 30
const TWO_ROWS = 54

describe("OwnedCalendarDateHeader", () => {
  it("unregisters every committed heading when its page stops being committed", async () => {
    const cleanups: jest.Mock[] = []
    const registerHeading = jest.fn(() => {
      const cleanup = jest.fn()
      cleanups.push(cleanup)
      return cleanup
    })
    const view = await render(header({ committed: true, registerHeading }))
    expect(registerHeading).toHaveBeenCalledTimes(7)

    await view.rerender(header({ committed: false, registerHeading }))
    expect(cleanups).toHaveLength(7)
    for (const cleanup of cleanups) expect(cleanup).toHaveBeenCalledTimes(1)

    await view.unmount()
    expect(registerHeading).toHaveBeenCalledTimes(7)
  })

  it("unregisters the committed headings on unmount", async () => {
    const cleanup = jest.fn()
    const registerHeading = jest.fn(() => cleanup)
    const view = await render(header({ committed: true, registerHeading }))

    await view.unmount()

    expect(cleanup).toHaveBeenCalledTimes(7)
  })

  it("lets Explore-by-Touch reach the headings through the strip", async () => {
    await render(header({ committed: true, registerHeading: jest.fn() }))
    expect(screen.getByTestId("owned-calendar-date-header-strip")).toHaveProp(
      "pointerEvents",
      "box-none",
    )
  })

  it("scales the day numeral with a split-screen badge", async () => {
    await render(
      header({ committed: true, registerHeading: jest.fn(), pageWidth: 182 }),
    )
    // 182 / 7 − 2 = 24pt badge → a 15pt numeral (20pt in the full 32pt badge).
    expect(
      StyleSheet.flatten(screen.getByText("15").props.style).fontSize,
    ).toBe(15)
  })

  it("lets the badge centre the day numeral instead of stretching it", async () => {
    await render(header({ committed: true, registerHeading: jest.fn() }))
    const style = StyleSheet.flatten(screen.getByText("15").props.style)
    // A full-height line box pins the numeral to the badge's top on iOS,
    // where `textAlignVertical` does not exist.
    expect(style.height).toBeUndefined()
    expect(style).toMatchObject({ fontSize: 20, lineHeight: 24 })
  })

  describe("all-day lane", () => {
    const pageKey = presentation(INDEX).pageKey
    const laneId = `owned-calendar-all-day-lane-${pageKey}`

    it("adds no lane and no height to a timed-only week", async () => {
      await render(header({ committed: true, registerHeading: jest.fn() }))
      expect(screen.queryByTestId(laneId)).toBeNull()
      expect(headerHeight()).toBe(56)
      expect(overlayHeight()).toBe(0)
      // Closed, the overlay lets touches and screen readers through, and
      // draws no hairline over the weekday strip's own.
      const overlay = screen.getByTestId("owned-calendar-all-day-overlay", {
        includeHiddenElements: true,
      })
      expect(overlay).toHaveProp("pointerEvents", "none")
      expect(overlay).toHaveProp("accessibilityElementsHidden", true)
      expect(overlay).toHaveProp(
        "importantForAccessibility",
        "no-hide-descendants",
      )
      expect(overlayStyle().borderBottomWidth).toBe(0)
    })

    it("keeps the weekday strip at a constant height and floats the lane below it", async () => {
      expect(calendarDateHeaderHeight(1)).toBe(56)
      expect(calendarDateHeaderHeight(5)).toBe(calendarDateHeaderHeight(1.2))
      const view = await render(
        header({ committed: true, registerHeading: jest.fn() }),
      )
      for (const events of [
        [],
        [dateOnly("one", "2026-06-16", "2026-06-17")],
        [
          dateOnly("one", "2026-06-16", "2026-06-17"),
          dateOnly("two", "2026-06-16", "2026-06-17"),
        ],
      ]) {
        await view.rerender(
          header({ committed: true, registerHeading: jest.fn(), events }),
        )
        expect(headerHeight()).toBe(56)
        expect(overlayStyle()).toMatchObject({
          position: "absolute",
          top: 56,
          left: 0,
          right: 0,
          zIndex: 2,
          overflow: "hidden",
          height: [0, ONE_ROW, TWO_ROWS][events.length],
        })
      }
      // Open, the opaque drawer takes the touches between its pills.
      const overlay = screen.getByTestId("owned-calendar-all-day-overlay")
      expect(overlay).toHaveProp("pointerEvents", "auto")
      expect(overlay).toHaveProp("accessibilityElementsHidden", false)
      expect(overlayStyle().borderBottomWidth).toBe(StyleSheet.hairlineWidth)
    })

    it("renders a multi-day all-day event as one spanning bar and opens it on press", async () => {
      const onAllDayPress = jest.fn()
      await render(
        header({
          committed: true,
          registerHeading: jest.fn(),
          events: [dateOnly("exams", "2026-06-16", "2026-06-18")],
          onAllDayPress,
        }),
      )
      expect(screen.getByTestId(laneId)).toBeOnTheScreen()
      expect(headerHeight()).toBe(56)
      expect(overlayHeight()).toBe(ONE_ROW)

      const bar = screen.getByTestId("owned-calendar-all-day-2026-06-16-exams")
      expect(StyleSheet.flatten(bar.props.style)).toMatchObject({
        borderRadius: 4,
        borderWidth: 0,
      })
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-all-day-2026-06-16-exams-border")
            .props.style,
        ),
      ).toMatchObject({
        position: "absolute",
        borderRadius: 4,
        borderWidth: 1,
        borderStartWidth: 0,
      })
      expect(
        screen.queryByTestId("owned-calendar-all-day-2026-06-17-exams"),
      ).toBeNull()
      expect(
        screen.queryByTestId("owned-calendar-all-day-2026-06-18-exams"),
      ).toBeNull()

      const pills = screen.getAllByRole("button", { name: /Event exams/ })
      expect(pills).toHaveLength(1)
      await fireEvent.press(bar)
      expect(onAllDayPress).toHaveBeenCalledWith(
        expect.objectContaining({ uid: "exams" }),
      )
      expect(screen.getByText("Event exams")).toHaveProp(
        "maxFontSizeMultiplier",
        1.25,
      )
    })

    it("crosses out and empties a cancelled all-day event", async () => {
      await render(
        header({
          committed: true,
          registerHeading: jest.fn(),
          events: [
            { ...dateOnly("off", "2026-06-16", "2026-06-18"), canceled: true },
          ],
        }),
      )
      expect(
        StyleSheet.flatten(screen.getByText("Event off").props.style),
      ).toMatchObject({ textDecorationLine: "line-through" })
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-all-day-2026-06-16-off").props
            .style,
        ).backgroundColor,
      ).toBe(Colors.light.calendarChrome)
      expect(
        screen.getByRole("button", { name: /^Cancelled, Event off/ }),
      ).toBeOnTheScreen()
    })

    it("opens the lane 1:1 with the swipe from an empty week to a busy one, and closes it on the way back", async () => {
      const emptyWeek = presentation(INDEX + 1, [])
      const busyWeek = presentation(INDEX, [
        dateOnly("first", "2026-06-16", "2026-06-18"),
        dateOnly("second", "2026-06-16", "2026-06-18"),
      ])
      const at = (busyCommitted: boolean, livePage: number) =>
        chrome({
          pages: [
            { presentation: busyWeek, index: INDEX, committed: busyCommitted },
            {
              presentation: emptyWeek,
              index: INDEX + 1,
              committed: !busyCommitted,
            },
          ],
          livePage,
          origin: INDEX + 1,
        })
      const view = await render(at(false, INDEX + 1))
      expect(overlayHeight()).toBe(0)
      for (const [live, expected] of [
        [INDEX + 0.75, TWO_ROWS * 0.25],
        [INDEX + 0.5, TWO_ROWS * 0.5],
        [INDEX + 0.1, TWO_ROWS * 0.9],
        [INDEX, TWO_ROWS],
      ] as const) {
        await view.rerender(at(false, live))
        expect(headerHeight()).toBe(56)
        expect(overlayHeight()).toBeCloseTo(expected)
      }
      // The empty week stays closed and inert until the busy one settles.
      expect(
        screen.getByTestId("owned-calendar-all-day-overlay", {
          includeHiddenElements: true,
        }),
      ).toHaveProp("pointerEvents", "none")
      await view.rerender(at(true, INDEX))
      expect(overlayHeight()).toBe(TWO_ROWS)
      expect(screen.getByTestId("owned-calendar-all-day-overlay")).toHaveProp(
        "pointerEvents",
        "auto",
      )

      // And back: the lane retracts with the finger.
      for (const [live, expected] of [
        [INDEX + 0.25, TWO_ROWS * 0.75],
        [INDEX + 0.5, TWO_ROWS * 0.5],
        [INDEX + 1, 0],
      ] as const) {
        await view.rerender(at(true, live))
        expect(headerHeight()).toBe(56)
        expect(overlayHeight()).toBeCloseTo(expected)
      }
    })

    it("stays closed while swiping between two timed-only weeks, and stays open between two busy ones", async () => {
      const busy = [
        dateOnly("before", "2026-06-02", "2026-06-03"),
        dateOnly("after", "2026-06-30", "2026-07-01"),
      ]
      const pages = (committedOffset: number) =>
        [-2, -1, 0, 1, 2].map((offset) => ({
          presentation: presentation(INDEX + offset, busy),
          index: INDEX + offset,
          committed: offset === committedOffset,
        }))
      const at = (livePage: number, committedOffset = 0) =>
        chrome({ pages: pages(committedOffset), livePage, origin: INDEX })
      const view = await render(at(INDEX))
      // INDEX−1, INDEX and INDEX+1 have no all-day event.
      for (const live of [INDEX - 0.7, INDEX - 0.3, INDEX + 0.4, INDEX + 1]) {
        await view.rerender(at(live))
        expect(headerHeight()).toBe(56)
        expect(overlayHeight()).toBe(0)
      }
      // The weekday strip's height is a plain static style: nothing animates it.
      const styles = [
        screen.getByTestId("owned-calendar-date-header").props.style,
      ].flat(Infinity)
      expect(
        styles.filter(
          (style) =>
            style !== null &&
            typeof style === "object" &&
            ("viewDescriptors" in style || "initial" in style),
        ),
      ).toEqual([])
      // Past the last empty week the lane opens with the finger.
      await view.rerender(at(INDEX + 1.5))
      expect(overlayHeight()).toBeCloseTo(ONE_ROW / 2)
      await view.rerender(at(INDEX + 2, 2))
      expect(overlayHeight()).toBe(ONE_ROW)

      // Two busy weeks side by side: the lane holds its height every frame.
      const twoRows = [
        dateOnly("a", "2026-06-15", "2026-06-16"),
        dateOnly("b", "2026-06-15", "2026-06-16"),
        dateOnly("c", "2026-06-22", "2026-06-23"),
        dateOnly("d", "2026-06-22", "2026-06-23"),
      ]
      const busyPages = (committedOffset: number) =>
        [0, 1].map((offset) => ({
          presentation: presentation(INDEX + offset, twoRows),
          index: INDEX + offset,
          committed: offset === committedOffset,
        }))
      await view.unmount()
      const busyView = await render(
        chrome({ pages: busyPages(0), livePage: INDEX }),
      )
      for (const live of [INDEX, INDEX + 0.3, INDEX + 0.8, INDEX + 1]) {
        await busyView.rerender(
          chrome({ pages: busyPages(0), livePage: live, origin: INDEX }),
        )
        expect(overlayHeight()).toBe(TWO_ROWS)
      }
    })

    it("rests at the settled page's rows when a distant jump leaves no mounted page committed", async () => {
      // Today or the date picker jumped more than two pages: the settled
      // page is outside the mounted window until the pager settles, and a
      // mounted neighbour has two all-day rows.
      const busy = [
        dateOnly("first", "2026-07-13", "2026-07-15"),
        dateOnly("second", "2026-07-14", "2026-07-16"),
      ]
      const at = (livePage: number) =>
        chrome({
          pages: [2, 3, 4, 5, 6].map((offset) => ({
            presentation: presentation(INDEX + offset, busy),
            index: INDEX + offset,
            committed: false,
          })),
          committedAllDayRows: 0,
          livePage,
          origin: INDEX + 4,
        })
      // The neighbour really has two rows: unsized, it would open the lane.
      expect(
        pageAllDayRows({
          presentation: presentation(INDEX + 4, busy),
          index: INDEX + 4,
          committed: false,
        }),
      ).toBe(2)
      const view = await render(at(INDEX + 4))
      // Before the jump lands, the live page is outside the mounted window.
      for (const live of [INDEX - 3, INDEX + 1.5, INDEX + 7, Number.NaN]) {
        await view.rerender(at(live))
        expect(headerHeight()).toBe(56)
        expect(overlayHeight()).toBe(0)
      }
      expect(
        screen.getByTestId("owned-calendar-all-day-overlay", {
          includeHiddenElements: true,
        }),
      ).toHaveProp("pointerEvents", "none")
    })

    it("interpolates the live lane height only inside the mounted window, once adopted", () => {
      const track = { base: 10, heights: [0, 46, 46, 0], committed: 26 }
      expect(liveAllDayLaneHeight(track, 10, true)).toBe(0)
      expect(liveAllDayLaneHeight(track, 10.5, true)).toBe(23)
      expect(liveAllDayLaneHeight(track, 11.5, true)).toBe(46)
      expect(liveAllDayLaneHeight(track, 12.25, true)).toBeCloseTo(34.5)
      expect(liveAllDayLaneHeight(track, 13, true)).toBe(0)
      // Outside the window, before adoption, or with nothing mounted.
      expect(liveAllDayLaneHeight(track, 9.9, true)).toBe(26)
      expect(liveAllDayLaneHeight(track, 13.1, true)).toBe(26)
      expect(liveAllDayLaneHeight(track, Number.NaN, true)).toBe(26)
      expect(liveAllDayLaneHeight(track, 11, false)).toBe(26)
      expect(
        liveAllDayLaneHeight({ base: 0, heights: [], committed: 0 }, 0, true),
      ).toBe(0)
    })

    it("folds a crowded day into a +N pill that opens the chooser", async () => {
      const onAllDayOverflow = jest.fn()
      const events = ["a", "b", "c", "d"].map((uid) =>
        dateOnly(uid, "2026-06-15", "2026-06-16"),
      )
      await render(
        header({
          committed: true,
          registerHeading: jest.fn(),
          events,
          onAllDayOverflow,
        }),
      )
      const column = presentation(INDEX, events).columns[0]!
      const visible = ALL_DAY_MAX_ROWS - 1
      // A week's pill names its day: the lane alone does not say which.
      const more = screen.getByRole("button", {
        name: `${column.header.label}, ${events.length - visible} more all-day events`,
      })
      expect(screen.getByText(`+${events.length - visible}`)).toBeOnTheScreen()
      await fireEvent.press(more)
      expect(onAllDayOverflow).toHaveBeenCalledWith(column.allDayTiles)
    })

    it("never draws a +N pill over a bar on a column that overflows with two events", () => {
      // S blocks P's top row on Monday-Tuesday, A takes Wednesday's bottom row
      // because X holds Thursday's top row: Wednesday holds only A and P, yet P
      // does not fit, so its "+1" used to land on top of A's bar.
      const events = [
        dateOnly("S", "2026-06-15", "2026-06-17"),
        dateOnly("A", "2026-06-17", "2026-06-19"),
        dateOnly("X", "2026-06-18", "2026-06-21"),
        dateOnly("P", "2026-06-16", "2026-06-18"),
        dateOnly("B", "2026-06-20", "2026-06-21"),
      ]
      const { spans, overflows } = layoutAllDayLane(
        presentation(INDEX, events).columns,
      )
      const cells = new Set(
        spans.flatMap((span) =>
          Array.from(
            { length: span.endColumn - span.startColumn + 1 },
            (_, offset) => `${span.row}:${span.startColumn + offset}`,
          ),
        ),
      )
      expect(overflows.length).toBeGreaterThan(0)
      for (const badge of overflows)
        expect(cells.has(`${badge.row}:${badge.columnIndex}`)).toBe(false)
      // Every event is either drawn or counted on each day it covers.
      for (const [col, column] of presentation(
        INDEX,
        events,
      ).columns.entries()) {
        const drawn = spans.filter(
          (span) => span.startColumn <= col && col <= span.endColumn,
        ).length
        const counted =
          overflows.find((badge) => badge.columnIndex === col)?.overflow ?? 0
        expect(drawn + counted).toBe(column.allDayTiles.length)
      }
    })

    it("announces the lane in reading order, day by day", async () => {
      const events = [
        dateOnly("late", "2026-06-19", "2026-06-20"),
        dateOnly("long", "2026-06-16", "2026-06-19"),
        dateOnly("early", "2026-06-15", "2026-06-16"),
      ]
      await render(
        header({ committed: true, registerHeading: jest.fn(), events }),
      )
      expect(
        screen
          .getAllByRole("button", { name: /^Event / })
          .map((node) => node.props.accessibilityLabel.split(",")[0]),
      ).toEqual(["Event early", "Event long", "Event late"])
    })

    it("names the day of a one-day all-day bar in Week", async () => {
      await render(
        header({
          committed: true,
          registerHeading: jest.fn(),
          events: [dateOnly("holiday", "2026-06-17", "2026-06-18")],
        }),
      )
      const label = presentation(INDEX).columns[2]!.header.label
      expect(
        screen.getByRole("button", {
          name: `Event holiday, All day, ${label} `,
        }),
      ).toBeOnTheScreen()
    })

    it("gives the outer rows vertical touch slop without overlapping rows", async () => {
      await render(
        header({
          committed: true,
          registerHeading: jest.fn(),
          events: [
            dateOnly("one", "2026-06-15", "2026-06-16"),
            dateOnly("two", "2026-06-15", "2026-06-16"),
          ],
        }),
      )
      const hitSlop = (uid: string) =>
        screen.getByTestId(`owned-calendar-all-day-2026-06-15-${uid}`).props
          .hitSlop
      const slops = [hitSlop("one"), hitSlop("two")]
      expect(slops).toContainEqual({ top: 4, bottom: 0 })
      expect(slops).toContainEqual({ top: 0, bottom: 4 })
      // The slop never reaches outside the clipped lane, where no touch lands.
      const lane = StyleSheet.flatten(screen.getByTestId(laneId).props.style)
      for (const uid of ["one", "two"]) {
        const slot = StyleSheet.flatten(
          screen.getByTestId(`owned-calendar-all-day-2026-06-15-${uid}`).parent
            ?.props.style,
        )
        expect(slot.top).toBeGreaterThanOrEqual(0)
        expect(slot.top + slot.height).toBeLessThanOrEqual(lane.height)
      }
    })

    it("keeps an unsettled page's pills silent and inert", async () => {
      const onAllDayPress = jest.fn()
      await render(
        header({
          committed: false,
          registerHeading: jest.fn(),
          events: [dateOnly("exams", "2026-06-16", "2026-06-17")],
          onAllDayPress,
        }),
      )
      const pill = screen.getByTestId(
        "owned-calendar-all-day-2026-06-16-exams",
        { includeHiddenElements: true },
      )
      expect(pill).toHaveProp("accessible", false)
      await fireEvent.press(pill)
      expect(onAllDayPress).not.toHaveBeenCalled()
    })
  })
})
