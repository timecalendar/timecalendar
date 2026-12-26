import { act, fireEvent, render } from "@testing-library/react-native"
import { type NativeStackNavigationOptions, router, Stack } from "expo-router"
import type { ReactNode } from "react"
import { StyleSheet } from "react-native"

import { useImportDraft } from "@/features/onboarding/draft"
import { usePlatform } from "@/test-support/platform"
import { Colors, MinTouchTarget } from "@/theme"

import ProgrammeScreen from "./programme-screen"

// Presentational (70% floor). The in-body field and Continue are asserted
// directly; the Skip action is native header chrome, so it is asserted through
// the options handed to the mocked Stack.Screen — the same seam the navigator
// reads at runtime. Both platforms are exercised through usePlatform (an inline
// jest.replaceProperty leaks into later tests — TIM-273).
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: jest.fn(() => null) },
}))
jest.mock("react-native", () => {
  const React = jest.requireActual<typeof import("react")>("react")
  const actual =
    jest.requireActual<typeof import("react-native")>("react-native")
  const transparent = (testID: string) =>
    function TransparentLayout({
      children,
      ...props
    }: {
      children?: ReactNode
      [key: string]: unknown
    }) {
      return React.createElement(actual.View, { ...props, testID }, children)
    }

  const descriptors = Object.getOwnPropertyDescriptors(actual)
  Reflect.deleteProperty(descriptors, "ScrollView")
  return Object.defineProperties(
    {
      ScrollView: transparent("keyboard-scroll-layout"),
    },
    descriptors,
  )
})

const mockSetCalendarName = jest.fn()
jest.mock("@/features/onboarding/draft", () => ({
  ...jest.requireActual("@/features/onboarding/draft"),
  useImportDraft: jest.fn(),
}))

const mockPush = router.push as jest.Mock
const mockReplace = router.replace as jest.Mock
const mockUseImportDraft = useImportDraft as jest.Mock
const mockStackScreen = Stack.Screen as unknown as jest.Mock

const screenOptions = () =>
  mockStackScreen.mock.lastCall?.[0].options as NativeStackNavigationOptions

const expectStickyProgrammeCta = async (regionTestID: string) => {
  const view = await render(<ProgrammeScreen />)
  const avoiding = view.getByTestId(regionTestID)
  const scroll = view.getByTestId("keyboard-scroll-layout")
  const actions = view.getByTestId(
    "onboarding-programme-keyboard-layout-actions",
  )
  const cta = view.getByTestId("onboarding-programme-continue")

  expect(scroll.props.keyboardShouldPersistTaps).toBe("handled")
  expect(
    scroll.queryAll(
      (node) => node.props.testID === "onboarding-programme-continue",
    ),
  ).toHaveLength(0)
  expect(
    avoiding.queryAll(
      (node) => node.props.testID === "onboarding-programme-continue",
    ),
  ).toHaveLength(1)
  expect(view.getAllByTestId("onboarding-programme-continue")).toHaveLength(1)
  expect(avoiding.children).toEqual([scroll, actions])
  expect(actions).toContainElement(cta)
  expect(scroll).not.toContainElement(cta)

  return { view, avoiding, scroll, cta }
}

beforeEach(() => {
  jest.clearAllMocks()
  const draft = {
    institution: {
      kind: "listed" as const,
      school: {
        intranetUrl: "https://example.com",
        exportGuide: {
          requireProgramme: true,
          requireConnect: true,
          providerSlug: "generic",
          catalogueVersion: "v1",
        },
      },
    },
    calendarName: "",
  }
  mockUseImportDraft.mockReturnValue({
    setCalendarName: mockSetCalendarName,
    draft,
    state: {
      phase: "draft",
      draftRevision: 1,
      gateProgress: "institution",
      draft,
    },
  })
})

const typeAndSubmit = async (value: string) => {
  const view = await render(<ProgrammeScreen />)
  await act(async () => {
    fireEvent.changeText(view.getByTestId("onboarding-programme-input"), value)
  })
  await act(async () => {
    fireEvent.press(view.getByTestId("onboarding-programme-continue"))
  })
  return view
}

