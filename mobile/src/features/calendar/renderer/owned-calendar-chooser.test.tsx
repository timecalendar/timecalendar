import {
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native"

import type { PageTileV1 } from "@/features/calendar/data"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { Colors, StateOpacity } from "@/theme"

import {
  chooserOptionStyle,
  EVENT_CHOOSER_MAX_WIDTH,
  EventChooser,
} from "./owned-calendar-chooser"

jest.mock("@/hooks/use-reduced-motion", () => ({
  useReducedMotion: jest.fn(() => false),
}))

const mockUseReducedMotion = useReducedMotion as jest.Mock

function tile(uid: string): PageTileV1 {
  return {
    key: `ical:${uid}`,
    identity: { source: "ical", uid },
    accessibilityLabel: `Event ${uid}`,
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

  it("bounds the dialog and scrolls a long list of events", async () => {
    const tiles = Array.from({ length: 12 }, (_, index) => tile(`e${index}`))
    await renderChooser(tiles)
    const dialog = screen.getByTestId("owned-calendar-event-chooser")
    expect(StyleSheet.flatten(dialog.props.style)).toMatchObject({
      maxWidth: EVENT_CHOOSER_MAX_WIDTH,
      maxHeight: "80%",
    })
    const options = screen.getByTestId("owned-calendar-event-chooser-options")
    expect(within(options).getAllByRole("button")).toHaveLength(12)
    // Cancel stays outside the scroller so it is always reachable.
    expect(within(options).queryByRole("button", { name: "Cancel" })).toBeNull()
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeOnTheScreen()
  })

  it("chooses an event by uid and exposes the title as a header", async () => {
    const { onChoose } = await renderChooser([tile("a"), tile("b")])
    expect(screen.getByRole("header")).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole("button", { name: "Event b" }))
    expect(onChoose).toHaveBeenCalledWith("b")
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
})
