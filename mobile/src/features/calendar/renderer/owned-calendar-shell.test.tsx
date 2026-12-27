import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native"
import { type ComponentProps, type ComponentRef, createRef } from "react"
import {
  AccessibilityInfo,
  AppState,
  Platform,
  type ScrollView,
  StyleSheet,
  Text,
} from "react-native"
import { GestureHandlerRootView, State } from "react-native-gesture-handler"
import {
  fireGestureHandler,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils"
import * as Reanimated from "react-native-reanimated"

import {
  buildPagePresentation,
  type CalendarTimelineMode,
  DEFAULT_PIXELS_PER_HOUR,
  eventKey,
  HOURS_COLUMN_WIDTH,
  MAX_PIXELS_PER_HOUR,
  MIN_PIXELS_PER_HOUR,
  type PageIndex,
  pageIndexOfInstant,
  pageKey,
  type PagePresentationV1,
  type PagePresenter,
  type TimedCalendarEventV1,
} from "@/features/calendar/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import i18n from "@/i18n"
import { accessibilityProbeFixture } from "@/test-support/owned-calendar/accessibility-probe"
import {
  flushUiThread,
  holdPagerSprings,
  pagerPanHandlers,
  placeCalendarPager,
} from "@/test-support/owned-calendar/pager-driver"
import { usePlatform } from "@/test-support/platform"
import { inSeries } from "@/test-support/weekly-series"
import { Colors, resolveEventAppearance } from "@/theme"

import {
  OwnedCalendarShell,
  type OwnedCalendarShellHandle,
} from "./owned-calendar-shell"

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}))
jest.mock("@/hooks/use-reduced-motion", () => ({
  useReducedMotion: jest.fn(() => false),
}))
let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 400,
    height: 800,
    scale: 1,
    fontScale: mockFontScale,
  }),
}))

// Every render's canvas props, passed through to the real canvas.
const mockCanvasProps: Record<string, unknown>[] = []
jest.mock("./owned-calendar-canvas", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createElement } = require("react") as typeof import("react")
  const actual = jest.requireActual("./owned-calendar-canvas")
  return {
    ...actual,
    OwnedCalendarCanvas: (props: Record<string, unknown>) => {
      mockCanvasProps.push(props)
      return createElement(actual.OwnedCalendarCanvas, props)
    },
  }
})

// The handlers that each drawn page got, passed through to the real page.
const mockPageHandlers = new Set<unknown>()
jest.mock("./owned-calendar-page", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createElement } = require("react") as typeof import("react")
  const actual = jest.requireActual("./owned-calendar-page")
  return {
    ...actual,
    CalendarPage: (props: Record<string, unknown>) => {
      mockPageHandlers.add(props.handlers)
      return createElement(actual.CalendarPage, props)
    },
  }
})

const mockUseColorScheme = useColorScheme as jest.Mock

type ShellProps = ComponentProps<typeof OwnedCalendarShell>

const ZONE = "UTC"
const ANCHOR = new Date("2026-06-15T00:00:00.000Z")
const WEEK = { mode: "week", firstWeekday: 1 } as const
const ANCHOR_INDEX = pageIndexOfInstant(WEEK, ANCHOR, ZONE)
const ANCHOR_PAGE = pageKey(WEEK, ANCHOR_INDEX)
const HIDDEN = { includeHiddenElements: true }

function renderedTop(style: Parameters<typeof StyleSheet.flatten>[0]) {
  const flat = StyleSheet.flatten(style) as {
    top?: number
    transform?: { translateY?: number }[]
  }
  const transforms = flat.transform
  return (
    Number(flat.top ?? 0) +
    (transforms ?? []).reduce(
      (sum, transform) => sum + (transform.translateY ?? 0),
      0,
    )
  )
}

function presenter({
  mode = "week",
  firstWeekday = 1,
  events = [],
  checklist = new Map(),
  showWeekends = true,
  increasedContrast = false,
}: {
  mode?: CalendarTimelineMode
  firstWeekday?: ShellProps["firstWeekday"]
  events?: readonly TimedCalendarEventV1[]
  checklist?: Parameters<typeof buildPagePresentation>[0]["checklist"]
  showWeekends?: boolean
  increasedContrast?: boolean
} = {}): PagePresenter {
  const space = { mode, firstWeekday } as const
  const pages = new Map<PageIndex, PagePresentationV1>()
  return (index) => {
    const cached = pages.get(index)
    if (cached !== undefined) return cached
    const page = buildPagePresentation({
      space,
      index,
      status: "ready",
      events,
      checklist,
      environment: {
        locale: "en",
        displayZone: ZONE,
        showWeekends,
        scheme: "light",
        increasedContrast,
        localizedNoTitle: "(No title)",
        t: i18n.t,
      },
    })
    pages.set(index, page)
    return page
  }
}

async function focusEvent(uid: string) {
  const observer = screen.getByTestId(`owned-calendar-focus-observer-${uid}`)
  await fireEvent(observer, "onAccessibilityFocused", {
    nativeEvent: {
      identity: observer.props.identity,
      dateKey: observer.props.dateKey,
      pageKey: observer.props.pageKey,
    },
  })
}

function timedEvent(
  uid: string,
  startsAt: string,
  endsAt: string,
  title = uid,
): TimedCalendarEventV1 {
  return {
    version: 1,
    kind: "timed",
    allDay: false,
    identity: { source: "synced", uid },
    id: uid,
    title,
    color: "#112233",
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    location: "B12",
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "calendar-1",
  }
}

