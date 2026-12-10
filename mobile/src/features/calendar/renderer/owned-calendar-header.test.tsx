import { fireEvent, render, screen } from "@testing-library/react-native"
import { StyleSheet } from "react-native"
import type { SharedValue } from "react-native-reanimated"

import {
  buildPagePresentation,
  type CalendarEvent,
  pageIndexOfInstant,
  type PagePresentationV1,
} from "@/features/calendar/data"
import i18n from "@/i18n"

import {
  ALL_DAY_MAX_ROWS,
  OwnedCalendarDateHeader,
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
  return (
    <OwnedCalendarDateHeader
      registerHeading={registerHeading}
      pages={[
        { presentation: presentation(INDEX, events), index: INDEX, committed },
      ]}
      slotSource={{
        livePage: shared(INDEX),
        activeGeneration: shared(0),
        generation: 0,
        origin: INDEX,
        pageWidth,
      }}
      heading="Monday, June 15th, 2026"
      controlSymbol="‹ ›"
      previousPageLabel="Previous week"
      nextPageLabel="Next week"
      onAccessiblePageRequest={jest.fn()}
      todayKey="2026-06-17"
      todayLabel="Today"
      onAllDayPress={onAllDayPress}
      onAllDayOverflow={onAllDayOverflow}
    />
  )
}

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

  describe("all-day lane", () => {
    const pageKey = presentation(INDEX).pageKey
    const laneId = `owned-calendar-all-day-lane-${pageKey}`

    it("adds no lane and no height to a timed-only week", async () => {
      await render(header({ committed: true, registerHeading: jest.fn() }))
      expect(screen.queryByTestId(laneId)).toBeNull()
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-date-header").props.style,
        ).minHeight,
      ).toBe(56)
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
      const style = StyleSheet.flatten(
        screen.getByTestId("owned-calendar-date-header").props.style,
      )
      expect(style.minHeight).toBeGreaterThan(56)

      const bar = screen.getByTestId("owned-calendar-all-day-2026-06-16-exams")
      expect(
        screen.queryByTestId("owned-calendar-all-day-2026-06-17-exams"),
      ).toBeNull()
      expect(
        screen.queryByTestId("owned-calendar-all-day-2026-06-18-exams"),
      ).toBeNull()

      const pills = screen.getAllByRole("button", { name: /Event exams/ })
      expect(pills).toHaveLength(1)
      await fireEvent.press(bar)
      expect(onAllDayPress).toHaveBeenCalledWith("exams")
      expect(screen.getByText("Event exams")).toHaveProp(
        "maxFontSizeMultiplier",
        1.25,
      )
    })

    it("collapses the all-day lane to zero height on an empty committed week even when an adjacent mounted week has all-day events", async () => {
      const emptyWeek = presentation(INDEX + 1, [])
      const busyWeek = presentation(INDEX, [
        dateOnly("exams", "2026-06-16", "2026-06-18"),
      ])
      const view = await render(
        <OwnedCalendarDateHeader
          registerHeading={jest.fn()}
          pages={[
            { presentation: busyWeek, index: INDEX, committed: false },
            { presentation: emptyWeek, index: INDEX + 1, committed: true },
          ]}
          moving={false}
          slotSource={{
            livePage: shared(INDEX + 1),
            activeGeneration: shared(0),
            generation: 0,
            origin: INDEX + 1,
            pageWidth: 350,
          }}
          heading="Monday, June 22nd, 2026"
          controlSymbol="‹ ›"
          previousPageLabel="Previous week"
          nextPageLabel="Next week"
          onAccessiblePageRequest={jest.fn()}
          todayKey="2026-06-17"
          todayLabel="Today"
          onAllDayPress={jest.fn()}
          onAllDayOverflow={jest.fn()}
        />,
      )
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-date-header").props.style,
        ).minHeight,
      ).toBe(56)

      // While panning/springing, mounted pages keep lane height so pills never clip.
      await view.rerender(
        <OwnedCalendarDateHeader
          registerHeading={jest.fn()}
          pages={[
            { presentation: busyWeek, index: INDEX, committed: false },
            { presentation: emptyWeek, index: INDEX + 1, committed: true },
          ]}
          moving
          slotSource={{
            livePage: shared(INDEX + 0.5),
            activeGeneration: shared(0),
            generation: 0,
            origin: INDEX + 1,
            pageWidth: 350,
          }}
          heading="Monday, June 22nd, 2026"
          controlSymbol="‹ ›"
          previousPageLabel="Previous week"
          nextPageLabel="Next week"
          onAccessiblePageRequest={jest.fn()}
          todayKey="2026-06-17"
          todayLabel="Today"
          onAllDayPress={jest.fn()}
          onAllDayOverflow={jest.fn()}
        />,
      )
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-date-header").props.style,
        ).minHeight,
      ).toBeGreaterThan(56)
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
      const more = screen.getByRole("button", {
        name: `${events.length - visible} more all-day events`,
      })
      expect(screen.getByText(`+${events.length - visible}`)).toBeOnTheScreen()
      await fireEvent.press(more)
      expect(onAllDayOverflow).toHaveBeenCalledWith(column.allDayTiles)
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
