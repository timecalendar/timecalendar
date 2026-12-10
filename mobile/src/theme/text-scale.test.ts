import { renderHook } from "@testing-library/react-native"

import {
  AccessibilityFontScale,
  isAccessibilityTextSize,
  useIsAccessibilityTextSize,
} from "@/theme"

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

describe("accessibility text size", () => {
  it("crosses at AccessibilityFontScale", () => {
    expect(isAccessibilityTextSize(AccessibilityFontScale - 0.001)).toBe(false)
    expect(isAccessibilityTextSize(AccessibilityFontScale)).toBe(true)
  })

  it("follows a live font scale change", async () => {
    mockFontScale = 1
    const { result, rerender } = await renderHook(() =>
      useIsAccessibilityTextSize(),
    )
    expect(result.current).toBe(false)

    mockFontScale = 3.571
    await rerender({})
    expect(result.current).toBe(true)
  })
})
