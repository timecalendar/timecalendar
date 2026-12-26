import { render, screen } from "@testing-library/react-native"
import type { ReactNode } from "react"
import { StyleSheet } from "react-native"

import { EventSurface } from "@/design"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { Colors, resolveEventAppearance } from "@/theme"

import {
  ChecklistProgressIndicator,
  checklistProgressLabel,
} from "./checklist-progress-indicator"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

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

const partial = { completed: 1, total: 3, isComplete: false }
const complete = { completed: 3, total: 3, isComplete: true }

describe("ChecklistProgressIndicator", () => {
  beforeEach(() => {
    mockScheme = "light"
    mockFontScale = 1
  })

  it("omits zero or absent progress", async () => {
    const view = await render(
      <ChecklistProgressIndicator
        progress={{ completed: 0, total: 0, isComplete: false }}
      />,
    )
    expect(view.toJSON()).toBeNull()
  })

  const hidden = { includeHiddenElements: true }
  const styleOf = (testID: string) =>
    StyleSheet.flatten(screen.getByTestId(testID, hidden).props.style)

  const mark = (variant: "inline" | "compact") =>
    screen.getByTestId(`checklist-progress-${variant}-mark`, hidden)

  it("hides both forms from the screen reader, which has the phrase", async () => {
    for (const variant of ["inline", "compact"] as const) {
      await render(
        <ChecklistProgressIndicator progress={partial} variant={variant} />,
      )
      expect(screen.queryByTestId(`checklist-progress-${variant}`)).toBeNull()
      expect(
        screen.getByTestId(`checklist-progress-${variant}`, hidden).props,
      ).toMatchObject({
        accessibilityElementsHidden: true,
        importantForAccessibility: "no-hide-descendants",
      })
      await screen.unmount()
    }
  })

  it.each(["light", "dark"] as const)(
    "writes the count beside the mark, in the tone of the progress in %s",
    async (scheme) => {
      mockScheme = scheme
      for (const [progress, count, color] of [
        [partial, "1/3", Colors[scheme].informational],
        [complete, "3/3", Colors[scheme].positive],
      ] as const) {
        await render(<ChecklistProgressIndicator progress={progress} />)
        const label = screen.getByText(count, hidden)
        expect(label).toHaveStyle({ color })
        expect(label.props.maxFontSizeMultiplier).toBe(1.25)
        expect(styleOf("checklist-progress-inline")).toMatchObject({
          borderWidth: 1,
          borderColor: color,
        })
        expect(mark("inline").props.tintColor).toBe(color)
        await screen.unmount()
      }
    },
  )

  it.each([
    [partial, "checklist"],
    [complete, "checklist.checked"],
  ])("draws the symbol of the tasks on iPhone (%o)", async (progress, name) => {
    mockFontScale = 2.5
    for (const variant of ["inline", "compact"] as const) {
      await render(
        <ChecklistProgressIndicator progress={progress} variant={variant} />,
      )
      // It keeps its size with large text.
      expect(mark(variant).props).toMatchObject({ name, size: 14 })
      await screen.unmount()
    }
  })

  const bounds = [
    [{ width: 40, height: 30 }, 12, 1.5],
    [{ width: 60, height: 20 }, 12, 1.5],
    [{ width: 60, height: 30 }, 14, 2],
  ] as const

  it.each(bounds)("sizes the symbol from the tile %o", async (tile, size) => {
    await render(
      <ChecklistProgressIndicator
        progress={partial}
        variant="compact"
        bounds={tile}
      />,
    )
    expect(mark("compact").props.size).toBe(size)
  })

  describe("on Android", () => {
    usePlatform("android")

    it.each(bounds)(
      "sizes the ring from the tile %o",
      async (tile, size, borderWidth) => {
        await render(
          <ChecklistProgressIndicator
            progress={partial}
            variant="compact"
            bounds={tile}
          />,
        )
        expect(styleOf("checklist-progress-compact-mark-track")).toMatchObject({
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth,
          borderColor: Colors.light.informational,
        })
      },
    )

    it("fills the ring beside the count too", async () => {
      await render(<ChecklistProgressIndicator progress={complete} />)
      expect(styleOf("checklist-progress-inline-mark-complete")).toMatchObject({
        borderColor: Colors.light.positive,
      })
    })
  })

  describe.each(["light", "dark"] as const)(
    "inside an event surface in %s",
    (scheme) => {
      const { foreground, secondaryForeground } = resolveEventAppearance({
        color: "#E91E63",
        scheme,
        increasedContrast: false,
      })
      const onSurface = (node: ReactNode) => (
        <EventSurface
          eventColor="#E91E63"
          accessibilityLabel="Lecture"
          onPress={jest.fn()}
        >
          {node}
        </EventSurface>
      )

      beforeEach(() => {
        mockScheme = scheme
      })

      it.each([partial, complete])(
        "draws the pill in the foreground and the symbol of a tile like its place (%o)",
        async (progress) => {
          await render(
            onSurface(
              <>
                <ChecklistProgressIndicator progress={progress} />
                <ChecklistProgressIndicator
                  progress={progress}
                  variant="compact"
                />
              </>,
            ),
          )
          expect(styleOf("checklist-progress-inline").borderColor).toBe(
            foreground,
          )
          expect(styleOf("checklist-progress-inline-label").color).toBe(
            foreground,
          )
          expect(mark("inline").props.tintColor).toBe(foreground)
          expect(mark("compact").props.tintColor).toBe(secondaryForeground)
        },
      )
    },
  )

  it("builds the localized phrase only for nonzero progress", async () => {
    await i18n.changeLanguage("en")
    expect(checklistProgressLabel(i18n.t, partial)).toBe(
      "Tasks completed: 1 of 3",
    )
    expect(
      checklistProgressLabel(i18n.t, {
        completed: 0,
        total: 0,
        isComplete: false,
      }),
    ).toBeUndefined()
  })
})