describe("ProgrammeScreen", () => {
  it("recovers a direct entry when Programme is disabled", async () => {
    const draft = {
      institution: {
        kind: "listed" as const,
        school: {
          intranetUrl: "https://example.com",
          exportGuide: {
            requireProgramme: false,
            requireConnect: true,
            providerSlug: "generic",
            catalogueVersion: "v1",
          },
        },
      },
      calendarName: "",
    }
    mockUseImportDraft.mockReturnValue({
      draft,
      setCalendarName: mockSetCalendarName,
      state: {
        phase: "draft",
        draftRevision: 1,
        gateProgress: "programme",
        draft,
      },
    })

    const view = await render(<ProgrammeScreen />)
    expect(view.toJSON()).toBeNull()
    expect(mockReplace).toHaveBeenCalledWith("/onboarding/connect")
  })

  it("renders the localized copy, the field label and the example placeholder", async () => {
    const { getByText, getByTestId } = await render(<ProgrammeScreen />)

    expect(getByText("Programme name")).toBeTruthy()
    // The example is a placeholder prop only — it can never reach the draft.
    expect(getByTestId("onboarding-programme-input").props.placeholder).toBe(
      "L3 Informatique",
    )
    expect(mockSetCalendarName).not.toHaveBeenCalled()
  })

  it("stores the trimmed value and continues to Connect", async () => {
    await typeAndSubmit("  L3 Informatique  ")

    expect(mockSetCalendarName).toHaveBeenCalledWith("L3 Informatique")
    expect(mockPush).toHaveBeenCalledWith("/onboarding/connect")
  })

  it("submits the normalized value from the keyboard action", async () => {
    const view = await render(<ProgrammeScreen />)
    await fireEvent.changeText(
      view.getByTestId("onboarding-programme-input"),
      "  Master informatique  ",
    )
    await fireEvent(
      view.getByTestId("onboarding-programme-input"),
      "submitEditing",
    )

    expect(mockSetCalendarName).toHaveBeenCalledWith("Master informatique")
    expect(mockPush).toHaveBeenCalledWith("/onboarding/connect")
  })

  it.each([
    ["accents", " Licence Économie "],
    ["non-Latin script", " 情報工学 "],
    ["emoji", " L3 Info 🎓 "],
  ])("accepts %s verbatim", async (_label, value) => {
    await typeAndSubmit(value)
    expect(mockSetCalendarName).toHaveBeenCalledWith(value.trim())
  })

  it("accepts exactly 100 characters and rejects 101, measured after trimming", async () => {
    await typeAndSubmit(`  ${"x".repeat(100)}  `)
    expect(mockSetCalendarName).toHaveBeenCalledWith("x".repeat(100))
    expect(mockPush).toHaveBeenCalledWith("/onboarding/connect")

    jest.clearAllMocks()
    const { getByTestId, getByText } = await typeAndSubmit("x".repeat(101))
    expect(getByText("Use 100 characters or fewer.")).toBeTruthy()
    const error = getByTestId("onboarding-programme-input-error")
    expect(error.props.accessibilityRole).toBe("alert")
    expect(getByTestId("onboarding-programme-input")).toHaveProp(
      "accessibilityHint",
      "Use 100 characters or fewer.",
    )
    await act(async () => {
      fireEvent.changeText(getByTestId("onboarding-programme-input"), "x")
    })
    expect(
      getByTestId("onboarding-programme-input").props.accessibilityHint,
    ).toBeUndefined()
    expect(mockSetCalendarName).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it("never takes a login code as a name, and Skip forgets it", async () => {
    const { getByTestId } = await typeAndSubmit("moodlemobile://token=invented")
    expect(mockSetCalendarName).not.toHaveBeenCalled()
    await act(async () =>
      fireEvent.press(getByTestId("onboarding-programme-skip")),
    )
    expect(mockSetCalendarName).toHaveBeenCalledWith("")
    expect(getByTestId("onboarding-programme-input").props.value).toBe("")
  })

  // Skip is the ONLY route to an empty name — with Continue disabled on empty,
  // the app never invents one.
  it("disables Continue while the field is empty or whitespace", async () => {
    const { getByTestId } = await render(<ProgrammeScreen />)
    const cta = getByTestId("onboarding-programme-continue")

    expect(cta.props.accessibilityState.disabled).toBe(true)
    await act(async () => {
      fireEvent.changeText(getByTestId("onboarding-programme-input"), "   ")
    })
    expect(cta.props.accessibilityState.disabled).toBe(true)
    await act(async () => fireEvent.press(cta))
    expect(mockSetCalendarName).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.changeText(getByTestId("onboarding-programme-input"), "L3")
    })
    expect(
      getByTestId("onboarding-programme-continue").props.accessibilityState
        .disabled,
    ).toBe(false)
  })

  it("puts Skip in the footer under Continue, never in the header", async () => {
    const view = await render(<ProgrammeScreen />)
    const options = screenOptions()
    expect(options.headerRight).toBeUndefined()
    expect(options.unstable_headerRightItems).toBeUndefined()

    const actions = view.getByTestId(
      "onboarding-programme-keyboard-layout-actions",
    )
    const skip = view.getByRole("button", {
      name: "Skip naming your programme",
    })
    expect(actions).toContainElement(skip)
    expect(skip.props.testID).toBe("onboarding-programme-skip")
    expect(
      actions
        .queryAll((node) =>
          [
            "onboarding-programme-continue",
            "onboarding-programme-skip",
          ].includes(node.props.testID as string),
        )
        .filter((node) => typeof node.type === "string")
        .map((node) => node.props.testID),
    ).toEqual(["onboarding-programme-continue", "onboarding-programme-skip"])

    await fireEvent.press(skip)
    expect(mockSetCalendarName).toHaveBeenCalledWith("")
    expect(mockPush).toHaveBeenCalledWith("/onboarding/connect")
  })

  it("focuses the field and never leaves Return dead on an empty name", async () => {
    const view = await render(<ProgrammeScreen />)
    const input = view.getByTestId("onboarding-programme-input")
    expect(input.props).toMatchObject({
      autoFocus: true,
      returnKeyType: "next",
      enablesReturnKeyAutomatically: true,
    })

    await fireEvent(input, "submitEditing")
    expect(mockSetCalendarName).toHaveBeenCalledWith("")
    expect(mockPush).toHaveBeenCalledWith("/onboarding/connect")
  })

  describe("on iOS", () => {
    usePlatform("ios")

    it("keeps the footer as the sticky sibling after a top-aligned scroll", async () => {
      const { avoiding, scroll, cta } = await expectStickyProgrammeCta(
        "onboarding-programme-keyboard-layout",
      )

      expect(avoiding.props.behavior).toBe("padding")
      expect(avoiding.props.automaticOffset).toBe(true)
      expect(
        StyleSheet.flatten(scroll.props.contentContainerStyle),
      ).not.toHaveProperty("justifyContent")
      expect(scroll.props.contentInsetAdjustmentBehavior).toBe("automatic")
      expect(StyleSheet.flatten(cta.props.style)).toMatchObject({
        minHeight: 52,
        backgroundColor: Colors.light.primaryStrong,
      })
      expect(cta.props.accessibilityLabel).toBe(
        "Continue to the connection step",
      )
      expect(cta).toHaveTextContent("Continue")
    })
  })

  describe("on Android", () => {
    usePlatform("android")

    it("keeps the sticky CTA on the same keyboard-controller path", async () => {
      const { avoiding, cta } = await expectStickyProgrammeCta(
        "onboarding-programme-keyboard-layout",
      )

      expect(avoiding.props.behavior).toBe("padding")
      expect(avoiding.props.automaticOffset).toBe(true)
      const ctaStyle = StyleSheet.flatten(cta.props.style)
      expect(ctaStyle.backgroundColor).toBe(Colors.light.primaryStrong)
      expect(ctaStyle.minHeight).toBeGreaterThanOrEqual(MinTouchTarget)
      expect(cta.props.accessibilityLabel).toBe(
        "Continue to the connection step",
      )
      expect(cta).toHaveTextContent("Continue")
    })
  })
})