describe("OwnedCalendarShell", () => {
  const onDateCommitted = jest.fn()
  const onVerticalOffsetSettled = jest.fn()
  const onZoomSettled = jest.fn()
  const props = {
    heading: "Monday, June 15th, 2026",
    mode: "week" as const,
    anchor: ANCHOR,
    displayZone: ZONE,
    locale: "en" as const,
    firstWeekday: 1 as const,
    showWeekends: true,
    currentDate: new Date("2026-06-17T12:00:00.000Z"),
    uses24HourClock: true,
    initialVerticalOffset: 0,
    initialPixelsPerHour: 60,
    onDateCommitted,
    onVerticalOffsetSettled,
    onZoomSettled,
  }
  const shell = (overrides: Partial<ShellProps> = {}) => (
    <GestureHandlerRootView>
      <OwnedCalendarShell {...props} presentPage={presenter()} {...overrides} />
    </GestureHandlerRootView>
  )
  const renderPlaced = async (element: ReturnType<typeof shell>) => {
    const view = await render(element)
    const pager = await placeCalendarPager()
    return { view, pager }
  }
  const scrollEvent = (y: number, top = 0, bottom = 0) => ({
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentInset: { top, bottom, left: 0, right: 0 },
      contentSize: { width: 320, height: 1441 },
      layoutMeasurement: { width: 320, height: 500 },
    },
  })
  const timedViewportLayout = (width: number, height = 500) => ({
    nativeEvent: {
      layout: { x: 0, y: 0, width: width + HOURS_COLUMN_WIDTH, height },
    },
  })

  /** The horizontal place of a page's recycled slot (`testID` inside it). */
  const slotTranslateX = (testID: string) => {
    let node = screen.getByTestId(testID, HIDDEN).parent
    while (node !== null) {
      const flat = StyleSheet.flatten(node.props.style) as
        | { transform?: { translateX?: number }[] }
        | undefined
      const translateX = flat?.transform?.[0]?.translateX
      if (translateX !== undefined) return translateX
      node = node.parent
    }
    throw new Error(`No pager slot around ${testID}`)
  }
  /** Where the header slot and the page slot of `key` sit; they move in lockstep. */
  const slotPlaces = (key: string = ANCHOR_PAGE) => ({
    header: slotTranslateX(`owned-calendar-date-header-slot-${key}`),
    page: slotTranslateX(`owned-calendar-page-${key}`),
  })
  const committedDates = () =>
    onDateCommitted.mock.calls.map(([date]: [Date]) =>
      date.toISOString().slice(0, 10),
    )

  /** A finger held on the pager after dragging `pages` (positive = forward). */
  const holdPan = async (pages: number, pageWidth: number) => {
    const pan = pagerPanHandlers()
    await act(async () => {
      pan.onBegin({})
      pan.onStart({ translationX: 0 })
      pan.onUpdate({ translationX: -pages * pageWidth })
    })
    return {
      drag: (to: number) =>
        act(async () => pan.onUpdate({ translationX: -to * pageWidth })),
      release: async (to: number, velocity = 0, success = true) => {
        await act(async () => {
          pan.onEnd(
            {
              translationX: -to * pageWidth,
              velocityX: -velocity * pageWidth,
            },
            success,
          )
          pan.onFinalize({}, success)
        })
        await flushUiThread()
      },
    }
  }

  const firePinch = (finalState: State = State.END) => {
    fireGestureHandler(getByGestureTestId("owned-calendar-pinch"), [
      { state: State.BEGAN, numberOfPointers: 1 },
      {
        state: State.ACTIVE,
        numberOfPointers: 2,
        focalX: 160,
        focalY: 250,
        scale: 1,
      },
      {
        state: State.ACTIVE,
        numberOfPointers: 2,
        focalX: 160,
        focalY: 250,
        scale: 1.1,
      },
      { state: finalState, numberOfPointers: 1 },
    ])
  }

  const fireNativeOwnerStart = (
    owner: "owned-calendar-native-scroll" | "owned-calendar-native-pager",
  ) => {
    fireGestureHandler(getByGestureTestId(owner), [
      { state: State.BEGAN, numberOfPointers: 1 },
      { state: State.ACTIVE, numberOfPointers: 1 },
    ])
  }

  /** The pinch's handlers, for a gesture held between its start and its end. */
  const pinchHandlers = () =>
    (
      getByGestureTestId("owned-calendar-pinch") as unknown as {
        handlers: {
          onStart: (event: Record<string, unknown>) => void
          onUpdate: (event: Record<string, unknown>) => void
          onEnd: (event: Record<string, unknown>, success: boolean) => void
          onFinalize: (event: Record<string, unknown>, success: boolean) => void
        }
      }
    ).handlers

  const holdPinch = () =>
    act(async () => {
      const pinch = pinchHandlers()
      pinch.onStart({
        focalX: 160,
        focalY: 250,
        scale: 1.1,
        numberOfPointers: 2,
      })
    })

  const accessiblePage = (actionName: "increment" | "decrement") =>
    fireEvent(
      screen.getByTestId("owned-calendar-page-control"),
      "accessibilityAction",
      {
        nativeEvent: { actionName },
      },
    )

  /**
   * The Reanimated Jest mock never runs `useAnimatedReaction`. This records
   * each reaction site's latest registration and runs the ones whose prepared
   * value changed, the way the UI thread does after a shared value write.
   */
  const recordAnimatedReactions = () => {
    const sites = new Map<
      string,
      {
        prepare: () => unknown
        react: (value: unknown, previous: unknown) => void
        last: unknown
      }
    >()
    const spy = jest
      .spyOn(Reanimated, "useAnimatedReaction")
      .mockImplementation((prepare, react) => {
        const key = react.toString()
        const site = sites.get(key)
        sites.set(key, {
          prepare,
          react: react as (value: unknown, previous: unknown) => void,
          last: site === undefined ? prepare() : site.last,
        })
      })
    const flush = () => {
      for (const site of sites.values()) {
        const value = site.prepare()
        if (value === site.last) continue
        const previous = site.last
        site.last = value
        site.react(value, previous)
      }
    }
    return { flush, restore: () => spy.mockRestore() }
  }

  beforeEach(() => {
    mockFontScale = 1
    AppState.currentState = "active"
    jest.clearAllMocks()
    mockUseColorScheme.mockReturnValue("light")
    jest.mocked(useReducedMotion).mockReturnValue(false)
  })

  it("uses one adjustable header control outside the native scroll views", async () => {
    await renderPlaced(shell())

    expect(
      screen.getByRole("adjustable", { name: props.heading }),
    ).toBeOnTheScreen()
    expect(screen.getByTestId("owned-calendar-page-control")).toBe(
      screen.getByRole("adjustable", { name: props.heading }),
    )
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "accessible",
      false,
    )
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "contentInsetAdjustmentBehavior",
      "automatic",
    )
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "removeClippedSubviews",
      false,
    )
  })

  it("keeps a focal scroll beyond the previous native content height through settlement", async () => {
    const reactions = recordAnimatedReactions()
    let nativeOffset = 0
    let allowOverflow = false
    const oldNativeMaximum = 24 * 60 - 500
    // RN iOS clamps scrollTo against current contentSize unless overflow is
    // enabled. Keep that extent stale until after the final pinch frame.
    const nativeScroll = jest
      .spyOn(Reanimated, "scrollTo")
      .mockImplementation((_ref, x, y) => {
        if (x === 0)
          nativeOffset = allowOverflow ? y : Math.min(y, oldNativeMaximum)
      })
    try {
      await renderPlaced(shell())
      const canvas = screen.getByTestId("owned-calendar-canvas")
      allowOverflow = canvas.props.scrollToOverflowEnabled === true
      await fireEvent.scroll(canvas, scrollEvent(0))
      await act(async () =>
        fireNativeOwnerStart("owned-calendar-native-scroll"),
      )
      await fireEvent.scroll(canvas, scrollEvent(490))
      await act(async () => {
        const pinch = pinchHandlers()
        pinch.onStart({
          scale: 1,
          focalX: 160,
          focalY: 250,
          numberOfPointers: 2,
        })
        pinch.onUpdate({
          scale: 2,
          focalX: 160,
          focalY: 250,
          numberOfPointers: 2,
        })
        reactions.flush()
      })
      const desiredOffset = (490 + 250) * 2 - 250
      expect(nativeOffset).toBe(desiredOffset)
      await act(async () => {
        const pinch = pinchHandlers()
        pinch.onEnd({}, true)
        pinch.onFinalize({}, true)
      })
      expect(onZoomSettled).toHaveBeenLastCalledWith(
        expect.objectContaining({
          pixelsPerHour: 120,
          rawOffset: nativeOffset,
        }),
      )
    } finally {
      nativeScroll.mockRestore()
      reactions.restore()
    }
  })

  it("renders a timed class at its actual time and opens its original UID", async () => {
    const onEventPress = jest.fn()
    const onProbeDiagnostic = jest.fn()
    const event = {
      ...timedEvent(
        "original-42",
        "2026-06-15T10:00:00.000Z",
        "2026-06-15T11:00:00.000Z",
        "Maths",
      ),
      id: "compatibility-alias",
    } satisfies TimedCalendarEventV1
    const presentPage = presenter({ events: [event] })

    const { view } = await renderPlaced(
      shell({ presentPage, onEventPress, onProbeDiagnostic }),
    )

    const anchor = screen.getByTestId("owned-calendar-event-original-42")
    await fireEvent(anchor, "layout", {
      nativeEvent: { layout: { x: 4, y: 600, width: 128, height: 60 } },
    })
    expect(onProbeDiagnostic).toHaveBeenCalledWith({
      kind: "target-frame",
      identity: "synced:original-42",
      order: 0,
      frame: { x: 4, y: 600, width: 128, height: 60 },
    })
    expect(StyleSheet.flatten(anchor.props.style)).toMatchObject({
      top: 600,
      height: 60,
    })
    for (const [scale, top, height] of [
      [80, 800, 80],
      [120, 1200, 120],
      [40, 398, 44],
      [60, 600, 60],
    ] as const) {
      await view.rerender(
        shell({ presentPage, onEventPress, initialPixelsPerHour: scale }),
      )
      await view.rerender(
        shell({ presentPage, onEventPress, initialPixelsPerHour: scale }),
      )
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-event-original-42").props.style,
        ),
      ).toMatchObject({ top, height })
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-event-original-42").props.style,
        ).transform,
      ).toBeUndefined()
      await focusEvent("original-42")
      await fireEvent.press(
        screen.getByRole("button", { name: "Maths, 10:00 – 11:00 B12" }),
      )
      expect(onEventPress).toHaveBeenLastCalledWith(
        expect.objectContaining({ uid: "original-42" }),
      )
      expect(
        screen.getAllByRole("button", { name: "Maths, 10:00 – 11:00 B12" }),
      ).toHaveLength(1)
    }
    const tile = screen.getByRole("button", {
      name: "Maths, 10:00 – 11:00 B12",
    })
    expect(tile).toHaveProp("accessibilityHint", "View details")
    expect(screen.getByText("Maths", HIDDEN)).toBeOnTheScreen()
    expect(screen.getByText("B12", HIDDEN)).toBeOnTheScreen()
    await fireEvent.press(tile)
    expect(onEventPress).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "original-42" }),
    )
  })

  it("crosses out and empties a cancelled class", async () => {
    const onEventPress = jest.fn()
    const event: TimedCalendarEventV1 = {
      ...timedEvent(
        "off",
        "2026-06-15T10:00:00.000Z",
        "2026-06-15T11:00:00.000Z",
        "Maths",
      ),
      canceled: true,
    }
    await renderPlaced(
      shell({ presentPage: presenter({ events: [event] }), onEventPress }),
    )
    expect(
      StyleSheet.flatten(screen.getByText("Maths", HIDDEN).props.style),
    ).toMatchObject({ textDecorationLine: "line-through" })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-visual-off", HIDDEN).props.style,
      ).backgroundColor,
    ).toBe(Colors.light.calendarCanvas)
    await fireEvent.press(
      screen.getByRole("button", {
        name: "Cancelled, Maths, 10:00 – 11:00 B12",
      }),
    )
    expect(onEventPress).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "off" }),
    )
  })

  it("draws two dates of one series, and opens the one that was pressed", async () => {
    const practice = (day: string, hour: number): TimedCalendarEventV1 => ({
      ...timedEvent(
        "practice",
        `2026-06-15T${hour}:00:00.000Z`,
        `2026-06-15T${hour + 1}:00:00.000Z`,
      ),
      identity: { source: "personal", uid: "practice", day },
    })
    const events = [practice("2026-06-14", 10), practice("2026-06-15", 12)]
    const onEventPress = jest.fn()
    await renderPlaced(
      shell({ presentPage: presenter({ events }), onEventPress }),
    )
    for (const { identity } of events)
      expect(
        screen.getByTestId(`owned-calendar-event-${eventKey(identity)}`),
      ).toBeOnTheScreen()
    const [, second] = screen.getAllByRole("button")
    await fireEvent.press(second!)
    expect(onEventPress.mock.calls).toEqual([[events[1]?.identity]])
  })

  describe("the symbol of an event that repeats", () => {
    const practice = (
      uid: string,
      from: string,
      to: string,
      isInSeries = true,
      title = "Basket du jeudi soir",
      location?: string,
    ): TimedCalendarEventV1 => ({
      ...timedEvent(
        uid,
        `2026-06-15T${from}:00.000Z`,
        `2026-06-15T${to}:00.000Z`,
        title,
      ),
      identity: { source: "personal", uid },
      location,
      ...(isInSeries && { series: inSeries() }),
    })
    const show = (mode: "day" | "week", ...events: TimedCalendarEventV1[]) =>
      renderPlaced(
        shell({
          mode,
          presentPage: presenter({ mode, events }),
          onEventPress: jest.fn(),
        }),
      )
    const symbol = (uid: string) =>
      screen.queryByTestId(`calendar-tile-repeat-personal:${uid}`, HIDDEN)

    it("is on its tile alone, and a screen reader hears it", async () => {
      await show(
        "day",
        practice("weekly", "10:00", "12:00"),
        practice("once", "14:00", "16:00", false),
      )
      expect(symbol("weekly")).toBeOnTheScreen()
      expect(symbol("once")).toBeNull()
      const [weekly, once] = screen.getAllByRole("button")
      expect(weekly?.props.accessibilityLabel).toMatch(/repeats/)
      expect(once?.props.accessibilityLabel).not.toMatch(/repeats/)
    })

    it("leaves a tile too short or too narrow to its title, and is still heard", async () => {
      await show("day", practice("short", "10:00", "10:10"))
      expect(symbol("short")).toBeNull()
      expect(
        screen.getAllByRole("button")[0]?.props.accessibilityLabel,
      ).toMatch(/repeats/)

      // Two at the same hour, in a week of seven days.
      await cleanup()
      await show(
        "week",
        practice("weekly", "10:00", "12:00"),
        practice("other", "10:00", "12:00", false),
      )
      expect(symbol("weekly")).toBeNull()
    })

    describe("on an iPhone, in a week of five days", () => {
      usePlatform("ios")

      const showTitle = async (
        width: number,
        minutes: string,
        title: string,
        location?: string,
      ) => {
        await render(
          shell({
            presentPage: presenter({
              showWeekends: false,
              events: [
                practice(
                  "weekly",
                  "10:00",
                  `10:${minutes}`,
                  true,
                  title,
                  location,
                ),
              ],
            }),
            showWeekends: false,
            onEventPress: jest.fn(),
          }),
        )
        await placeCalendarPager({ width })
        return within(
          screen.getByTestId("owned-calendar-visual-weekly", HIDDEN),
        ).getAllByText(/./, HIDDEN)[0]?.props.children as unknown
      }

      it.each([
        ["a tile of one line", "20", undefined],
        ["a tile of two lines with a place", "35", "Gymnase"],
      ])(
        "leaves the first word whole before the … of a long title: %s",
        async (_case, minutes, location) => {
          const title = "Basket du jeudi soir"
          expect(await showTitle(375, minutes, title, location)).toBe(title)
          expect(symbol("weekly")).toBeNull()
          await cleanup()
          expect(await showTitle(375, minutes, "Basket", location)).toBe(
            "Basket",
          )
          expect(symbol("weekly")).toBeOnTheScreen()
          await cleanup()
          expect(await showTitle(430, minutes, title, location)).toBe(title)
          expect(symbol("weekly")).toBeOnTheScreen()
        },
      )

      it("never draws the words after the first one under the symbol", async () => {
        expect(await showTitle(430, "59", "中文 口语课")).toBe("中文\n口语课")
        expect(symbol("weekly")).toBeOnTheScreen()
      })

      it.each([
        ["🏊\u200D♀\uFE0F Natation", "🏊\u200D♀\uFE0F\nNatation"],
        ["축구", "축구"],
        ["Stage à l'hôpital", "Stage à\nl'hôpital"],
      ])("stays beside %s", async (title, drawn) => {
        expect(await showTitle(402, "59", title)).toBe(drawn)
        expect(symbol("weekly")).toBeOnTheScreen()
      })
    })

    describe.each([
      ["ios", 402],
      ["android", 411],
    ] as const)("in a week of five days on %s, %d points wide", (os, width) => {
      usePlatform(os)
      afterEach(() => {
        mockFontScale = 1
      })

      /** The tile of `title`, and the same one without a repetition. */
      const showBoth = async (
        title: string,
        end: string,
        fontScale: number,
      ) => {
        mockFontScale = fontScale
        const twin = practice("once", "14:00", `14:${end}`, false, title)
        await render(
          shell({
            presentPage: presenter({
              showWeekends: false,
              events: [
                practice("weekly", "10:00", `10:${end}`, true, title),
                twin,
              ],
            }),
            showWeekends: false,
            onEventPress: jest.fn(),
          }),
        )
        await placeCalendarPager({ width })
        const [weekly, once] = ["weekly", "once"].map((uid) =>
          within(
            screen.getByTestId(`owned-calendar-visual-${uid}`, HIDDEN),
          ).getByText(title.split(" ")[0] ?? title, {
            ...HIDDEN,
            exact: false,
          }),
        )
        expect(
          screen.getAllByRole("button")[0]?.props.accessibilityLabel,
        ).toMatch(/repeats/)
        return { weekly: weekly!, once: once! }
      }
      const paddingEnd = (text: { props: { style?: unknown } }) =>
        (
          StyleSheet.flatten(
            text.props.style as Parameters<typeof StyleSheet.flatten>[0],
          ) as { paddingEnd?: number }
        ).paddingEnd

      const LINES = { "one line": "20", "several lines": "59" }
      const everyTile = (names: readonly (readonly [string, number])[]) =>
        names.flatMap(([title, fontScale]) =>
          Object.entries(LINES).map(
            ([lines, end]) => [title, lines, fontScale, end] as const,
          ),
        )

      it.each([
        ...everyTile([
          ...(os === "ios"
            ? ([
                ["Escalade", 1],
                ["Natation", 1],
                ["Basket", 3.1],
              ] as const)
            : []),
          ["Escalade", 3.1],
          ["Natation", 3.1],
          ["Escalade en salle", 3.1],
          ["Badminton", 1],
        ]),
        ["Stage à l'hôpital", "one line", 3.1, "20"] as const,
      ])(
        "gives its place to %s, on %s, at a text size of %d",
        async (title, _lines, fontScale, end) => {
          const { weekly, once } = await showBoth(title, end, fontScale)
          expect(symbol("weekly")).toBeNull()
          expect(weekly.props).toEqual(once.props)
        },
      )

      it.each([
        ...everyTile([
          ["Basket", 1],
          ["Football", 1],
          ["Piano", 1],
          ["Piano", 3.1],
          ...(os === "android"
            ? ([
                ["Escalade", 1],
                ["Natation", 1],
                ["Basket", 3.1],
              ] as const)
            : []),
        ]),
        ["Stage à l'hôpital", "several lines", 3.1, "59"] as const,
      ])(
        "stays beside %s, on %s, at a text size of %d",
        async (title, lines, fontScale, end) => {
          const { weekly } = await showBoth(title, end, fontScale)
          expect(symbol("weekly")).toBeOnTheScreen()
          // On one line the title stops before it. On several, its first line does.
          expect(paddingEnd(weekly)).toBe(lines === "one line" ? 11 : undefined)
          if (lines === "several lines")
            expect(weekly.props.children).toBe(title.replace(" ", "\n"))
        },
      )
    })
  })

  it("wraps compact title and location text inside a rounded full-column tile", async () => {
    const title = "Psychocologie du développement"
    const location = "Amphithéâtre Léonard de Vinci"
    const event = {
      ...timedEvent(
        "long-content",
        "2026-06-15T10:00:00.000Z",
        "2026-06-15T11:00:00.000Z",
        title,
      ),
      location,
    } satisfies TimedCalendarEventV1

    await renderPlaced(
      shell({
        presentPage: presenter({ events: [event] }),
        onEventPress: jest.fn(),
      }),
    )

    const anchor = screen.getByTestId("owned-calendar-event-long-content")
    expect(StyleSheet.flatten(anchor.props.style)).toMatchObject({
      left: "0%",
      right: 2,
    })

    expect(
      screen.getByRole("button", {
        name: `${title}, 10:00 – 11:00 ${location}`,
      }),
    ).toBeOnTheScreen()
    const visual = screen.getByTestId(
      "owned-calendar-visual-long-content",
      HIDDEN,
    )
    // One surface at its true settled height: no slices, no scaled layers,
    // and the same text inset as on every other page.
    const visualStyle = StyleSheet.flatten(visual.props.style)
    expect(visualStyle).toMatchObject({
      top: 600,
      height: 60,
      overflow: "hidden",
      borderRadius: 5,
      borderWidth: 0,
      borderCurve: "continuous",
      paddingHorizontal: 4,
      paddingStart: 7,
      paddingVertical: 2,
      left: "0%",
      right: 2,
    })
    expect(visualStyle.transform).toBeUndefined()
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-visual-long-content-stripe", HIDDEN)
          .props.style,
      ),
    ).toMatchObject({ width: 3 })

    const titleText = screen.getByText(title, HIDDEN)
    const locationText = screen.getByText(location, HIDDEN)
    const expectedAppearance = resolveEventAppearance({
      color: "#112233",
      scheme: "light",
      increasedContrast: false,
    })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-visual-long-content-border", HIDDEN)
          .props.style,
      ),
    ).toMatchObject({
      position: "absolute",
      borderColor: expectedAppearance.border,
      borderWidth: 1,
      borderStartWidth: 0,
    })
    expect(StyleSheet.flatten(titleText.props.style)).toMatchObject({
      color: expectedAppearance.foreground,
      fontSize: 11,
      lineHeight: 13,
      fontWeight: 600,
      includeFontPadding: false,
    })
    expect(StyleSheet.flatten(locationText.props.style)).toMatchObject({
      color: expectedAppearance.secondaryForeground,
    })
    expect(titleText.props).toMatchObject({
      accessible: false,
      numberOfLines: 3,
      ellipsizeMode: "tail",
      maxFontSizeMultiplier: 1.25,
    })
    expect(locationText.props).toMatchObject({
      accessible: false,
      numberOfLines: 1,
      ellipsizeMode: "tail",
      maxFontSizeMultiplier: 1.25,
    })
    expect(StyleSheet.flatten(locationText.props.style)).toMatchObject({
      fontSize: 11,
      lineHeight: 13,
      fontWeight: 400,
      includeFontPadding: false,
    })
  })

  it("lays a tiny interval out at its true height with a one-line title", async () => {
    await renderPlaced(
      shell({
        presentPage: presenter({
          events: [
            timedEvent(
              "tiny",
              "2026-06-15T10:00:00.000Z",
              "2026-06-15T10:01:00.000Z",
            ),
          ],
        }),
        initialPixelsPerHour: 120,
      }),
    )

    const visual = screen.getByTestId("owned-calendar-visual-tiny", HIDDEN)
    const style = StyleSheet.flatten(visual.props.style)
    expect(style).toMatchObject({ top: 1200, height: 2, borderWidth: 0 })
    expect(style.transform).toBeUndefined()
    // Border overlay + stripe + one-line title; location is omitted.
    expect(visual.children).toHaveLength(3)
    expect(screen.queryByText("B12", HIDDEN)).toBeNull()
  })

  describe("the place of a tile", () => {
    const place = "Bâtiment Paul-Langevin, amphithéâtre A"

    async function renderPlace(
      end: string,
      {
        title = "Maths",
        location = place,
        showWeekends = false,
      }: { title?: string; location?: string; showWeekends?: boolean } = {},
    ) {
      const event = timedEvent(
        "maths",
        "2026-06-15T10:00:00Z",
        `2026-06-15T${end}:00Z`,
        title,
      )
      await renderPlaced(
        shell({
          presentPage: presenter({
            showWeekends,
            events: [{ ...event, location }],
          }),
          onEventPress: jest.fn(),
        }),
      )
      return {
        title: screen.getByText(title, HIDDEN),
        drawn: screen.getByText(location, {
          ...HIDDEN,
          normalizer: (text) => text.replaceAll("\u200B", ""),
        }),
      }
    }

    it.each([
      ["12:00", 5, 3],
      ["11:30", 4, 2],
    ])(
      "goes whole to the system until %s, which breaks its lines",
      async (end, titleLines, placeLines) => {
        const { title, drawn } = await renderPlace(end)
        expect(title).toHaveProp("numberOfLines", titleLines)
        expect(drawn).toHaveProp("numberOfLines", placeLines)
        expect(drawn).toHaveProp("textBreakStrategy", "simple")
        expect(drawn).toHaveProp("android_hyphenationFrequency", "none")
        expect(drawn.props.children).toBe(
          "Bâtiment Paul-\u200BLangevin, amphithéâtre A",
        )
        expect(
          screen.getByRole("button", {
            name: `Maths, 10:00 – ${end} ${place}`,
          }),
        ).toBeOnTheScreen()
      },
    )

    const LONG = "Introduction à la programmation orientée objet"
    // The letters are counted, not measured: `W` is twice as wide as the count says, and
    // `i` half as wide. The two limits must fill the tile and no more, or the system cuts
    // the title at the end of a line without "…".
    it.each([
      ["a short room keeps two lines", LONG, "Salle B105", 4, 2],
      ["so does one that is just too wide on iPhone", LONG, "Labo C210", 4, 2],
      ["a room of one line leaves the others", LONG, "B 12", 5, 1],
      ["a short title leaves its lines", "TD", "B 12", 4, 2],
      ["a place wider than counted", LONG, "WWW WWWW", 5, 1],
      ["a place narrower than counted", LONG, "illi illi illi", 4, 2],
      ["a title wider than counted", "WWWWWWWWW WWWWWWWWW", "B 12", 4, 2],
      [
        "a title narrower than counted",
        "illi ".repeat(12).trim(),
        "B 12",
        5,
        1,
      ],
    ])(
      "shares the six lines of a tile with the title: %s",
      async (_case, title, location, titleLines, placeLines) => {
        const texts = await renderPlace("11:30", { title, location })
        expect(titleLines + placeLines).toBe(6)
        for (const [text, lines] of [
          [texts.title, titleLines],
          [texts.drawn, placeLines],
        ] as const) {
          expect(text).toHaveProp("numberOfLines", lines)
          expect(text).toHaveProp("ellipsizeMode", "tail")
        }
      },
    )

    it.each([
      ["in a tile of one hour", "11:00", false, 1, 3],
      ["in the narrow columns of seven days", "12:00", true, 1, 7],
      ["in five columns at the largest text", "12:00", false, 3.1, 6],
    ])(
      "keeps one line %s",
      async (_case, end, showWeekends, fontScale, titleLines) => {
        mockFontScale = fontScale
        const { title, drawn } = await renderPlace(end, { showWeekends })
        expect(title).toHaveProp("numberOfLines", titleLines)
        expect(drawn).toHaveProp("numberOfLines", 1)
        expect(drawn.props.children).toBe(place)
      },
    )
  })

  it("tucks the mark of the tasks into the bottom-right corner when height >= 40 and hides it on shorter tiles", async () => {
    const medium = timedEvent(
      "medium-checklist",
      "2026-06-15T10:00:00.000Z",
      "2026-06-15T10:45:00.000Z",
    )
    const short = timedEvent(
      "short-checklist",
      "2026-06-15T12:00:00.000Z",
      "2026-06-15T12:30:00.000Z",
    )
    await renderPlaced(
      shell({
        presentPage: presenter({
          events: [medium, short],
          checklist: new Map([
            [medium.id, { completed: 1, total: 2, isComplete: false }],
            [short.id, { completed: 1, total: 2, isComplete: false }],
          ]),
        }),
        initialPixelsPerHour: 60,
      }),
    )

    const mediumVisual = screen.getByTestId(
      "owned-calendar-visual-medium-checklist",
      HIDDEN,
    )
    const shortVisual = screen.getByTestId(
      "owned-calendar-visual-short-checklist",
      HIDDEN,
    )

    const badge = within(mediumVisual).getByTestId(
      "checklist-progress-compact",
      HIDDEN,
    )
    expect(StyleSheet.flatten(badge.parent?.props.style)).toMatchObject({
      position: "absolute",
      right: 4,
      bottom: 4,
    })
    expect(badge.parent?.props.pointerEvents).toBe("none")
    expect(
      within(shortVisual).queryByTestId("checklist-progress-compact", HIDDEN),
    ).toBeNull()
  })

  it("outlines the whole tile once in increased contrast", async () => {
    await renderPlaced(
      shell({
        presentPage: presenter({
          events: [
            timedEvent(
              "contrast",
              "2026-06-15T10:00:00.000Z",
              "2026-06-15T11:00:00.000Z",
            ),
          ],
          increasedContrast: true,
        }),
      }),
    )

    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-visual-contrast", HIDDEN).props
          .style,
      ),
    ).toMatchObject({ borderWidth: 2 })
    expect(
      screen.queryByTestId("owned-calendar-visual-contrast-border", HIDDEN),
    ).toBeNull()
  })

  it("leaves continuation edges open on the tile border overlay across midnight", async () => {
    await renderPlaced(
      shell({
        presentPage: presenter({
          events: [
            timedEvent(
              "overnight",
              "2026-06-15T23:00:00.000Z",
              "2026-06-16T01:00:00.000Z",
            ),
          ],
        }),
      }),
    )

    const borders = screen.getAllByTestId(
      "owned-calendar-visual-overnight-border",
      HIDDEN,
    )
    expect(borders).toHaveLength(2)
    expect(StyleSheet.flatten(borders[0]!.props.style)).toMatchObject({
      borderBottomWidth: 0,
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
    })
    expect(StyleSheet.flatten(borders[1]!.props.style)).toMatchObject({
      borderTopWidth: 0,
      borderTopLeftRadius: 0,
      borderTopRightRadius: 0,
    })
  })

  it("dims the settled tile while it is pressed", async () => {
    await renderPlaced(
      shell({
        presentPage: presenter({
          events: [
            timedEvent(
              "pressed",
              "2026-06-15T10:00:00.000Z",
              "2026-06-15T11:00:00.000Z",
            ),
          ],
        }),
      }),
    )
    const opacity = () =>
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-visual-pressed", HIDDEN).props.style,
      ).opacity
    const button = within(
      screen.getByTestId("owned-calendar-event-pressed"),
    ).getByRole("button")

    expect(opacity()).toBeUndefined()
    await fireEvent(button, "pressIn")
    expect(opacity()).toBe(0.65)
    await fireEvent(button, "pressOut")
    expect(opacity()).toBeUndefined()
  })

  it.each([1, 2, 3, 5])(
    "projects %i simultaneous classes into stable equal columns",
    async (count) => {
      const events = Array.from({ length: count }, (_, index) =>
        timedEvent(
          `column-${count}-${index}`,
          "2026-06-15T10:00:00.000Z",
          "2026-06-15T11:00:00.000Z",
        ),
      )
      const presentPage = presenter({ events })
      const onEventPress = jest.fn()
      const { view } = await renderPlaced(shell({ presentPage, onEventPress }))

      for (let index = 0; index < count; index += 1) {
        const style = StyleSheet.flatten(
          screen.getByTestId(`owned-calendar-event-column-${count}-${index}`)
            .props.style,
        )
        expect(style.left).toBe(`${(index / count) * 100}%`)
        expect(style.right).toBe(
          index === count - 1 ? 2 : `${(1 - (index + 1) / count) * 100}%`,
        )
      }
      expect(screen.queryByTestId(/^owned-calendar-conflict-/)).toBeNull()
      expect(screen.getAllByRole("button")).toHaveLength(count)
      for (const button of screen.getAllByRole("button"))
        await fireEvent.press(button)
      expect(onEventPress.mock.calls.map(([date]) => date)).toEqual(
        events.map(({ identity }) => identity),
      )

      if (count === 3) {
        const before = events.map(({ identity }) =>
          StyleSheet.flatten(
            screen.getByTestId(`owned-calendar-event-${identity.uid}`).props
              .style,
          ),
        )
        await view.rerender(
          shell({ presentPage, onEventPress, initialPixelsPerHour: 120 }),
        )
        const after = events.map(({ identity }) =>
          StyleSheet.flatten(
            screen.getByTestId(`owned-calendar-event-${identity.uid}`).props
              .style,
          ),
        )
        expect(after.map(({ left, right }) => ({ left, right }))).toEqual(
          before.map(({ left, right }) => ({ left, right })),
        )
      }
    },
  )

  it.each([MIN_PIXELS_PER_HOUR, DEFAULT_PIXELS_PER_HOUR, MAX_PIXELS_PER_HOUR])(
    "mounts the committed fixture in projection order at %i pixels per hour",
    async (scale) => {
      const presentPage = presenter({
        events: accessibilityProbeFixture("UTC"),
      })
      const expected = presentPage(ANCHOR_INDEX).accessibilityOrder.map(
        (tile) => tile.identity.uid,
      )
      const onEventPress = jest.fn()
      await renderPlaced(
        shell({
          presentPage,
          onEventPress,
          initialVerticalOffset: 9 * scale,
          initialPixelsPerHour: scale,
        }),
      )

      const buttons = screen.getAllByRole("button")
      expect(buttons).toHaveLength(expected.length)
      expect(buttons.map((button) => button.props.accessibilityLabel)).toEqual(
        expected.map((uid) => expect.stringContaining(`Fixture ${uid}`)),
      )
      for (const button of buttons) await fireEvent.press(button)
      expect(onEventPress.mock.calls.map(([date]) => date.uid)).toEqual(
        expected,
      )
      expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
        "removeClippedSubviews",
        false,
      )
      expect(
        screen.getByTestId("owned-calendar-event-probe-early"),
      ).toBeOnTheScreen()
      expect(
        screen.getByTestId("owned-calendar-event-probe-late"),
      ).toBeOnTheScreen()
    },
  )

  it("waits for the matching visible page title when the remembered date is gone", async () => {
    const presentPage = presenter({
      events: [
        timedEvent(
          "removed-date",
          "2026-06-15T10:00:00.000Z",
          "2026-06-15T11:00:00.000Z",
        ),
      ],
    })
    const destination = {
      presentPage,
      anchor: new Date("2026-06-22T00:00:00.000Z"),
      heading: "Monday, June 22nd, 2026",
    }
    const destinationPage = pageKey(WEEK, ANCHOR_INDEX + 1)
    const titleRef = createRef<ComponentRef<typeof Text>>()
    const onContextSettled = jest.fn()
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
    const titled = (overrides: Partial<ShellProps>) => (
      <>
        <Text ref={titleRef}>June 2026</Text>
        {shell({ ...destination, onContextSettled, ...overrides })}
      </>
    )
    try {
      const { view, pager } = await renderPlaced(
        titled({ anchor: ANCHOR, heading: props.heading }),
      )
      await focusEvent("removed-date")
      await pager.swipe(0, 1)
      await view.rerender(titled({}))
      expect(focus).not.toHaveBeenCalled()
      const title = {
        node: titleRef.current!,
        label: "June 2026, Monday, June 22nd, 2026",
        contextHeading: destination.heading,
        pageKey: destinationPage,
      }
      await view.rerender(
        titled({ pageTitleTarget: { ...title, pageKey: ANCHOR_PAGE } }),
      )
      expect(focus).not.toHaveBeenCalled()
      await view.rerender(titled({ pageTitleTarget: title }))
      await waitFor(() => expect(focus).toHaveBeenCalledTimes(1))
      expect(onContextSettled).toHaveBeenLastCalledWith(destinationPage, true)
    } finally {
      focus.mockRestore()
    }
  })

  it("reveals an offscreen focus target through the existing vertical owner", async () => {
    const scrollRef = { current: null } as ReturnType<
      typeof Reanimated.useAnimatedRef
    >
    const refSpy = jest
      .spyOn(Reanimated, "useAnimatedRef")
      .mockReturnValue(scrollRef)
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
    const presentPage = presenter({
      events: [
        timedEvent(
          "offscreen-late",
          "2026-06-15T23:00:00.000Z",
          "2026-06-15T23:45:00.000Z",
        ),
      ],
    })
    try {
      const { view } = await renderPlaced(shell({ presentPage }))
      await focusEvent("offscreen-late")
      const scrollTo = jest.spyOn(
        scrollRef.current as ComponentRef<typeof ScrollView>,
        "scrollTo",
      )
      try {
        await view.rerender(shell({ presentPage, routeFocused: false }))
        await view.rerender(shell({ presentPage, routeFocused: true }))
        expect(scrollTo).toHaveBeenCalledWith({
          y: 24 * 60 - 800,
          animated: false,
        })
        await waitFor(() => expect(focus).toHaveBeenCalledTimes(1))
      } finally {
        scrollTo.mockRestore()
      }
    } finally {
      await cleanup()
      focus.mockRestore()
      refSpy.mockRestore()
    }
  })

  it.each([
    ["unmatched identity", { identity: "other" }, {}],
    ["wrong date", { dateKey: "2026-06-16" }, {}],
    ["wrong page", { pageKey: "week:other" }, {}],
    ["route blur", {}, { routeFocused: false }],
  ] as const)(
    "ignores %s as accessibility-focus memory",
    async (_, override, state) => {
      const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
      const presentPage = presenter({
        events: [
          timedEvent(
            "observed",
            "2026-06-15T10:00:00.000Z",
            "2026-06-15T11:00:00.000Z",
          ),
        ],
      })
      try {
        const { view } = await renderPlaced(
          shell({
            ...state,
            presentPage,
          }),
        )
        const observer = screen.getByTestId(
          "owned-calendar-focus-observer-observed",
        )
        await fireEvent(observer, "onAccessibilityFocused", {
          nativeEvent: {
            identity: observer.props.identity,
            dateKey: observer.props.dateKey,
            pageKey: observer.props.pageKey,
            ...override,
          },
        })
        await fireEvent.press(screen.getByRole("button", { name: /observed/ }))
        await view.rerender(
          shell({ ...state, routeFocused: false, presentPage }),
        )
        await view.rerender(
          shell({ ...state, routeFocused: true, presentPage }),
        )
        expect(focus).not.toHaveBeenCalled()
      } finally {
        focus.mockRestore()
      }
    },
  )

  it.each(["route blur", "page crossing"] as const)(
    "invalidates a pending focus frame on %s",
    async (change) => {
      const presentPage = presenter({
        events: [
          timedEvent(
            "return-target",
            "2026-06-15T10:00:00.000Z",
            "2026-06-15T11:00:00.000Z",
          ),
        ],
      })
      const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
      const { view, pager } = await renderPlaced(
        shell({ routeFocused: true, presentPage }),
      )
      await focusEvent("return-target")
      let frame: FrameRequestCallback | undefined
      const requestFrame = jest
        .spyOn(global, "requestAnimationFrame")
        .mockImplementation((callback) => {
          frame = callback
          return 73
        })
      const cancelFrame = jest.spyOn(global, "cancelAnimationFrame")
      try {
        await view.rerender(shell({ routeFocused: false, presentPage }))
        await view.rerender(shell({ routeFocused: true, presentPage }))
        const pendingFrame = frame
        expect(pendingFrame).toBeDefined()
        if (change === "route blur") {
          await view.rerender(shell({ routeFocused: false, presentPage }))
        } else {
          await pager.swipe(0, 1)
        }
        expect(cancelFrame).toHaveBeenCalledWith(73)
        await act(async () => pendingFrame?.(0))
        expect(focus).not.toHaveBeenCalled()
      } finally {
        requestFrame.mockRestore()
        cancelFrame.mockRestore()
        focus.mockRestore()
      }
    },
  )

  it("keeps conflict tiles semantic while a hidden pointer overlay opens the chooser", async () => {
    const events = [
      timedEvent(
        "tiny-a",
        "2026-06-15T10:00:00.000Z",
        "2026-06-15T10:02:00.000Z",
        "Tiny A",
      ),
      timedEvent(
        "tiny-b",
        "2026-06-15T10:03:00.000Z",
        "2026-06-15T10:05:00.000Z",
        "Tiny B",
      ),
    ]
    const onEventPress = jest.fn()
    await renderPlaced(
      shell({ presentPage: presenter({ events }), onEventPress }),
    )

    expect(screen.getByTestId("owned-calendar-event-tiny-a")).toBeOnTheScreen()
    expect(screen.getByTestId("owned-calendar-event-tiny-b")).toBeOnTheScreen()
    const firstTile = screen.getByRole("button", { name: /Tiny A/ })
    const secondTile = screen.getByRole("button", { name: /Tiny B/ })
    const pointerOverlay = screen.getByTestId(
      "owned-calendar-conflict-synced:tiny-a|synced:tiny-b",
      HIDDEN,
    )
    expect(screen.getAllByRole("button")).toHaveLength(2)
    expect(firstTile).toHaveProp("accessibilityHint", "View details")
    expect(pointerOverlay).toHaveProp("accessible", false)
    expect(pointerOverlay).toHaveProp("accessibilityElementsHidden", true)
    expect(pointerOverlay.props.accessibilityLabel).toBeUndefined()

    await fireEvent.press(secondTile)
    expect(onEventPress).toHaveBeenLastCalledWith(
      expect.objectContaining({ uid: "tiny-b" }),
    )
    onEventPress.mockClear()

    await fireEvent(
      screen.getByTestId("owned-calendar-canvas"),
      "scrollBeginDrag",
      scrollEvent(20),
    )
    await fireEvent.press(pointerOverlay)
    expect(screen.queryByTestId("owned-calendar-event-chooser")).toBeNull()
    await fireEvent(
      screen.getByTestId("owned-calendar-canvas"),
      "momentumScrollEnd",
      scrollEvent(20),
    )
    await fireEvent.press(pointerOverlay)
    const chooser = screen.getByTestId("owned-calendar-event-chooser")
    expect(chooser).toHaveProp("accessibilityViewIsModal", true)
    expect(
      within(chooser).getByRole("button", { name: /Tiny A/ }),
    ).toBeOnTheScreen()
    const second = within(chooser).getByRole("button", { name: /Tiny B/ })
    await fireEvent.press(second)
    expect(onEventPress).toHaveBeenCalledTimes(1)
    expect(onEventPress).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "tiny-b" }),
    )

    await fireEvent.press(pointerOverlay)
    await fireEvent.press(screen.getByRole("button", { name: "Close" }))
    expect(onEventPress).toHaveBeenCalledTimes(1)

    await fireEvent.press(pointerOverlay)
    await fireEvent(
      screen.getByTestId("owned-calendar-event-chooser-modal"),
      "requestClose",
    )
    expect(screen.queryByTestId("owned-calendar-event-chooser")).toBeNull()
  })

  it("keeps point and two-minute visuals faithful behind one minimum target each", async () => {
    const events = [
      {
        ...timedEvent(
          "noon-point",
          "2026-06-15T12:00:00.000Z",
          "2026-06-15T12:00:00.000Z",
        ),
        title: undefined,
        color: "bad",
      },
      {
        ...timedEvent(
          "two-minutes",
          "2026-06-15T13:00:00.000Z",
          "2026-06-15T13:02:00.000Z",
          "Maths",
        ),
        color: "#AA33CC",
        location: "Long room name",
      },
    ] satisfies TimedCalendarEventV1[]
    const onEventPress = jest.fn()
    await renderPlaced(
      shell({ presentPage: presenter({ events }), onEventPress }),
    )

    const pointAnchor = screen.getByTestId("owned-calendar-event-noon-point")
    expect(StyleSheet.flatten(pointAnchor.props.style)).toMatchObject({
      top: 698,
      height: 44,
    })
    const pointVisual = screen.getByTestId(
      "owned-calendar-visual-noon-point",
      HIDDEN,
    )
    expect(renderedTop(pointVisual.props.style)).toBe(718)
    expect(StyleSheet.flatten(pointVisual.props.style)).toMatchObject({
      height: 4,
      borderWidth: 0,
    })
    expect(
      screen.queryByTestId("owned-calendar-visual-noon-point-border", HIDDEN),
    ).toBeNull()
    expect(screen.queryByText("(No title)")).toBeNull()
    const pointButton = screen.getByRole("button", {
      name: "(No title), 12:00 – 12:00 B12",
    })
    await fireEvent.press(pointButton)
    expect(onEventPress).toHaveBeenLastCalledWith(
      expect.objectContaining({ uid: "noon-point" }),
    )

    const tinyAnchor = screen.getByTestId("owned-calendar-event-two-minutes")
    expect(StyleSheet.flatten(tinyAnchor.props.style)).toMatchObject({
      top: 759,
      height: 44,
    })
    const tinyVisual = screen.getByTestId(
      "owned-calendar-visual-two-minutes",
      HIDDEN,
    )
    expect(renderedTop(tinyVisual.props.style)).toBe(780)
    expect(StyleSheet.flatten(tinyVisual.props.style).height).toBe(2)
    expect(screen.getByText("Maths", HIDDEN)).toBeOnTheScreen()
    expect(screen.queryByText("Long room name")).toBeNull()
    expect(screen.getAllByRole("button", HIDDEN)).toHaveLength(2)
  })

  it("suppresses tile activation while scroll, pager, or pinch owns movement", async () => {
    const onEventPress = jest.fn()
    const { pager } = await renderPlaced(
      shell({
        presentPage: presenter({
          events: [
            timedEvent(
              "movement-event",
              "2026-06-15T10:00:00.000Z",
              "2026-06-15T11:00:00.000Z",
              "Maths",
            ),
          ],
        }),
        onEventPress,
      }),
    )
    const tile = screen.getByRole("button", {
      name: "Maths, 10:00 – 11:00 B12",
    })
    const canvas = screen.getByTestId("owned-calendar-canvas")

    await fireEvent(canvas, "scrollBeginDrag", scrollEvent(20))
    await fireEvent.press(tile)
    expect(onEventPress).not.toHaveBeenCalled()

    await fireEvent(canvas, "momentumScrollEnd", scrollEvent(20))
    const swipe = await holdPan(0.1, pager.pageWidth)
    await fireEvent.press(tile)
    expect(onEventPress).not.toHaveBeenCalled()

    await swipe.release(0)
    const pinch = getByGestureTestId("owned-calendar-pinch") as unknown as {
      handlers: {
        onBegin?: (event: Record<string, unknown>) => void
        onStart: (event: Record<string, unknown>) => void
        onFinalize: (event: Record<string, unknown>, success: boolean) => void
      }
    }
    await act(async () => {
      pinch.handlers.onBegin?.({})
      pinch.handlers.onStart({ focalX: 160, focalY: 250, scale: 1.1 })
    })
    await fireEvent.press(tile)

    expect(onEventPress).not.toHaveBeenCalled()
    await act(async () => {
      pinch.handlers.onFinalize({}, false)
    })
    await fireEvent.press(tile)
    expect(onEventPress).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "movement-event" }),
    )
  })

  it("shows the current time on today's column with one shaped accessible cue", async () => {
    await renderPlaced(shell())

    const indicator = screen.getByTestId(
      "owned-calendar-now-2026-06-17",
      HIDDEN,
    )
    expect(StyleSheet.flatten(indicator.props.style).top).toBe(716)
    expect(
      screen.getByTestId("owned-calendar-now-2026-06-17-visual", HIDDEN)
        .children,
    ).toHaveLength(2)
    expect(indicator).toHaveProp("accessible", true)
    expect(indicator).toHaveProp("accessibilityRole", "text")
    expect(indicator).toHaveProp("accessibilityLabel", "Current time, 12:00")
    expect(screen.queryByTestId("owned-calendar-now-label")).toBeNull()
    expect(screen.getAllByTestId(/^owned-calendar-now-/, HIDDEN)).toHaveLength(
      2,
    )
  })

  it("gives every page the same handlers at each draw, or all its tiles draw again", async () => {
    mockPageHandlers.clear()
    const presentPage = presenter()
    const { view } = await renderPlaced(shell({ presentPage }))
    const onEventPress = jest.fn()
    await view.rerender(shell({ presentPage, onEventPress }))
    await view.rerender(shell({ presentPage, initialPixelsPerHour: 120 }))
    expect(mockPageHandlers.size).toBe(1)
  })

  it("tracks the settled zoom scale without changing the shared time-grid defaults", async () => {
    const presentPage = presenter()
    const { view } = await renderPlaced(shell({ presentPage }))
    const nowTop = () =>
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-now-2026-06-17", HIDDEN).props.style,
      ).top
    expect(nowTop()).toBe(716)

    await view.rerender(shell({ presentPage, initialPixelsPerHour: 120 }))
    await view.rerender(shell({ presentPage, initialPixelsPerHour: 120 }))
    expect(nowTop()).toBe(1436)
  })

  it("renders no now presentation on a non-today page or a hidden weekend", async () => {
    const view = await render(
      shell({ anchor: new Date("2026-08-03T00:00:00.000Z") }),
    )
    await placeCalendarPager()
    expect(screen.queryByTestId(/^owned-calendar-now-/, HIDDEN)).toBeNull()
    expect(screen.queryByLabelText(/Current time/)).toBeNull()
    await view.unmount()

    await renderPlaced(
      shell({
        currentDate: new Date("2026-06-20T12:00:00.000Z"),
        showWeekends: false,
        presentPage: presenter({ showWeekends: false }),
      }),
    )
    expect(screen.queryByLabelText(/Today/)).toBeNull()
    expect(screen.queryByTestId(/^owned-calendar-now-/, HIDDEN)).toBeNull()
    expect(screen.queryByLabelText(/Current time/)).toBeNull()
  })

  it("keeps hidden-weekend Today meaning and now visibility absent across midnight", async () => {
    const weekdays = {
      showWeekends: false,
      presentPage: presenter({ showWeekends: false }),
    }
    const { view } = await renderPlaced(
      shell({ ...weekdays, currentDate: new Date("2026-06-20T23:59:00.000Z") }),
    )
    jest.clearAllMocks()

    await view.rerender(
      shell({ ...weekdays, currentDate: new Date("2026-06-21T00:00:00.000Z") }),
    )

    expect(screen.queryByLabelText(/Today/)).toBeNull()
    expect(screen.queryByLabelText(/Current time/)).toBeNull()
    expect(onDateCommitted).not.toHaveBeenCalled()
    expect(onVerticalOffsetSettled).not.toHaveBeenCalled()
    expect(onZoomSettled).not.toHaveBeenCalled()
  })

  it.each([
    ["midnight", "2026-06-17T00:00:00.000Z", 41.67],
    ["morning", "2026-06-17T09:00:00.000Z", 496.67],
    ["late night", "2026-06-17T23:59:00.000Z", 1138.33],
  ] as const)(
    "applies the fresh-open %s clamp on the first complete viewport",
    async (_label, currentDate, expectedZoomOffset) => {
      const shellRef = createRef<OwnedCalendarShellHandle>()
      await render(shell({ ref: shellRef, currentDate: new Date(currentDate) }))
      const canvas = screen.getByTestId("owned-calendar-canvas")
      await act(async () => {
        canvas.props.onLayout(timedViewportLayout(300))
        shellRef.current?.requestZoom("in")
      })
      expect(onZoomSettled.mock.lastCall?.[0].rawOffset).toBeCloseTo(
        expectedZoomOffset,
        2,
      )
    },
  )

  it("does not seek again after a clock tick or resize", async () => {
    const presentPage = presenter()
    const { view } = await renderPlaced(
      shell({ presentPage, currentDate: new Date("2026-06-17T09:00:00.000Z") }),
    )

    await view.rerender(
      shell({ presentPage, currentDate: new Date("2026-06-17T12:00:00.000Z") }),
    )
    await fireEvent(
      screen.getByTestId("owned-calendar-canvas"),
      "layout",
      timedViewportLayout(300, 600),
    )

    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-now-2026-06-17", HIDDEN).props.style,
      ).top,
    ).toBe(716)
    expect(onDateCommitted).not.toHaveBeenCalled()
    expect(onVerticalOffsetSettled).not.toHaveBeenCalled()
    expect(onZoomSettled).not.toHaveBeenCalled()
  })

  it("renders one pinned seven-day header aligned with its mounted pages", async () => {
    await renderPlaced(shell())

    const header = screen.getByTestId("owned-calendar-date-header")
    const canvas = screen.getByTestId("owned-calendar-canvas")
    expect(header.parent).toBe(canvas.parent)
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-page-control", HIDDEN).props.style,
      ).width,
    ).toBe(HOURS_COLUMN_WIDTH)
    expect(screen.getAllByTestId(/^owned-calendar-date-\d{4}-/)).toHaveLength(7)
    const pageCount = screen.getAllByTestId(
      /^owned-calendar-page-week:/,
      HIDDEN,
    ).length
    expect(pageCount).toBeGreaterThan(1)
    expect(
      screen.getAllByTestId(/^owned-calendar-date-\d{4}-/, HIDDEN),
    ).toHaveLength(7 * pageCount)
    expect(
      screen.getAllByTestId(
        /^owned-calendar-column-\d{4}-\d{2}-\d{2}$/,
        HIDDEN,
      ),
    ).toHaveLength(7 * pageCount)
    expect(screen.getByLabelText("MON 15")).toBeOnTheScreen()
    expect(screen.getByLabelText("WED 17, Today")).toBeOnTheScreen()
    const monday = within(screen.getByTestId("owned-calendar-date-2026-06-15"))
    expect(monday.getByText("M")).toHaveStyle({
      color: Colors.light.calendarWeekday,
      fontSize: 11,
      lineHeight: 13,
      fontWeight: 500,
    })
    expect(monday.getByText("15")).toHaveStyle({
      color: Colors.light.calendarDate,
      width: "100%",
      fontSize: 20,
      lineHeight: 24,
      fontWeight: 700,
      textAlign: "center",
      textAlignVertical: "center",
      includeFontPadding: false,
    })
    expect(monday.getByText("15").props.adjustsFontSizeToFit).toBeUndefined()
    expect(monday.getByText("15")).toHaveProp("maxFontSizeMultiplier", 1)
    expect(screen.getByTestId("owned-calendar-page-control")).toHaveProp(
      "accessible",
      true,
    )
    const today = within(screen.getByTestId("owned-calendar-date-2026-06-17"))
    expect(today.getByText("W")).toHaveStyle({
      color: Colors.light.actionText,
    })
    expect(today.getByText("17").parent).toHaveStyle({
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: Colors.light.primary,
    })
    expect(today.getByText("17")).toHaveStyle({
      color: Colors.light.background,
    })
    expect(
      screen.getByTestId(`owned-calendar-date-header-slot-${ANCHOR_PAGE}`),
    ).toHaveProp("accessibilityElementsHidden", false)
    for (const direction of [-1, 1]) {
      expect(
        screen.getByTestId(
          `owned-calendar-date-header-slot-${pageKey(WEEK, ANCHOR_INDEX + direction)}`,
          HIDDEN,
        ),
      ).toHaveProp("importantForAccessibility", "no-hide-descendants")
    }
    expect(screen.queryByRole("button", { name: /Today/ })).toBeNull()
  })

  it("bounds the header to its capped labels at the largest text scale, with the date badge and an empty gutter", async () => {
    mockFontScale = 5
    await renderPlaced(shell())

    // The weekday caps at 1.2× and the numeral at 1×, so the strip stops
    // growing at 1.2× instead of reserving empty space at 5×.
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-date-header").props.style,
      ).minHeight,
    ).toBe(56)
    const control = screen.getByTestId("owned-calendar-page-control")
    expect(StyleSheet.flatten(control.props.style).minHeight).toBe(56)
    expect(control).toBeEmptyElement()
    const date = within(screen.getByTestId("owned-calendar-date-2026-06-15"))
    expect(date.getByText("15")).toHaveProp("maxFontSizeMultiplier", 1)
    expect(
      StyleSheet.flatten(date.getByText("15").parent?.props.style).width,
    ).toBeLessThanOrEqual(32)
  })

  it("lets a screen reader move the days from the gutter, where nothing is drawn", async () => {
    await renderPlaced(shell())
    const control = screen.getByRole("adjustable", { name: props.heading })
    expect(control).toBeEmptyElement()
    expect(
      control.props.accessibilityActions.map(
        (action: { name: string }) => action.name,
      ),
    ).toEqual(["decrement", "increment"])
    await fireEvent(control, "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    })
    await flushUiThread()
    expect(committedDates()).toEqual(["2026-06-22"])
  })

  describe("on Android at the largest text", () => {
    usePlatform("android")

    type Drawn = ReturnType<typeof screen.getByText>

    // What the phone draws: Android multiplies the line height by its text size.
    const drawnLine = (node: Drawn) =>
      (StyleSheet.flatten(node.props.style) as { lineHeight: number })
        .lineHeight * mockFontScale

    const topOf = (node: Drawn | null) => renderedTop(node?.props.style)
    const hourLine = (hour: number) =>
      topOf(screen.getByTestId(`owned-calendar-major-${hour * 60}`, HIDDEN))
    const hourCentre = (hour: number, lineHeight: number) =>
      topOf(
        screen.getByTestId(`owned-calendar-hour-label-${hour}`, HIDDEN).parent,
      ) +
      lineHeight / 2

    it("keeps the lines as tight as the letters, and the circle of today whole", async () => {
      mockFontScale = 2
      await renderPlaced(
        shell({
          presentPage: presenter({
            events: [
              timedEvent(
                "maths",
                "2026-06-15T08:00:00Z",
                "2026-06-15T10:00:00Z",
                "Maths",
              ),
            ],
          }),
        }),
      )
      expect(drawnLine(screen.getByText("Maths", HIDDEN))).toBeCloseTo(16.25)
      expect(drawnLine(screen.getByText("B12", HIDDEN))).toBeCloseTo(16.25)
      const hour = screen.getByText("08:00", HIDDEN)
      expect(drawnLine(hour)).toBeCloseTo(15.6)
      expect(hourCentre(8, drawnLine(hour))).toBeCloseTo(hourLine(8), 0)
      const today = within(screen.getByTestId("owned-calendar-date-2026-06-17"))
      const weekday = drawnLine(today.getByText("W"))
      expect(weekday).toBeLessThanOrEqual(13 * 1.2)
      expect(drawnLine(today.getByText("17"))).toBeLessThanOrEqual(24)
      // The label, the circle and the padding of the cell, in a strip of 56.
      expect(weekday + 32 + 2 * 4).toBeLessThanOrEqual(56)
    })
  })

  it("uses editorial dark date tokens and the filled Today treatment in dark mode", async () => {
    mockUseColorScheme.mockReturnValue("dark")
    await renderPlaced(shell())

    const monday = within(screen.getByTestId("owned-calendar-date-2026-06-15"))
    expect(monday.getByText("M")).toHaveStyle({
      color: Colors.dark.calendarWeekday,
    })
    expect(monday.getByText("15")).toHaveStyle({
      color: Colors.dark.calendarDate,
    })

    const today = within(screen.getByTestId("owned-calendar-date-2026-06-17"))
    expect(today.getByText("W")).toHaveStyle({ color: Colors.dark.primary })
    expect(today.getByText("17").parent).toHaveStyle({
      backgroundColor: Colors.dark.primary,
      width: 32,
      height: 32,
      borderRadius: 16,
    })
    expect(today.getByText("17")).toHaveStyle({
      color: Colors.dark.background,
    })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-column-2026-06-17", HIDDEN).props
          .style,
      ),
    ).toMatchObject({
      borderColor: Colors.dark.calendarGridLine,
      backgroundColor: Colors.dark.calendarTodayColumn,
    })
  })

  it("omits midnight and uses smaller secondary hour labels", async () => {
    await renderPlaced(shell())

    expect(screen.queryByTestId("owned-calendar-hour-label-0")).toBeNull()
    expect(
      screen.getAllByTestId(/^owned-calendar-hour-label-/, HIDDEN),
    ).toHaveLength(23)
    const one = screen.getByTestId("owned-calendar-hour-label-1", HIDDEN)
    expect(one).toHaveTextContent("01:00")
    expect(one).toHaveStyle({
      color: Colors.light.calendarWeekday,
      fontSize: 11,
      lineHeight: 13,
      fontWeight: 400,
    })
    expect(
      screen.getByTestId("owned-calendar-hour-label-23", HIDDEN),
    ).toHaveTextContent("23:00")
  })

  it("renders one-column day pages, including a hidden-weekend day", async () => {
    await renderPlaced(
      shell({
        mode: "day",
        anchor: new Date("2026-06-20T00:00:00.000Z"),
        showWeekends: false,
        presentPage: presenter({ mode: "day", showWeekends: false }),
      }),
    )

    const pageCount = screen.getAllByTestId(
      /^owned-calendar-page-day:/,
      HIDDEN,
    ).length
    expect(pageCount).toBeGreaterThan(1)
    expect(
      screen.getAllByTestId(/^owned-calendar-date-\d{4}-/, HIDDEN),
    ).toHaveLength(pageCount)
    expect(
      screen.getAllByTestId(/^owned-calendar-column-\d{4}-/, HIDDEN),
    ).toHaveLength(pageCount)
    expect(screen.getByLabelText("SAT 20")).toBeOnTheScreen()
  })

  it.each([
    ["day", "Previous day", "Next day"],
    ["week", "Previous week", "Next week"],
  ] as const)("labels %s paging by its unit", async (mode, previous, next) => {
    await render(shell({ mode, presentPage: presenter({ mode }) }))
    expect(screen.getByTestId("owned-calendar-page-control")).toHaveProp(
      "accessibilityActions",
      [
        { name: "decrement", label: previous },
        { name: "increment", label: next },
      ],
    )
  })

  it("opens each mode switch at rest on its anchor in the same pager viewport, without committing", async () => {
    const weekPages = presenter({ mode: "week" })
    const dayPages = presenter({ mode: "day" })
    const sundayPages = presenter({ mode: "week", firstWeekday: 0 })
    const { view } = await renderPlaced(shell({ presentPage: weekPages }))
    const control = screen.getByTestId("owned-calendar-page-control")
    const labels = (previous: string, next: string) => [
      { name: "decrement", label: previous },
      { name: "increment", label: next },
    ]

    for (const [mode, firstWeekday, pages, previous, next] of [
      ["day", 1, dayPages, "Previous day", "Next day"],
      ["week", 1, weekPages, "Previous week", "Next week"],
      ["week", 0, sundayPages, "Previous week", "Next week"],
    ] as const) {
      const oldPager = screen.getByTestId("owned-calendar-pager")
      await view.rerender(shell({ mode, firstWeekday, presentPage: pages }))
      // The pan's detector survives the switch: remounting it would drop a
      // touch in flight without its finalize (and leak the scroll lock).
      expect(screen.getByTestId("owned-calendar-pager")).toBe(oldPager)
      expect(screen.getByTestId("owned-calendar-page-control")).toBe(control)
      expect(control.props.accessibilityActions).toEqual(labels(previous, next))
      await flushUiThread()

      const space = { mode, firstWeekday } as const
      const anchorPage = pageKey(space, pageIndexOfInstant(space, ANCHOR, ZONE))
      expect(slotPlaces(anchorPage)).toEqual({ header: 0, page: 0 })
      expect(onDateCommitted).not.toHaveBeenCalled()
      expect(screen.getAllByRole("header")).toHaveLength(mode === "day" ? 1 : 7)
    }
  })

  it("never strands the scroll lock when Week → Day switches under a finger", async () => {
    const { view, pager } = await renderPlaced(shell())
    // A finger lands on the Week pager; the space switches before it lifts,
    // and its finalize never arrives.
    await act(async () => pagerPanHandlers().onBegin({}))
    await view.rerender(
      shell({ mode: "day", presentPage: presenter({ mode: "day" }) }),
    )
    await flushUiThread()

    // A two-finger tap locks scrolling and must unlock it as it lifts.
    const touches = (
      getByGestureTestId("owned-calendar-pinch") as unknown as {
        handlers: {
          onTouchesDown: (event: object) => void
          onTouchesUp: (event: object) => void
        }
      }
    ).handlers
    await act(async () => {
      touches.onTouchesDown({ numberOfTouches: 2 })
      touches.onTouchesUp({ numberOfTouches: 0 })
    })

    const swipe = await holdPan(0.6, pager.pageWidth)
    await swipe.release(0.6)
    expect(committedDates()).toEqual(["2026-06-16"])
  })

  it("pages from the latest space after Week to Day to Week within one frame", async () => {
    const weekPages = presenter({ mode: "week" })
    const { view, pager } = await renderPlaced(
      shell({ presentPage: weekPages }),
    )
    await view.rerender(
      shell({ mode: "day", presentPage: presenter({ mode: "day" }) }),
    )
    await view.rerender(shell({ presentPage: weekPages }))
    await flushUiThread()

    expect(slotPlaces()).toEqual({ header: 0, page: 0 })
    expect(onDateCommitted).not.toHaveBeenCalled()

    await pager.swipe(0, 1)
    expect(committedDates()).toEqual(["2026-06-22"])
    expect(screen.getAllByRole("header")).toHaveLength(7)
  })

  it("redistributes five weekday cells and restores seven without paging", async () => {
    const { view } = await renderPlaced(shell())
    await view.rerender(
      shell({
        showWeekends: false,
        presentPage: presenter({ showWeekends: false }),
      }),
    )

    const pageCount = screen.getAllByTestId(
      /^owned-calendar-page-week:/,
      HIDDEN,
    ).length
    expect(screen.getAllByTestId(/^owned-calendar-date-\d{4}-/)).toHaveLength(5)
    expect(
      screen.getAllByTestId(/^owned-calendar-date-\d{4}-/, HIDDEN),
    ).toHaveLength(5 * pageCount)
    expect(
      screen.getAllByTestId(
        /^owned-calendar-column-\d{4}-\d{2}-\d{2}$/,
        HIDDEN,
      ),
    ).toHaveLength(5 * pageCount)
    expect(screen.queryByLabelText("SAT 20")).toBeNull()
    expect(screen.queryByLabelText("SUN 21")).toBeNull()

    await view.rerender(shell())
    expect(screen.getAllByTestId(/^owned-calendar-date-\d{4}-/)).toHaveLength(7)
    expect(onDateCommitted).not.toHaveBeenCalled()
  })

  it("moves the header and page slots in lockstep with the finger", async () => {
    const presentPage = presenter()
    const { view, pager } = await renderPlaced(shell({ presentPage }))

    await holdPan(0.25, pager.pageWidth)
    await view.rerender(shell({ presentPage }))

    const offset = -0.25 * pager.pageWidth
    expect(slotPlaces().header).toBeCloseTo(offset)
    expect(slotPlaces().page).toBeCloseTo(offset)
    const next = slotPlaces(pageKey(WEEK, ANCHOR_INDEX + 1))
    expect(next.header).toBeCloseTo(pager.pageWidth + offset)
    expect(next.page).toBeCloseTo(pager.pageWidth + offset)
  })

  it("keeps the measured header pinned during vertical movement", async () => {
    await renderPlaced(shell())
    const header = screen.getByTestId("owned-calendar-date-header")
    const canvas = screen.getByTestId("owned-calendar-canvas")
    const before = slotPlaces()

    await fireEvent(canvas, "scrollEndDrag", scrollEvent(480))

    expect(header.parent).toBe(canvas.parent)
    expect(slotPlaces()).toEqual(before)
  })

  it("draws the closing boundary as a filled physical hairline", async () => {
    await renderPlaced(shell())

    const style = StyleSheet.flatten(
      screen.getByTestId("owned-calendar-major-1440", HIDDEN).props.style,
    )
    expect(style).toMatchObject({
      top: 0,
      transform: [{ translateY: 1440 }],
      height: StyleSheet.hairlineWidth,
      backgroundColor: Colors.light.calendarGridLine,
    })
    expect(style).not.toHaveProperty("borderTopWidth")
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-column-2026-06-15", HIDDEN).props
          .style,
      ),
    ).toMatchObject({
      borderColor: Colors.light.calendarGridLine,
      backgroundColor: undefined,
    })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-column-2026-06-17", HIDDEN).props
          .style,
      ),
    ).toMatchObject({
      borderColor: Colors.light.calendarGridLine,
      backgroundColor: Colors.light.calendarTodayColumn,
    })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-minor-30", HIDDEN).props.style,
      ),
    ).toMatchObject({
      backgroundColor: Colors.light.calendarGridLine,
      opacity: 0.5,
    })
  })

  it("drives labels, boundaries, and content extent from one scale", async () => {
    await renderPlaced(shell({ initialPixelsPerHour: 90 }))

    expect(
      renderedTop(
        screen.getByTestId("owned-calendar-major-1440", HIDDEN).props.style,
      ),
    ).toBe(2160)
    expect(
      renderedTop(
        screen.getByTestId("owned-calendar-hour-label-12", HIDDEN).parent?.props
          .style,
      ),
    ).toBe(1073.5)
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-day", HIDDEN).props.style,
      ).height,
    ).toBe(2160 + StyleSheet.hairlineWidth)
  })

  it.each([
    ["decrement", "with animation", -1, true, "2026-06-08"],
    ["increment", "with animation", 1, true, "2026-06-22"],
  ] as const)(
    "pages on %s %s, then commits the neighbour once it lands",
    async (action, _motion, direction, _animated, committedDate) => {
      const springs = holdPagerSprings()
      try {
        await renderPlaced(shell())

        await accessiblePage(action)
        await flushUiThread()

        expect(springs.targets).toEqual([ANCHOR_INDEX + direction])
        expect(onDateCommitted).not.toHaveBeenCalled()
        await springs.land()
        expect(committedDates()).toEqual([committedDate])
      } finally {
        springs.restore()
      }
    },
  )

  it("pages on increment without animation for reduced motion, committing at once", async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true)
    const spring = jest.spyOn(Reanimated, "withSpring")
    try {
      await renderPlaced(shell())

      await accessiblePage("increment")
      await flushUiThread()

      expect(spring).not.toHaveBeenCalled()
      expect(committedDates()).toEqual(["2026-06-22"])
    } finally {
      spring.mockRestore()
    }
  })

  it("waits for momentum and stores the native final offset", async () => {
    let frame: FrameRequestCallback | undefined
    const requestFrame = jest
      .spyOn(global, "requestAnimationFrame")
      .mockImplementation((callback) => {
        frame = callback
        return 1
      })
    try {
      await renderPlaced(shell())
      const canvas = screen.getByTestId("owned-calendar-canvas")
      await fireEvent(canvas, "scrollEndDrag", scrollEvent(600, 12, 80))
      await fireEvent(canvas, "momentumScrollBegin", scrollEvent(600, 12, 80))
      await act(async () => frame?.(0))
      expect(onVerticalOffsetSettled).not.toHaveBeenCalled()
      await fireEvent(canvas, "momentumScrollEnd", scrollEvent(861, 12, 80))
      expect(onVerticalOffsetSettled).toHaveBeenCalledWith(861)
    } finally {
      requestFrame.mockRestore()
    }
  })

  it("keeps the student's offset when iOS insets arrive with their first drag", async () => {
    const reactions = recordAnimatedReactions()
    const scrollTo = jest.spyOn(Reanimated, "scrollTo")
    const verticalScrolls = () =>
      scrollTo.mock.calls.filter(([, x]) => x === 0).map((call) => call[2])
    try {
      await renderPlaced(shell())
      const canvas = screen.getByTestId("owned-calendar-canvas")
      await fireEvent.scroll(canvas, scrollEvent(300))
      await act(async () => reactions.flush())
      scrollTo.mockClear()

      await act(async () =>
        fireNativeOwnerStart("owned-calendar-native-scroll"),
      )
      await fireEvent(canvas, "scrollBeginDrag", scrollEvent(300))
      // Same frame, now with the automatic insets, and sub-point noise.
      await fireEvent.scroll(canvas, {
        nativeEvent: {
          ...scrollEvent(320, 0, 83).nativeEvent,
          layoutMeasurement: { width: 320.33, height: 499.67 },
        },
      })
      await act(async () => reactions.flush())

      expect(verticalScrolls()).toEqual([])
      await fireEvent(canvas, "momentumScrollEnd", scrollEvent(340, 0, 83))
      expect(onVerticalOffsetSettled).toHaveBeenLastCalledWith(340)
    } finally {
      scrollTo.mockRestore()
      reactions.restore()
    }
  })

  it("stores end-drag when native momentum does not start", async () => {
    let frame: FrameRequestCallback | undefined
    const requestFrame = jest
      .spyOn(global, "requestAnimationFrame")
      .mockImplementation((callback) => {
        frame = callback
        return 1
      })
    try {
      await renderPlaced(shell())
      await fireEvent(
        screen.getByTestId("owned-calendar-canvas"),
        "scrollEndDrag",
        scrollEvent(240, 10),
      )
      await act(async () => frame?.(0))
      expect(onVerticalOffsetSettled).toHaveBeenCalledWith(240)
    } finally {
      requestFrame.mockRestore()
    }
  })

  it("settles one focal-preserving zoom result only after a successful pinch", async () => {
    await render(shell())

    await act(async () => firePinch(State.END))

    expect(onZoomSettled).toHaveBeenCalledTimes(1)
    expect(onZoomSettled).toHaveBeenCalledWith(
      expect.objectContaining({
        pixelsPerHour: 66,
        rawOffset: 25,
        sequence: 1,
        source: "pinch",
      }),
    )
  })

  it("restores the baseline without persistence when pinch is cancelled", async () => {
    await render(shell())

    await act(async () => firePinch(State.CANCELLED))

    expect(onZoomSettled).not.toHaveBeenCalled()
  })

  it("restores a surviving event, then its date, after the committed page's presentation is replaced", async () => {
    const survivor = timedEvent(
      "late-focus",
      "2026-06-15T23:00:00.000Z",
      "2026-06-15T23:45:00.000Z",
    )
    const scrollRef = { current: null } as ReturnType<
      typeof Reanimated.useAnimatedRef
    >
    const refSpy = jest
      .spyOn(Reanimated, "useAnimatedRef")
      .mockReturnValue(scrollRef)
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
    try {
      const { view } = await renderPlaced(
        shell({
          presentPage: presenter({ events: [survivor] }),
        }),
      )
      await focusEvent("late-focus")
      const scrollTo = jest.spyOn(
        scrollRef.current as ComponentRef<typeof ScrollView>,
        "scrollTo",
      )
      const eventReveals = () =>
        scrollTo.mock.calls.filter(
          ([options]) =>
            typeof options === "object" && options.y === 24 * 60 - 800,
        )

      await view.rerender(
        shell({
          routeFocused: false,
          presentPage: presenter({ events: [survivor] }),
        }),
      )
      await view.rerender(
        shell({
          routeFocused: true,
          presentPage: presenter({ events: [survivor] }),
        }),
      )
      await waitFor(() => expect(focus).toHaveBeenCalledTimes(1))
      expect(eventReveals()).toHaveLength(1)

      await view.rerender(
        shell({ routeFocused: false, presentPage: presenter({ events: [] }) }),
      )
      await view.rerender(
        shell({ routeFocused: true, presentPage: presenter({ events: [] }) }),
      )
      expect(screen.queryByTestId("owned-calendar-event-late-focus")).toBeNull()
      await waitFor(() => expect(focus).toHaveBeenCalledTimes(2))
      expect(eventReveals()).toHaveLength(1)
      scrollTo.mockRestore()
    } finally {
      await cleanup()
      focus.mockRestore()
      refSpy.mockRestore()
    }
  })

  it("remembers no accessibility focus while the page is moving", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
    try {
      const presentPage = presenter({
        events: [
          timedEvent(
            "moving",
            "2026-06-15T10:00:00.000Z",
            "2026-06-15T11:00:00.000Z",
          ),
        ],
      })
      const { view, pager } = await renderPlaced(
        shell({
          presentPage,
        }),
      )

      const swipe = await holdPan(0.6, pager.pageWidth)
      await flushUiThread()
      await focusEvent("moving")
      await swipe.drag(0.2)
      await swipe.release(0.2)
      await view.rerender(shell({ routeFocused: false, presentPage }))
      await view.rerender(shell({ routeFocused: true, presentPage }))

      expect(focus).not.toHaveBeenCalled()
      expect(committedDates()).not.toContain("2026-06-22")
    } finally {
      focus.mockRestore()
    }
  })

  it("settles the context of a loading committed page only once it is ready", async () => {
    const onContextSettled = jest.fn()
    const ready = presenter()
    const loading: PagePresenter = (index) => ({
      ...ready(index),
      status: "loading",
      columns: ready(index).columns.map((column) => ({ ...column, tiles: [] })),
    })
    const requestFrame = jest
      .spyOn(global, "requestAnimationFrame")
      .mockImplementation((callback) => {
        callback(0)
        return 1
      })
    try {
      const { view } = await renderPlaced(
        shell({ presentPage: loading, onContextSettled }),
      )
      expect(
        screen.getByTestId(`owned-calendar-page-${ANCHOR_PAGE}`, HIDDEN),
      ).toHaveProp("accessibilityState", { busy: true })
      expect(onContextSettled).not.toHaveBeenCalled()

      await view.rerender(shell({ presentPage: ready, onContextSettled }))

      expect(
        screen.getByTestId(`owned-calendar-page-${ANCHOR_PAGE}`, HIDDEN),
      ).toHaveProp("accessibilityState", { busy: false })
      expect(onContextSettled).toHaveBeenCalledTimes(1)
      expect(onContextSettled).toHaveBeenCalledWith(ANCHOR_PAGE, false)
    } finally {
      requestFrame.mockRestore()
    }
  })

  it("recentres a drag that snaps back to its page without paging", async () => {
    const presentPage = presenter()
    const { view, pager } = await renderPlaced(shell({ presentPage }))

    const swipe = await holdPan(0.25, pager.pageWidth)
    await view.rerender(shell({ presentPage }))
    expect(slotPlaces().header).toBeCloseTo(-0.25 * pager.pageWidth)

    await swipe.release(0.25)
    await view.rerender(shell({ presentPage }))

    expect(slotPlaces()).toEqual({ header: 0, page: 0 })
    // A snap-back settles on the page it left: no other date is committed.
    expect(committedDates().every((date) => date === "2026-06-15")).toBe(true)
    expect(
      screen.getByTestId(`owned-calendar-date-header-slot-${ANCHOR_PAGE}`),
    ).toHaveProp("accessibilityElementsHidden", false)
  })

  it.each([
    [-1, "2026-06-08"],
    [1, "2026-06-22"],
  ] as const)(
    "commits swiped page %i only once its spring lands",
    async (direction, committedDate) => {
      const springs = holdPagerSprings()
      try {
        const { pager } = await renderPlaced(shell())

        const swipe = await holdPan(direction * 0.6, pager.pageWidth)
        expect(onDateCommitted).not.toHaveBeenCalled()
        await swipe.release(direction * 0.6, direction * 3)
        expect(springs.targets).toEqual([ANCHOR_INDEX + direction])
        expect(onDateCommitted).not.toHaveBeenCalled()

        await springs.land()

        expect(committedDates()).toEqual([committedDate])
      } finally {
        springs.restore()
      }
    },
  )

  it("ignores a second accessibility action until the first page settles", async () => {
    const springs = holdPagerSprings()
    try {
      await renderPlaced(shell())

      await accessiblePage("increment")
      await flushUiThread()
      await accessiblePage("increment")
      await flushUiThread()

      expect(springs.targets).toEqual([ANCHOR_INDEX + 1])
      await springs.land()
      expect(committedDates()).toEqual(["2026-06-22"])
    } finally {
      springs.restore()
    }
  })

  it("lets the adjustable control page away from a page whose read failed", async () => {
    const springs = holdPagerSprings()
    const ready = presenter()
    const failed: PagePresenter = (index) => ({
      ...ready(index),
      status: "error",
    })
    try {
      await renderPlaced(shell({ presentPage: failed }))

      await accessiblePage("increment")
      await flushUiThread()

      expect(springs.targets).toEqual([ANCHOR_INDEX + 1])
    } finally {
      springs.restore()
    }
  })

  it.each([-1, 1])(
    "keeps the landed page through a tap on the resting pager on page %i",
    async (direction) => {
      const presentPage = presenter()
      const { view, pager } = await renderPlaced(shell({ presentPage }))
      const landed = pageKey(WEEK, ANCHOR_INDEX + direction)

      await pager.swipe(0, direction)
      const pan = pagerPanHandlers()
      await act(async () => {
        pan.onBegin({})
        pan.onFinalize({}, false)
      })
      await flushUiThread()
      await view.rerender(shell({ presentPage }))

      expect(slotPlaces(landed)).toEqual({ header: 0, page: 0 })
      expect(onDateCommitted).toHaveBeenCalledTimes(1)
      expect(
        screen.getByTestId(`owned-calendar-date-header-slot-${landed}`),
      ).toHaveProp("accessibilityElementsHidden", false)
    },
  )

  it("keeps the landed page in place when the viewport is resized", async () => {
    const presentPage = presenter()
    const { view, pager } = await renderPlaced(shell({ presentPage }))
    await pager.swipe(0, 1)
    const landed = pageKey(WEEK, ANCHOR_INDEX + 1)

    await act(async () => {
      fireEvent(screen.getByTestId("owned-calendar-canvas"), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 440, height: 800 } },
      })
    })
    await flushUiThread()
    await view.rerender(shell({ presentPage }))

    expect(slotPlaces(landed)).toEqual({ header: 0, page: 0 })
    expect(onDateCommitted).toHaveBeenCalledTimes(1)
  })

  it("keeps a swipe going while the weekend is hidden, then commits where it lands", async () => {
    const weekdays = {
      showWeekends: false,
      presentPage: presenter({ showWeekends: false }),
    }
    const { view, pager } = await renderPlaced(shell())
    const scrollOwner = screen.getByTestId("owned-calendar-pager")

    const swipe = await holdPan(0.6, pager.pageWidth)
    await view.rerender(shell(weekdays))
    await swipe.release(0.6)

    expect(screen.getByTestId("owned-calendar-pager")).toBe(scrollOwner)
    expect(committedDates()).toEqual(["2026-06-22"])
    expect(screen.getAllByTestId(/^owned-calendar-date-\d{4}-/)).toHaveLength(5)
  })

  it("mounts non-collapsible transparent pages over one hour-line surface", async () => {
    await renderPlaced(shell())

    const pages = screen.getAllByTestId(/^owned-calendar-page-week:/, HIDDEN)
    expect(pages).toHaveLength(5)
    for (const page of pages) {
      expect(page).toHaveProp("collapsable", false)
      expect(
        StyleSheet.flatten(page.props.style).backgroundColor,
      ).toBeUndefined()
    }
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-hour-lines", HIDDEN).props.style,
      ).backgroundColor,
    ).toBe(Colors.light.calendarCanvas)
  })

  it.each([true, false])(
    "lets a pinch take the pager and returns its cut drag without paging (pinch succeeded: %s)",
    async (success) => {
      const reactions = recordAnimatedReactions()
      const spring = jest.spyOn(Reanimated, "withSpring")
      try {
        const { view, pager } = await renderPlaced(shell())
        const swipe = await holdPan(0.3, pager.pageWidth)

        await holdPinch()
        await act(async () => reactions.flush())
        await swipe.drag(0.9)
        await accessiblePage("increment")
        await flushUiThread()
        // The second finger cancels the pan; the pager returns to its page.
        await swipe.release(0.9, 3, false)

        await act(async () => {
          const pinch = pinchHandlers()
          pinch.onEnd({}, success)
          pinch.onFinalize({}, success)
        })
        await act(async () => reactions.flush())
        await view.rerender(shell())

        expect(spring.mock.calls.map(([to]) => to)).toEqual([ANCHOR_INDEX])
        expect(slotPlaces()).toEqual({ header: 0, page: 0 })
        expect(committedDates().every((date) => date === "2026-06-15")).toBe(
          true,
        )
      } finally {
        spring.mockRestore()
        reactions.restore()
      }
    },
  )

  it("ignores a vertical settle while a pinch holds it and releases it when the pinch ends", async () => {
    await renderPlaced(shell())
    const canvas = screen.getByTestId("owned-calendar-canvas")

    await holdPinch()
    await fireEvent(canvas, "momentumScrollEnd", scrollEvent(901, 24, 96))
    expect(onVerticalOffsetSettled).not.toHaveBeenCalled()

    // No new touch on the canvas: a VoiceOver scroll or a late momentum end
    // still belongs to the vertical owner once the pinch has finalized.
    await act(async () => {
      const pinch = pinchHandlers()
      pinch.onEnd({}, true)
      pinch.onFinalize({}, true)
    })
    await fireEvent(canvas, "momentumScrollEnd", scrollEvent(902, 24, 96))

    expect(onVerticalOffsetSettled).toHaveBeenCalledWith(902)
  })

  it("commits nothing when unmounted during a pinch and a pending accessibility step", async () => {
    const springs = holdPagerSprings()
    try {
      const { view } = await renderPlaced(shell())
      await accessiblePage("increment")
      await holdPinch()

      await act(async () => view.unmount())
      await springs.land()
      await flushUiThread()

      expect(onDateCommitted).not.toHaveBeenCalled()
      expect(onZoomSettled).not.toHaveBeenCalled()
    } finally {
      springs.restore()
    }
  })

  it("syncs page width from the outer shell layout when the scroll canvas misses a post-rotation resize", async () => {
    await renderPlaced(shell())
    await fireEvent(screen.getByTestId("owned-calendar-canvas"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 366, height: 740 } },
    })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-pager", HIDDEN).props.style,
      ).width,
    ).toBe(316)

    // Simulates Android Fabric dropping Animated.ScrollView's secondary
    // onLayout when SafeAreaView clears landscape cutout insets back to portrait.
    await fireEvent(screen.getByTestId("owned-calendar-shell"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 411, height: 740 } },
    })

    expect(
      StyleSheet.flatten(
        screen.getByTestId("owned-calendar-pager", HIDDEN).props.style,
      ).width,
    ).toBe(361)
  })
  describe("audit fixes (Brick A)", () => {
    const verticalSeeks = (scrollTo: jest.SpyInstance) =>
      scrollTo.mock.calls
        .filter(([, x]) => x === 0)
        .map((call) => call[2] as number)

    it.each([
      ["keeps a returning timeline's settled offset", true, 345],
      // 12:00 at 60 px/h, 30% down a 500 pt viewport.
      ["seeks the current minute on a fresh open", false, 570],
    ] as const)(
      "%s on the first measurement",
      async (_name, preserveInitialVerticalOffset, expected) => {
        const reactions = recordAnimatedReactions()
        const scrollTo = jest
          .spyOn(Reanimated, "scrollTo")
          .mockImplementation(() => undefined)
        try {
          await render(
            shell({
              initialVerticalOffset: 345,
              preserveInitialVerticalOffset,
            }),
          )
          await act(async () => {
            screen
              .getByTestId("owned-calendar-canvas")
              .props.onLayout(timedViewportLayout(300))
            reactions.flush()
          })
          expect(verticalSeeks(scrollTo).at(-1)).toBeCloseTo(expected, 0)
        } finally {
          scrollTo.mockRestore()
          reactions.restore()
        }
      },
    )

    const movementFixture = async () => {
      const onEventPress = jest.fn()
      const shellRef = createRef<OwnedCalendarShellHandle>()
      await renderPlaced(
        shell({
          ref: shellRef,
          presentPage: presenter({
            events: [
              timedEvent(
                "movement-event",
                "2026-06-15T10:00:00.000Z",
                "2026-06-15T11:00:00.000Z",
                "Maths",
              ),
            ],
          }),
          onEventPress,
        }),
      )
      const press = () =>
        fireEvent.press(
          screen.getByRole("button", { name: "Maths, 10:00 – 11:00 B12" }),
        )
      const canvas = screen.getByTestId("owned-calendar-canvas")
      await fireEvent(canvas, "scrollBeginDrag", scrollEvent(20))
      await press()
      expect(onEventPress).not.toHaveBeenCalled()
      return { onEventPress, press, shellRef, canvas }
    }

    it("keeps the canvas's props across settled offsets it only reads on mount", async () => {
      const { view } = await renderPlaced(shell())
      const before = mockCanvasProps.at(-1)!
      // A zoom or scroll settle (or Day ↔ Week) hands back a new offset.
      await view.rerender(shell({ initialVerticalOffset: 360 }))
      const after = mockCanvasProps.at(-1)!

      expect(after).not.toBe(before)
      expect(after.initialVerticalOffset).toBe(0)
      expect(after.pager).toBe(before.pager)
      // Jest's Reanimated mock rebuilds animated props, animated refs and
      // scroll handlers on every render; native keeps them for the mount.
      const MOCK_UNSTABLE = new Set([
        "verticalScrollProps",
        "scrollRef",
        "onScroll",
      ])
      const changed = Object.keys(before).filter(
        (name) =>
          !MOCK_UNSTABLE.has(name) && !Object.is(after[name], before[name]),
      )
      expect(changed).toEqual([])
    })

    it("releases a drag's movement claim when a resize interrupts it", async () => {
      const { onEventPress, press, canvas } = await movementFixture()

      await fireEvent(canvas, "layout", timedViewportLayout(300, 600))
      await press()

      expect(onEventPress).toHaveBeenCalledWith(
        expect.objectContaining({ uid: "movement-event" }),
      )
    })

    it("releases a drag's movement claim when Today seeks the current minute", async () => {
      const { onEventPress, press, shellRef } = await movementFixture()

      await act(async () => shellRef.current?.scrollToNow())
      await press()

      expect(onEventPress).toHaveBeenCalledWith(
        expect.objectContaining({ uid: "movement-event" }),
      )
    })

    it("unlocks scrolling when the app leaves the foreground mid-touch", async () => {
      await renderPlaced(shell())
      // React Native's Jest setup mocks the subscription: notify every
      // listener (the vertical owner's and the pager's), as AppState does.
      const listeners = jest
        .mocked(AppState.addEventListener)
        .mock.calls.filter(([type]) => type === "change")
        .map(([, listener]) => listener as (state: string) => void)
      const onAppState = (state: string) => {
        for (const listener of listeners) listener(state)
      }
      const pinch = getByGestureTestId("owned-calendar-pinch") as unknown as {
        handlers: {
          onTouchesDown: (event: Record<string, unknown>) => void
        }
      }
      // A second finger lands, then the app is backgrounded before any
      // touch-up or finalize arrives.
      await act(async () =>
        pinch.handlers.onTouchesDown({ numberOfTouches: 2 }),
      )
      await accessiblePage("increment")
      await flushUiThread()
      expect(onDateCommitted).not.toHaveBeenCalled()

      await act(async () => onAppState("background"))
      await accessiblePage("increment")
      await flushUiThread()

      expect(committedDates()).toEqual(["2026-06-22"])
    })

    describe("all-day lane activation", () => {
      const allDay = (uid: string) =>
        ({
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
          startDay: "2026-06-16",
          endDay: "2026-06-16",
          startsAt: new Date("2026-06-16T00:00:00.000Z"),
          endsAt: new Date("2026-06-17T00:00:00.000Z"),
        }) as unknown as TimedCalendarEventV1

      const renderAllDay = async (uids: readonly string[]) => {
        const onEventPress = jest.fn()
        await renderPlaced(
          shell({
            presentPage: presenter({ events: uids.map(allDay) }),
            onEventPress,
          }),
        )
        return {
          onEventPress,
          canvas: screen.getByTestId("owned-calendar-canvas"),
        }
      }

      const headerHeight = () =>
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-date-header").props.style,
        ).height
      const readAnimatedStyle = Reanimated.getAnimatedStyle as unknown as (
        node: unknown,
      ) => Record<string, unknown>
      /** The overlay's static style with its live (UI-thread) height on top. */
      const overlayStyle = () => {
        const overlay = screen.getByTestId(
          "owned-calendar-all-day-overlay",
          HIDDEN,
        )
        return {
          ...StyleSheet.flatten(overlay.props.style),
          ...readAnimatedStyle(overlay),
        } as Record<string, unknown>
      }
      // Two 18pt rows, a 2pt gap and 4pt padding above and below.
      const TWO_ROWS = 46

      it("floats the all-day lane over the timeline below a constant weekday strip", async () => {
        await renderAllDay(["exams", "trip"])
        expect(headerHeight()).toBe(56)
        expect(overlayStyle()).toMatchObject({
          position: "absolute",
          top: 56,
          left: 0,
          right: 0,
          zIndex: 2,
          height: TWO_ROWS,
          backgroundColor: Colors.light.calendarChrome,
        })
        const overlay = screen.getByTestId("owned-calendar-all-day-overlay")
        expect(overlay).toHaveProp("pointerEvents", "auto")
        // A direct shell child, between the weekday strip and the timeline:
        // Android only delivers touches inside a parent's bounds, and screen
        // readers read the strip, then the lane, then the timeline.
        const shellNode = screen.getByTestId("owned-calendar-shell")
        const order = (testID: string) => {
          let node = screen.getByTestId(testID, HIDDEN)
          while (node.parent !== null && node.parent !== shellNode)
            node = node.parent
          return shellNode.children.indexOf(node)
        }
        expect(overlay.parent).toBe(shellNode)
        expect(order("owned-calendar-date-header")).toBeLessThan(
          order("owned-calendar-all-day-overlay"),
        )
        expect(order("owned-calendar-all-day-overlay")).toBeLessThan(
          order("owned-calendar-canvas"),
        )
      })

      it("keeps the settled page's all-day rows while a distant jump reloads it", async () => {
        const ready = presenter({ events: ["exams", "trip"].map(allDay) })
        const reloading = presenter({ events: [] })
        // The jump evicts the settled page's chunk before the spring
        // settles: it presents again as loading, with no all-day tiles.
        const evicted: PagePresenter = (index) => {
          const page = reloading(index)
          return index === ANCHOR_INDEX ? { ...page, status: "loading" } : page
        }
        const { view } = await renderPlaced(shell({ presentPage: ready }))
        expect(headerHeight()).toBe(56)
        expect(overlayStyle().height).toBe(TWO_ROWS)

        await view.rerender(shell({ presentPage: evicted }))
        expect(headerHeight()).toBe(56)
        expect(overlayStyle().height).toBe(TWO_ROWS)

        // A settled page whose reload finished empty collapses at once.
        await view.rerender(shell({ presentPage: reloading }))
        expect(headerHeight()).toBe(56)
        expect(overlayStyle().height).toBe(0)
        expect(
          screen.getByTestId("owned-calendar-all-day-overlay", HIDDEN),
        ).toHaveProp("pointerEvents", "none")
      })

      it("never resizes the timeline or moves its scroll when a swipe opens or closes the lane", async () => {
        // The next week has two all-day rows; the anchor week has none.
        const nextWeek = (uid: string) => ({
          ...allDay(uid),
          startDay: "2026-06-23",
          endDay: "2026-06-23",
          startsAt: new Date("2026-06-23T00:00:00.000Z"),
          endsAt: new Date("2026-06-24T00:00:00.000Z"),
        })
        const scrollTo = jest.spyOn(Reanimated, "scrollTo")
        const verticalScrolls = () =>
          scrollTo.mock.calls.filter(([, x]) => x === 0)
        try {
          const { pager } = await renderPlaced(
            shell({
              presentPage: presenter({
                events: ["exams", "trip"].map(nextWeek),
              }),
            }),
          )
          const canvas = screen.getByTestId("owned-calendar-canvas")
          await fireEvent.scroll(canvas, scrollEvent(480))
          scrollTo.mockClear()
          expect(headerHeight()).toBe(56)
          expect(overlayStyle().height).toBe(0)

          // Mid-swipe the lane is part way open (the header tests pin the
          // exact 1:1 interpolation); the weekday strip never moves.
          const openHeight = () => overlayStyle().height as number
          const forward = await holdPan(0.5, pager.pageWidth)
          expect(openHeight()).toBeGreaterThan(0)
          expect(openHeight()).toBeLessThan(TWO_ROWS)
          expect(headerHeight()).toBe(56)
          await forward.release(1, 1)
          expect(committedDates()).toEqual(["2026-06-22"])
          expect(headerHeight()).toBe(56)
          expect(overlayStyle().height).toBe(TWO_ROWS)

          const back = await holdPan(-0.5, pager.pageWidth)
          expect(openHeight()).toBeGreaterThan(0)
          expect(openHeight()).toBeLessThan(TWO_ROWS)
          expect(headerHeight()).toBe(56)
          await back.release(-1, -1)
          expect(committedDates()).toEqual(["2026-06-22", "2026-06-15"])
          expect(headerHeight()).toBe(56)
          expect(overlayStyle().height).toBe(0)

          // The timeline's box never changed, so nothing seeks its scroll.
          expect(verticalScrolls()).toEqual([])
        } finally {
          scrollTo.mockRestore()
        }
      })

      it("ignores an all-day press while the timeline is moving", async () => {
        const { onEventPress, canvas } = await renderAllDay(["exams"])
        const pill = screen.getByTestId(
          "owned-calendar-all-day-2026-06-16-exams",
        )

        await fireEvent(canvas, "scrollBeginDrag", scrollEvent(20))
        await fireEvent.press(pill)
        expect(onEventPress).not.toHaveBeenCalled()

        await fireEvent(canvas, "momentumScrollEnd", scrollEvent(20))
        await fireEvent.press(pill)
        expect(onEventPress).toHaveBeenCalledWith(
          expect.objectContaining({ uid: "exams" }),
        )
      })

      it("opens no overflow chooser while the timeline is moving", async () => {
        const { canvas } = await renderAllDay(["a", "b", "c", "d"])
        const more = screen.getByTestId(
          "owned-calendar-all-day-more-2026-06-16",
        )
        const chooserOpen = () =>
          screen.queryByTestId("owned-calendar-event-chooser", HIDDEN) !== null

        await fireEvent(canvas, "scrollBeginDrag", scrollEvent(20))
        await fireEvent.press(more)
        expect(chooserOpen()).toBe(false)

        await fireEvent(canvas, "momentumScrollEnd", scrollEvent(20))
        await fireEvent.press(more)
        expect(chooserOpen()).toBe(true)
      })
    })
  })

  describe("audit fixes (pass 2)", () => {
    const verticalSeeks = (scrollTo: jest.SpyInstance) =>
      scrollTo.mock.calls
        .filter(([, x]) => x === 0)
        .map((call) => call[2] as number)
    const frameScroll = (
      y: number,
      width: number,
      height: number,
      bottom = 0,
    ) => ({
      nativeEvent: {
        contentOffset: { x: 0, y },
        contentInset: { top: 0, bottom, left: 0, right: 0 },
        contentSize: { width, height: 1441 },
        layoutMeasurement: { width, height },
      },
    })
    const measured = async (
      run: (tools: {
        layout: (width: number, height: number) => Promise<void>
        seeks: () => number[]
        flush: () => void
      }) => Promise<void>,
    ) => {
      const reactions = recordAnimatedReactions()
      const scrollTo = jest
        .spyOn(Reanimated, "scrollTo")
        .mockImplementation(() => undefined)
      try {
        await run({
          layout: (width, height) =>
            act(async () => {
              screen.getByTestId("owned-calendar-canvas").props.onLayout({
                nativeEvent: { layout: { x: 0, y: 0, width, height } },
              })
              reactions.flush()
            }),
          seeks: () => verticalSeeks(scrollTo),
          flush: reactions.flush,
        })
      } finally {
        scrollTo.mockRestore()
        reactions.restore()
      }
    }

    it("re-anchors repeated rotations from the clock anchor, not a stray native offset", async () => {
      await measured(async ({ layout, seeks, flush }) => {
        await render(shell())
        await layout(400, 800)
        const portrait = seeks().at(-1)!
        for (let turn = 0; turn < 3; turn += 1) {
          await layout(800, 300)
          // A native scroll event the user never made (a clamp, an inset
          // pass) lands on the landscape frame before it rotates back.
          await fireEvent.scroll(
            screen.getByTestId("owned-calendar-canvas"),
            frameScroll(12, 800, 300),
          )
          await layout(400, 800)
          await act(async () => flush())
        }
        expect(seeks().at(-1)).toBeCloseTo(portrait, 6)
      })
    })

    it("follows a user scroll across a rotation", async () => {
      await measured(async ({ layout, seeks }) => {
        await render(shell())
        await layout(400, 800)
        const canvas = screen.getByTestId("owned-calendar-canvas")
        await fireEvent(canvas, "scrollBeginDrag", frameScroll(100, 400, 800))
        await fireEvent.scroll(canvas, frameScroll(100, 400, 800))
        await fireEvent(canvas, "momentumScrollEnd", frameScroll(100, 400, 800))
        await layout(800, 300)
        // 100 + 400 at the portrait centre is 100 + 400 − 150 in landscape.
        expect(seeks().at(-1)).toBeCloseTo(350, 6)
      })
    })

    it("restores an iOS returning offset once the automatic insets arrive", async () => {
      await measured(async ({ layout, seeks, flush }) => {
        await render(
          shell({
            initialVerticalOffset: 1000,
            preserveInitialVerticalOffset: true,
          }),
        )
        // 24 h at 60 pt in an 800 pt frame ends at 640 without insets.
        await layout(400, 800)
        expect(seeks().at(-1)).toBe(640)
        await fireEvent.scroll(
          screen.getByTestId("owned-calendar-canvas"),
          frameScroll(640, 400, 800, 83),
        )
        await act(async () => flush())
        expect(seeks().at(-1)).toBe(640 + 83)
      })
    })

    it("reports when the settled timeline moves away from the current minute", async () => {
      const onTimelineAwayFromNowChange = jest.fn()
      const shellRef = createRef<OwnedCalendarShellHandle>()
      await measured(async ({ layout }) => {
        await render(shell({ ref: shellRef, onTimelineAwayFromNowChange }))
        await layout(400, 800)
        expect(onTimelineAwayFromNowChange.mock.calls).toEqual([[false]])

        const canvas = screen.getByTestId("owned-calendar-canvas")
        // 240 pt from the 12:00 anchor (480) is still at now; 0 is away.
        await fireEvent(canvas, "momentumScrollEnd", frameScroll(300, 400, 800))
        expect(onTimelineAwayFromNowChange.mock.calls).toEqual([[false]])
        await fireEvent(canvas, "momentumScrollEnd", frameScroll(0, 400, 800))
        expect(onTimelineAwayFromNowChange.mock.calls).toEqual([
          [false],
          [true],
        ])

        await act(async () => shellRef.current?.scrollToNow())
        expect(onTimelineAwayFromNowChange.mock.lastCall).toEqual([false])
      })
    })

    it("keeps the clock anchor when iOS insets arrive after a rotation with no user scroll", async () => {
      await measured(async ({ layout, seeks, flush }) => {
        await render(shell())
        await layout(400, 800)
        const portrait = seeks().at(-1)!
        await layout(800, 300)
        // The automatic insets arrive on the rotated frame with a native
        // offset the student never chose.
        await fireEvent.scroll(
          screen.getByTestId("owned-calendar-canvas"),
          frameScroll(12, 800, 300, 21),
        )
        await act(async () => flush())
        await layout(400, 800)
        await fireEvent.scroll(
          screen.getByTestId("owned-calendar-canvas"),
          frameScroll(5, 400, 800, 0),
        )
        await act(async () => flush())
        expect(seeks().at(-1)).toBeCloseTo(portrait, 6)
      })
    })

    it("drops an iOS returning offset once the viewport rotates before its insets arrive", async () => {
      await measured(async ({ layout, seeks, flush }) => {
        await render(
          shell({
            initialVerticalOffset: 1000,
            preserveInitialVerticalOffset: true,
          }),
        )
        await layout(400, 800)
        expect(seeks().at(-1)).toBe(640)
        await layout(800, 300)
        const landscape = seeks().at(-1)!
        await fireEvent.scroll(
          screen.getByTestId("owned-calendar-canvas"),
          frameScroll(landscape, 800, 300, 21),
        )
        await act(async () => flush())
        // Re-anchored from the clock on the landscape frame (clamped to its
        // end), not the portrait-era raw 1000.
        expect(seeks().at(-1)).not.toBe(1000)
        expect(seeks().at(-1)).toBeGreaterThanOrEqual(landscape)
      })
    })

    it("rolls back a pinch a rotation interrupts and re-anchors at the settled scale", async () => {
      await measured(async ({ layout, seeks }) => {
        await render(shell())
        await layout(400, 800)
        const portrait = seeks().at(-1)!
        await holdPinch()
        await act(async () =>
          pinchHandlers().onUpdate({
            focalX: 160,
            focalY: 250,
            scale: 1.5,
            numberOfPointers: 2,
          }),
        )
        await layout(800, 300)
        // The same clock hour at 60 pt/h (not the pinch's 90), moved from
        // the 400 pt portrait centre to the 150 pt landscape centre.
        expect(seeks().at(-1)).toBeCloseTo(portrait + 250, 6)
        await act(async () => {
          pinchHandlers().onEnd({}, true)
          pinchHandlers().onFinalize({}, true)
        })
        expect(onZoomSettled).not.toHaveBeenCalled()
      })
    })

    it("re-seeks after an Android rotation that interrupts a pinch", async () => {
      const originalOs = Platform.OS
      Object.defineProperty(Platform, "OS", {
        value: "android",
        configurable: true,
      })
      const frames: FrameRequestCallback[] = []
      const raf = jest
        .spyOn(global, "requestAnimationFrame")
        .mockImplementation((callback) => {
          frames.push(callback)
          return frames.length
        })
      const runFrames = async () => {
        for (let pass = 0; pass < 6 && frames.length > 0; pass += 1)
          await act(async () => {
            for (const frame of frames.splice(0)) frame(0)
          })
      }
      try {
        await measured(async ({ layout, seeks, flush }) => {
          await render(shell())
          await layout(400, 800)
          await runFrames()
          const portrait = seeks().at(-1)!
          await holdPinch()
          await layout(800, 300)
          const beforeFrames = seeks().length
          await runFrames()
          await act(async () => flush())
          // The post-rotation re-seek ran on the frame the new bounds exist.
          expect(seeks().length).toBeGreaterThan(beforeFrames)
          expect(seeks().at(-1)).toBeCloseTo(portrait + 250, 6)
        })
      } finally {
        raf.mockRestore()
        Object.defineProperty(Platform, "OS", {
          value: originalOs,
          configurable: true,
        })
      }
    })

    it("drops a drag's pending end when a zoom command moves the timeline", async () => {
      const shellRef = createRef<OwnedCalendarShellHandle>()
      const frames: FrameRequestCallback[] = []
      const raf = jest
        .spyOn(global, "requestAnimationFrame")
        .mockImplementation((callback) => {
          frames.push(callback)
          return frames.length
        })
      try {
        await measured(async ({ layout }) => {
          await render(shell({ ref: shellRef }))
          await layout(400, 800)
          const canvas = screen.getByTestId("owned-calendar-canvas")
          await fireEvent(canvas, "scrollBeginDrag", frameScroll(100, 400, 800))
          await fireEvent(canvas, "scrollEndDrag", frameScroll(100, 400, 800))
          await act(async () => shellRef.current?.requestZoom("in"))
          await act(async () => {
            for (const frame of frames.splice(0)) frame(0)
          })
        })
        expect(onVerticalOffsetSettled).not.toHaveBeenCalledWith(100)
        expect(onZoomSettled).toHaveBeenCalledTimes(1)
      } finally {
        raf.mockRestore()
      }
    })

    it("re-reports away-from-now after a pinch that Today could not interrupt", async () => {
      const onTimelineAwayFromNowChange = jest.fn()
      const shellRef = createRef<OwnedCalendarShellHandle>()
      await measured(async ({ layout }) => {
        await render(shell({ ref: shellRef, onTimelineAwayFromNowChange }))
        await layout(400, 800)
        const canvas = screen.getByTestId("owned-calendar-canvas")
        await fireEvent.scroll(canvas, frameScroll(0, 400, 800))
        await fireEvent(canvas, "momentumScrollEnd", frameScroll(0, 400, 800))
        expect(onTimelineAwayFromNowChange.mock.calls).toEqual([
          [false],
          [true],
        ])

        await holdPinch()
        await act(async () => shellRef.current?.scrollToNow())
        await act(async () => {
          pinchHandlers().onEnd({}, true)
          pinchHandlers().onFinalize({}, true)
        })
        // The pinch settled away from now again: the answer is re-sent.
        expect(onTimelineAwayFromNowChange.mock.calls).toEqual([
          [false],
          [true],
          [true],
        ])
      })
    })

    it("never lets a stale Android momentum event strand a resize's seek", async () => {
      const originalOs = Platform.OS
      Object.defineProperty(Platform, "OS", {
        value: "android",
        configurable: true,
      })
      const frames: FrameRequestCallback[] = []
      const raf = jest
        .spyOn(global, "requestAnimationFrame")
        .mockImplementation((callback) => {
          frames.push(callback)
          return frames.length
        })
      try {
        const onEventPress = jest.fn()
        await render(
          shell({
            presentPage: presenter({
              events: [
                timedEvent(
                  "momentum-event",
                  "2026-06-15T10:00:00.000Z",
                  "2026-06-15T11:00:00.000Z",
                  "Maths",
                ),
              ],
            }),
            onEventPress,
          }),
        )
        await measured(async ({ layout }) => {
          await layout(400, 800)
          await layout(800, 300)
          // A momentum begin from before the rotation lands while the
          // resize's seek is still waiting for its frame.
          await fireEvent(
            screen.getByTestId("owned-calendar-canvas"),
            "momentumScrollBegin",
            frameScroll(400, 800, 300),
          )
          for (let pass = 0; pass < 6 && frames.length > 0; pass += 1)
            await act(async () => {
              for (const frame of frames.splice(0)) frame(0)
            })
        })
        await flushUiThread()
        await fireEvent.press(
          screen.getByRole("button", { name: "Maths, 10:00 – 11:00 B12" }),
        )
        expect(onEventPress).toHaveBeenCalledWith(
          expect.objectContaining({ uid: "momentum-event" }),
        )
      } finally {
        raf.mockRestore()
        Object.defineProperty(Platform, "OS", {
          value: originalOs,
          configurable: true,
        })
      }
    })
  })
})
