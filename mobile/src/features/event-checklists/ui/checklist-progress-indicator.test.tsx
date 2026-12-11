import { render, screen } from "@testing-library/react-native"
import type { ReactNode } from "react"
import { StyleSheet } from "react-native"

import { EventSurface } from "@/design"
import i18n from "@/i18n"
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

  it("renders partial inline progress as a ring + count pill out of the accessibility tree", async () => {
    await render(<ChecklistProgressIndicator progress={partial} />)

    const indicator = screen.getByTestId("checklist-progress-inline", hidden)
    expect(screen.queryByTestId("checklist-progress-inline")).toBeNull()
    expect(indicator.props.accessibilityElementsHidden).toBe(true)
    expect(indicator.props.importantForAccessibility).toBe(
      "no-hide-descendants",
    )
    const label = screen.getByTestId("checklist-progress-inline-label", hidden)
    expect(label).toHaveTextContent("1/3")
    expect(label.props.maxFontSizeMultiplier).toBe(1.25)
    expect(styleOf("checklist-progress-inline")).toMatchObject({
      borderWidth: 1,
      borderColor: Colors.light.informational,
    })
    expect(styleOf("checklist-progress-inline-label").color).toBe(
      Colors.light.informational,
    )
    expect(styleOf("checklist-progress-inline-ring-track")).toMatchObject({
      width: 14,
      height: 14,
      borderWidth: 2,
      borderColor: Colors.light.informational,
    })
    expect(styleOf("checklist-progress-inline-ring-right-arc")).toMatchObject({
      borderBottomColor: Colors.light.informational,
      transform: [{ rotate: "165deg" }],
    })
  })

  it.each(["light", "dark"] as const)(
    "switches the inline pill to the completed ring with checkmark and the %s positive tone",
    async (scheme) => {
      mockScheme = scheme
      await render(<ChecklistProgressIndicator progress={complete} />)
      const check = screen.getByTestId(
        "checklist-progress-inline-ring-check",
        hidden,
      )
      expect(check.props.name).toBe("checkmark")
      expect(check.props.tintColor).toBe(Colors[scheme].positive)
      expect(styleOf("checklist-progress-inline-ring-complete")).toMatchObject({
        borderColor: Colors[scheme].positive,
      })
      expect(styleOf("checklist-progress-inline").borderColor).toBe(
        Colors[scheme].positive,
      )
      expect(styleOf("checklist-progress-inline-label").color).toBe(
        Colors[scheme].positive,
      )
    },
  )

  it("renders compact progress as a border-only ring without text", async () => {
    await render(
      <ChecklistProgressIndicator progress={complete} variant="compact" />,
    )

    const compact = screen.getByTestId("checklist-progress-compact", hidden)
    expect(compact.props.accessibilityElementsHidden).toBe(true)
    expect(compact.props.importantForAccessibility).toBe("no-hide-descendants")
    expect(styleOf("checklist-progress-compact").borderWidth).toBeUndefined()
    expect(screen.queryByText("3/3", hidden)).toBeNull()
    expect(styleOf("checklist-progress-ring-complete")).toMatchObject({
      width: 14,
      height: 14,
      borderWidth: 2,
      borderColor: Colors.light.positive,
    })
    expect(
      screen.getByTestId("checklist-progress-ring-check", hidden).props
        .tintColor,
    ).toBe(Colors.light.positive)
  })

  it("keeps the compact ring fixed under Dynamic Type and caps inline text at 1.25×", async () => {
    mockFontScale = 2.5
    try {
      await render(
        <ChecklistProgressIndicator progress={complete} variant="compact" />,
      )
      expect(styleOf("checklist-progress-ring")).toMatchObject({
        width: 14,
        height: 14,
      })
      // Fixed-scaling checkmark stays 8pt (not 8 × 2.5) inside the 14pt ring.
      expect(
        screen.getByTestId("checklist-progress-ring-check", hidden).props.size,
      ).toBe(8)

      await render(<ChecklistProgressIndicator progress={partial} />)
      expect(
        screen.getByTestId("checklist-progress-inline-label", hidden).props
          .maxFontSizeMultiplier,
      ).toBe(1.25)
    } finally {
      mockFontScale = 1
    }
  })

  it.each([
    [{ width: 40, height: 30 }, 12, 1.5],
    [{ width: 60, height: 20 }, 12, 1.5],
    [{ width: 60, height: 30 }, 14, 2],
  ])(
    "sizes the compact ring from tile bounds %o",
    async (bounds, size, strokeWidth) => {
      await render(
        <ChecklistProgressIndicator
          progress={partial}
          variant="compact"
          bounds={bounds}
        />,
      )

      expect(styleOf("checklist-progress-ring")).toMatchObject({
        width: size,
        height: size,
      })
      expect(styleOf("checklist-progress-ring-track")).toMatchObject({
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: strokeWidth,
      })
    },
  )

  describe.each(["light", "dark"] as const)(
    "inside an event surface in %s",
    (scheme) => {
      const foreground = resolveEventAppearance({
        color: "#E91E63",
        scheme,
        increasedContrast: false,
      }).foreground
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
        "draws the inline pill in the surface foreground (%o)",
        async (progress) => {
          await render(
            onSurface(<ChecklistProgressIndicator progress={progress} />),
          )
          expect(styleOf("checklist-progress-inline")).toMatchObject({
            borderWidth: 1,
            borderColor: foreground,
          })
          expect(styleOf("checklist-progress-inline-label").color).toBe(
            foreground,
          )
          if (progress.isComplete) {
            expect(
              styleOf("checklist-progress-inline-ring-complete").borderColor,
            ).toBe(foreground)
            expect(
              screen.getByTestId("checklist-progress-inline-ring-check", hidden)
                .props.tintColor,
            ).toBe(foreground)
          } else {
            expect(
              styleOf("checklist-progress-inline-ring-track").borderColor,
            ).toBe(foreground)
            expect(
              styleOf("checklist-progress-inline-ring-right-arc")
                .borderBottomColor,
            ).toBe(foreground)
          }
        },
      )

      it.each([partial, complete])(
        "draws the compact ring in the surface foreground (%o)",
        async (progress) => {
          await render(
            onSurface(
              <ChecklistProgressIndicator
                progress={progress}
                variant="compact"
              />,
            ),
          )
          if (progress.isComplete) {
            expect(
              styleOf("checklist-progress-ring-complete").borderColor,
            ).toBe(foreground)
            expect(
              screen.getByTestId("checklist-progress-ring-check", hidden).props
                .tintColor,
            ).toBe(foreground)
          } else {
            expect(styleOf("checklist-progress-ring-track").borderColor).toBe(
              foreground,
            )
            expect(
              styleOf("checklist-progress-ring-right-arc").borderBottomColor,
            ).toBe(foreground)
          }
        },
      )
    },
  )

  it("keeps the status tones outside a surface", async () => {
    await render(
      <ChecklistProgressIndicator progress={partial} variant="compact" />,
    )
    expect(styleOf("checklist-progress-ring-track").borderColor).toBe(
      Colors.light.informational,
    )
  })

  it("builds the localized phrase only for nonzero progress", async () => {
    await i18n.changeLanguage("en")
    expect(checklistProgressLabel(i18n.t, partial)).toBe(
      "1 of 3 checklist items completed",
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
