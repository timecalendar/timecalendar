import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react-native"
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native"

import { haptics } from "@/design"
import type { PageTileV1 } from "@/features/calendar/data"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { Colors, StateOpacity } from "@/theme"

import {
  type ChooserTile,
  chooserOptionStyle,
  EVENT_CHOOSER_MAX_WIDTH,
  EventChooser,
  useRetainedChooserTiles,
} from "./owned-calendar-chooser"

jest.mock("@/hooks/use-reduced-motion", () => ({
  useReducedMotion: jest.fn(() => false),
}))

const mockUseReducedMotion = useReducedMotion as jest.Mock

jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn() },
}))

function tile(
  uid: string,
  overrides: { [K in keyof PageTileV1]?: PageTileV1[K] | undefined } = {},
): PageTileV1 {
  return {
    key: `ical:${uid}`,
    identity: { source: "ical", uid },
    title: `Course ${uid}`,
    location: "B12",
    timeLabel: "09:00 – 10:00",
    appearance: { accent: "#336699" },
    accessibilityLabel: `Event ${uid}`,
    ...overrides,
  } as unknown as PageTileV1
}

async function renderChooser(tiles: readonly PageTileV1[] | null) {
  const onChoose = jest.fn()
  const onClose = jest.fn()
  await render(
    <EventChooser tiles={tiles} onChoose={onChoose} onClose={onClose} />,
  )
  return { onChoose, onClose }
}

beforeEach(() => {
  mockUseReducedMotion.mockReturnValue(false)
})

describe("EventChooser", () => {
  it("closes on a backdrop tap painted with the theme scrim", async () => {
    const { onClose, onChoose } = await renderChooser([tile("a")])
    const backdrop = screen.getByTestId(
      "owned-calendar-event-chooser-backdrop",
      {
        includeHiddenElements: true,
      },
    )
    expect(StyleSheet.flatten(backdrop.props.style).backgroundColor).toBe(
      Colors.light.scrim,
    )
    await fireEvent.press(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onChoose).not.toHaveBeenCalled()
  })

  it("bounds the sheet and scrolls a long list of events", async () => {
    const tiles = Array.from({ length: 12 }, (_, index) => tile(`e${index}`))
    await renderChooser(tiles)
    const sheet = screen.getByTestId("owned-calendar-event-chooser")
    expect(StyleSheet.flatten(sheet.props.style)).toMatchObject({
      maxWidth: EVENT_CHOOSER_MAX_WIDTH,
    })
    const options = screen.getByTestId("owned-calendar-event-chooser-options")
    expect(within(options).getAllByRole("button")).toHaveLength(12)
    // Close stays in the header, outside the scroller, so it is always reachable.
    expect(within(options).queryByRole("button", { name: "Close" })).toBeNull()
    expect(
      within(sheet).getByRole("button", { name: "Close" }),
    ).toBeOnTheScreen()
  })

  it("titles the sheet and closes from its Close button", async () => {
    const { onClose } = await renderChooser([tile("a")])
    expect(
      screen.getByRole("header", { name: "Overlapping events" }),
    ).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole("button", { name: "Close" }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("crosses out a cancelled class and says so before its time", async () => {
    await renderChooser([tile("a", { canceled: true }), tile("b")])
    expect(
      StyleSheet.flatten(screen.getByText("Course a").props.style),
    ).toMatchObject({ textDecorationLine: "line-through" })
    expect(screen.getByText("Cancelled, 09:00 – 10:00, B12")).toBeOnTheScreen()
    expect(
      StyleSheet.flatten(screen.getByText("Course b").props.style)
        .textDecorationLine,
    ).toBeUndefined()
  })

  it("lists structured rows: accent, title, time and location", async () => {
    await renderChooser([tile("a"), tile("b", { location: undefined })])
    const row = screen.getByTestId("owned-calendar-event-chooser-option-ical:a")
    expect(within(row).getByText("Course a")).toBeOnTheScreen()
    expect(within(row).getByText("09:00 – 10:00, B12")).toBeOnTheScreen()
    const other = screen.getByTestId(
      "owned-calendar-event-chooser-option-ical:b",
    )
    expect(within(other).getByText("09:00 – 10:00")).toBeOnTheScreen()
  })

  it("reads an all-day overflow row as All day", async () => {
    await renderChooser([
      tile("a", { timeLabel: undefined, location: undefined }),
    ])
    expect(screen.getByText("All day")).toBeOnTheScreen()
  })

  it("chooses an event by uid with a selection haptic", async () => {
    const { onChoose } = await renderChooser([tile("a"), tile("b")])
    await fireEvent.press(screen.getByRole("button", { name: "Event b" }))
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ uid: "b" }))
    expect(haptics.selection).toHaveBeenCalledTimes(1)
  })

  it("dims a pressed option on iOS only", () => {
    const opacity = (pressed: boolean, ios: boolean) =>
      StyleSheet.flatten(
        chooserOptionStyle(pressed, ios) as StyleProp<ViewStyle>,
      )?.opacity
    expect(opacity(true, true)).toBe(StateOpacity.pressed)
    expect(opacity(false, true)).toBeUndefined()
    expect(opacity(true, false)).toBeUndefined()
  })

  it("follows every orientation and draws edge to edge on Android", async () => {
    await renderChooser([tile("a")])
    const modal = screen.getByTestId("owned-calendar-event-chooser-modal")
    expect(modal).toHaveProp("supportedOrientations", [
      "portrait",
      "portrait-upside-down",
      "landscape",
      "landscape-left",
      "landscape-right",
    ])
    expect(modal).toHaveProp("statusBarTranslucent", true)
    expect(modal).toHaveProp("navigationBarTranslucent", true)
  })

  it.each([
    [false, "fade"],
    [true, "none"],
  ])("reduced motion %p animates the modal with %p", async (reduced, type) => {
    mockUseReducedMotion.mockReturnValue(reduced)
    await renderChooser([tile("a")])
    expect(screen.getByTestId("owned-calendar-event-chooser-modal")).toHaveProp(
      "animationType",
      type,
    )
  })

  it("keeps painting the last events while the modal fades out", async () => {
    const shown = [tile("a")]
    const { result, rerender } = await renderHook(useRetainedChooserTiles, {
      initialProps: shown as readonly ChooserTile[] | null,
    })
    expect(result.current.shownTiles).toBe(shown)

    await rerender(null)
    expect(result.current.shownTiles).toBe(shown)

    await act(async () => result.current.onDismiss())
    expect(result.current.shownTiles).toBeNull()

    const next = [tile("b")]
    await rerender(next)
    expect(result.current.shownTiles).toBe(next)
  })
})
