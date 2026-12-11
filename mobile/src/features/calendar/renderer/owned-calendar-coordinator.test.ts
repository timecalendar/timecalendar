import { act, renderHook } from "@testing-library/react-native"

import {
  type OwnedCalendarCoordinatorProps,
  useOwnedCalendarCoordinator,
} from "./owned-calendar-coordinator"

const props: OwnedCalendarCoordinatorProps = {
  anchor: new Date("2026-06-15T00:00:00.000Z"),
  mode: "week",
  displayZone: "UTC",
  currentDate: new Date("2026-06-17T12:00:00.000Z"),
  initialVerticalOffset: 0,
  initialPixelsPerHour: 60,
  onVerticalOffsetSettled: jest.fn(),
  onZoomSettled: jest.fn(),
}

const CANVAS_CALLBACKS = [
  "onViewportGeometryChange",
  "onViewportLayout",
  "settleVertical",
  "onScrollEndDrag",
  "onScrollBeginDrag",
  "onMomentumScrollBegin",
] as const

describe("useOwnedCalendarCoordinator", () => {
  it("keeps every canvas callback's identity across re-renders, calling the latest handlers", async () => {
    const { result, rerender } = await renderHook(useOwnedCalendarCoordinator, {
      initialProps: props,
    })
    const first = Object.fromEntries(
      CANVAS_CALLBACKS.map((name) => [name, result.current[name]]),
    )

    // A page settle, a header update, a clock tick and a resize all
    // re-render the owner; the memoized canvas must see none of them.
    const onVerticalOffsetSettled = jest.fn()
    await rerender({
      ...props,
      currentDate: new Date("2026-06-17T12:01:00.000Z"),
      onVerticalOffsetSettled,
    })
    await act(async () =>
      result.current.onViewportGeometryChange({
        width: 400,
        height: 800,
        topInset: 0,
        bottomInset: 0,
      }),
    )
    for (const name of CANVAS_CALLBACKS)
      expect(result.current[name]).toBe(first[name])

    // The stable entry points still reach the latest render's handlers.
    await act(async () =>
      result.current.settleVertical({
        nativeEvent: { contentOffset: { x: 0, y: 120 } },
      } as Parameters<typeof result.current.settleVertical>[0]),
    )
    expect(onVerticalOffsetSettled).toHaveBeenCalledWith(120)
    expect(props.onVerticalOffsetSettled).not.toHaveBeenCalled()
  })
})
