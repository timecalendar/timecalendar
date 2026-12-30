import { act, fireEvent, render, within } from "@testing-library/react-native"
import { router, useLocalSearchParams } from "expo-router"
import { AccessibilityInfo, StyleSheet } from "react-native"

import { isDevVariant } from "@/config/variant"
import { haptics } from "@/design"
import { useSchoolGroups } from "@/features/school-selection/data"
import { selectGroup, selectSchool } from "@/features/school-selection/store"
import { useLeaveToHome } from "@/hooks/use-leave-to-home"
import { headerBarItem } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { PageRhythm, resolveResponsiveLayout, Spacing } from "@/theme"

import SchoolGroupPickerScreen from "./school-group-picker-screen"
import { visibleNodes } from "./visible-group-nodes"

// Presentational (70% floor): renders the group tree from a mocked
// useSchoolGroups; a leaf is a TOGGLE (tap selects, tap again de-selects) with an
// accessible selected state; a branch expands/collapses without selecting; the
// confirm control commits the whole set (selectSchool + selectGroup, mocked) and
// dismisses the onboarding Stack (router.dismissTo, mocked); confirming nothing is
// guarded (no commit). The schoolId comes from a mocked route param.
jest.mock("@/features/school-selection/data", () => ({
  useSchoolGroups: jest.fn(),
}))

jest.mock("@/features/school-selection/store", () => ({
  selectSchool: jest.fn(),
  selectGroup: jest.fn(),
}))

jest.mock("@/config/variant", () => ({ isDevVariant: jest.fn(() => true) }))
jest.mock("@/hooks/use-leave-to-home", () => ({ useLeaveToHome: jest.fn() }))

jest.mock("expo-router", () => ({
  useLocalSearchParams: jest.fn(),
  router: { back: jest.fn(), dismissTo: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const mockUseSchoolGroups = useSchoolGroups as jest.Mock
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockSelectSchool = selectSchool as jest.Mock
const mockSelectGroup = selectGroup as jest.Mock
const mockDismissTo = router.dismissTo as jest.Mock

const ready = (groups: unknown[], refetch = jest.fn()) => ({
  groups,
  isLoading: false,
  isError: false,
  refetch,
})

// The header's prominent checkmark (a native bar item on iOS).
const confirmItem = () =>
  headerBarItem(
    stackToolbarMock.screenOptions,
    "right",
    "onboarding-group-confirm",
  )
const confirm = async () => {
  await act(async () => {
    confirmItem()?.onPress()
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  stackToolbarMock.reset()
  ;(isDevVariant as jest.Mock).mockReturnValue(true)
  mockUseLocalSearchParams.mockReturnValue({ schoolId: "univeiffel" })
})

describe("SchoolGroupPickerScreen", () => {
  it("never mounts in production: leaves for Home without fetching groups (G3-Mo2)", async () => {
    ;(isDevVariant as jest.Mock).mockReturnValue(false)
    const view = await render(<SchoolGroupPickerScreen />)
    expect(useLeaveToHome).toHaveBeenCalled()
    expect(mockUseSchoolGroups).not.toHaveBeenCalled()
    expect(view.toJSON()).toBeNull()
  })

  it("keeps the hierarchy in a measured standard tablet lane", async () => {
    mockUseSchoolGroups.mockReturnValue(ready([]))
    const { getByTestId } = await render(<SchoolGroupPickerScreen />)
    const owner = getByTestId("onboarding-group-content")

    await act(() =>
      fireEvent(owner, "layout", {
        nativeEvent: { layout: { width: 1024, height: 0, x: 0, y: 0 } },
      }),
    )

    const content = getByTestId("onboarding-group-scroll")
    const layout = resolveResponsiveLayout(1024, "standard")
    expect(
      StyleSheet.flatten(content.props.contentContainerStyle),
    ).toMatchObject({
      maxWidth: layout.contentWidth + 2 * layout.gutter,
      paddingHorizontal: layout.gutter,
    })
    expect(StyleSheet.flatten(owner.props.style).paddingTop ?? 0).toBe(0)
    expect(
      StyleSheet.flatten(content.props.contentContainerStyle),
    ).toMatchObject({
      paddingTop: PageRhythm.contentTop,
      paddingBottom: PageRhythm.contentBottom,
    })
  })

  it("renders the localized title, a leaf node, and the confirm control", async () => {
    mockUseSchoolGroups.mockReturnValue(
      ready([{ text: "Group A", value: "a", children: [] }]),
    )
    const { getByTestId } = await render(<SchoolGroupPickerScreen />)

    expect(getByTestId("onboarding-group-leaf-a")).toBeTruthy()
    expect(confirmItem()).toMatchObject({
      accessibilityLabel: "Confirm your group selection",
      icon: { type: "sfSymbol", name: "checkmark" },
      variant: "prominent",
    })
  })

  it("toggles a leaf's selected state on tap and de-selects on second tap", async () => {
    mockUseSchoolGroups.mockReturnValue(
      ready([{ text: "Group A", value: "a", children: [] }]),
    )
    const { getByTestId } = await render(<SchoolGroupPickerScreen />)

    expect(
      getByTestId("onboarding-group-leaf-a").props.accessibilityState,
    ).toMatchObject({ selected: false })

    await act(async () => {
      fireEvent.press(getByTestId("onboarding-group-leaf-a"))
    })
    expect(
      getByTestId("onboarding-group-leaf-a").props.accessibilityState,
    ).toMatchObject({ selected: true })

    await act(async () => {
      fireEvent.press(getByTestId("onboarding-group-leaf-a"))
    })
    expect(
      getByTestId("onboarding-group-leaf-a").props.accessibilityState,
    ).toMatchObject({ selected: false })
  })

  it("expands a branch to reveal a leaf without selecting it", async () => {
    mockUseSchoolGroups.mockReturnValue(
      ready([
        {
          text: "L1",
          value: "l1",
          children: [{ text: "Group A", value: "a", children: [] }],
        },
      ]),
    )
    const { getByTestId, queryByTestId } = await render(
      <SchoolGroupPickerScreen />,
    )

    expect(queryByTestId("onboarding-group-leaf-a")).toBeNull()
    await act(async () => {
      fireEvent.press(getByTestId("onboarding-group-branch-l1"))
    })
    expect(getByTestId("onboarding-group-leaf-a")).toBeTruthy()
    // Expanding selected nothing — the leaf is unselected.
    expect(
      getByTestId("onboarding-group-leaf-a").props.accessibilityState,
    ).toMatchObject({ selected: false })
    expect(mockSelectGroup).not.toHaveBeenCalled()
  })

  it("announces a branch's expanded state and expands it inline, indented", async () => {
    mockUseSchoolGroups.mockReturnValue(
      ready([
        {
          text: "L1",
          value: "l1",
          children: [
            {
              text: "L2",
              value: "l2",
              children: [{ text: "Group A", value: "a", children: [] }],
            },
          ],
        },
      ]),
    )
    const view = await render(<SchoolGroupPickerScreen />)
    const branch = () => view.getByTestId("onboarding-group-branch-l1")

    expect(branch().props.accessibilityState).toMatchObject({
      expanded: false,
    })
    expect(branch().props.accessibilityState.selected).toBeUndefined()
    await fireEvent.press(branch())
    expect(branch().props.accessibilityState).toMatchObject({ expanded: true })

    expect(branch().props.accessibilityLabel).toBe("Collapse L1")
    // The child opens in the same section, right under its parent.
    const section = view.getByTestId("onboarding-group-section-root")
    expect(
      within(section).getByTestId("onboarding-group-branch-l2"),
    ).toBeTruthy()
    expect(view.queryByTestId("onboarding-group-section-l1")).toBeNull()

    await fireEvent.press(view.getByTestId("onboarding-group-branch-l2"))
    expect(view.getByTestId("onboarding-group-leaf-a")).toBeTruthy()
    await fireEvent.press(branch())
    await fireEvent.press(branch())
    expect(
      view.getByTestId("onboarding-group-branch-l2").props.accessibilityState,
    ).toMatchObject({ expanded: false })
    expect(view.queryByTestId("onboarding-group-leaf-a")).toBeNull()
  })

  it("commits the full selected set and dismisses the stack on confirm", async () => {
    mockUseSchoolGroups.mockReturnValue(
      ready([
        { text: "Group A", value: "a", children: [] },
        { text: "Group B", value: "b", children: [] },
      ]),
    )
    const { getByTestId } = await render(<SchoolGroupPickerScreen />)

    await act(async () => {
      fireEvent.press(getByTestId("onboarding-group-leaf-a"))
    })
    await act(async () => {
      fireEvent.press(getByTestId("onboarding-group-leaf-b"))
    })
    await confirm()

    expect(mockSelectSchool).toHaveBeenCalledWith("univeiffel")
    expect(mockSelectGroup).toHaveBeenCalledWith(["a", "b"])
    expect(mockDismissTo).toHaveBeenCalledWith("/onboarding")
  })

  it("guards an empty confirm — shows the message and does not commit or dismiss", async () => {
    mockUseSchoolGroups.mockReturnValue(
      ready([{ text: "Group A", value: "a", children: [] }]),
    )
    const { getByText } = await render(<SchoolGroupPickerScreen />)

    await confirm()

    expect(getByText("Select at least one group.")).toBeTruthy()
    expect(mockSelectGroup).not.toHaveBeenCalled()
    expect(mockDismissTo).not.toHaveBeenCalled()
  })

  it("fires a selection haptic on every toggle", async () => {
    const selection = jest.spyOn(haptics, "selection")
    mockUseSchoolGroups.mockReturnValue(
      ready([
        {
          text: "L1",
          value: "l1",
          children: [{ text: "Group A", value: "a", children: [] }],
        },
      ]),
    )
    const view = await render(<SchoolGroupPickerScreen />)

    await fireEvent.press(view.getByTestId("onboarding-group-branch-l1"))
    await fireEvent.press(view.getByTestId("onboarding-group-leaf-a"))
    await fireEvent.press(view.getByTestId("onboarding-group-leaf-a"))
    expect(selection).toHaveBeenCalledTimes(3)
    selection.mockRestore()
  })

  it("shows the loading state", async () => {
    mockUseSchoolGroups.mockReturnValue({
      groups: [],
      isLoading: true,
      isError: false,
      refetch: jest.fn(),
    })
    const { getByRole } = await render(<SchoolGroupPickerScreen />)
    expect(
      getByRole("progressbar", { name: "Loading groups…" }).props
        .accessibilityState,
    ).toEqual({ busy: true })
  })

  it("shows the empty state", async () => {
    mockUseSchoolGroups.mockReturnValue(ready([]))
    const { getByRole, getByText } = await render(<SchoolGroupPickerScreen />)
    expect(getByRole("header", { name: "No groups available." })).toBeTruthy()
    expect(
      getByText("Try again later, or go back and choose another school."),
    ).toBeTruthy()
  })

  describe.each(["ios", "android"] as const)("error state on %s", (os) => {
    usePlatform(os)

    it("hides the glyph and announces once", async () => {
      const announce = jest
        .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
        .mockImplementation(() => undefined)
      announce.mockClear()
      mockUseSchoolGroups.mockReturnValue({
        groups: [],
        isLoading: false,
        isError: true,
        refetch: jest.fn(),
      })
      const view = await render(<SchoolGroupPickerScreen />)
      await view.rerender(<SchoolGroupPickerScreen />)
      expect(view.queryByTestId("onboarding-group-error-glyph")).toBeNull()
      expect(
        view.getByTestId("onboarding-group-error-glyph", {
          includeHiddenElements: true,
        }),
      ).toBeTruthy()
      expect(announce).toHaveBeenCalledTimes(os === "ios" ? 1 : 0)
      announce.mockRestore()
    })
  })

  it("shows the error state with a retry that refetches", async () => {
    const refetch = jest.fn()
    mockUseSchoolGroups.mockReturnValue({
      groups: [],
      isLoading: false,
      isError: true,
      refetch,
    })
    const { getByText, getByTestId, queryByTestId } = await render(
      <SchoolGroupPickerScreen />,
    )

    expect(confirmItem()).toBeUndefined()
    expect(queryByTestId("onboarding-group-confirm")).toBeNull()
    expect(getByText("Could not load groups.")).toBeTruthy()
    fireEvent.press(getByTestId("onboarding-group-retry"))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("insets the error state by the standard lane gutter", async () => {
    mockUseSchoolGroups.mockReturnValue({
      groups: [],
      isLoading: false,
      isError: true,
      refetch: jest.fn(),
    })
    const { getByTestId } = await render(<SchoolGroupPickerScreen />)
    await act(() =>
      fireEvent(getByTestId("onboarding-group-content"), "layout", {
        nativeEvent: { layout: { width: 390, height: 0, x: 0, y: 0 } },
      }),
    )

    const content = getByTestId("onboarding-group-scroll")
    expect(within(content).getByTestId("onboarding-group-error")).toBeTruthy()
    expect(
      StyleSheet.flatten(content.props.contentContainerStyle).paddingHorizontal,
    ).toBeGreaterThanOrEqual(Spacing.four)
  })
  it("retains cached group selection during a refresh failure", async () => {
    mockUseSchoolGroups.mockReturnValue(
      ready([{ text: "Group A", value: "a", children: [] }]),
    )
    const view = await render(<SchoolGroupPickerScreen />)
    await fireEvent.press(view.getByTestId("onboarding-group-leaf-a"))
    const refetch = jest.fn()
    mockUseSchoolGroups.mockReturnValue({
      ...ready([{ text: "Group A", value: "a", children: [] }], refetch),
      isError: true,
    })
    await view.rerender(<SchoolGroupPickerScreen />)
    expect(view.getByTestId("onboarding-group-cached-error")).toBeTruthy()
    expect(view.queryByTestId("onboarding-group-error")).toBeNull()
    expect(view.getByText("Could not load groups.")).toBeTruthy()
    expect(
      view.getByTestId("onboarding-group-leaf-a").props.accessibilityState,
    ).toMatchObject({ selected: true })
    await fireEvent.press(view.getByTestId("onboarding-group-retry"))
    expect(refetch).toHaveBeenCalledTimes(1)
    await confirm()
    expect(mockSelectGroup).toHaveBeenCalledWith(["a"])
  })

  it("virtualizes large group lists instead of mounting every row eagerly", async () => {
    const many = Array.from({ length: 500 }, (_, i) => ({
      text: `Group ${i}`,
      value: `g-${i}`,
      children: [],
    }))
    mockUseSchoolGroups.mockReturnValue(ready(many))
    const view = await render(<SchoolGroupPickerScreen />)
    const mountedRows = view.queryAllByTestId(/^onboarding-group-leaf-/)
    expect(mountedRows.length).toBeGreaterThan(0)
    expect(mountedRows.length).toBeLessThan(50)
  })

  it("flattens expanded branches in depth-first pre-order", () => {
    const tree = [
      {
        text: "A",
        value: "a",
        children: [
          {
            text: "A1",
            value: "a1",
            children: [{ text: "A1a", value: "a1a", children: [] }],
          },
          { text: "A2", value: "a2", children: [] },
        ],
      },
      { text: "B", value: "b", children: [] },
    ]
    expect(
      visibleNodes(tree, new Set(["a", "a1"])).map(({ node, depth }) => [
        node.value,
        depth,
      ]),
    ).toEqual([
      ["a", 0],
      ["a1", 1],
      ["a1a", 2],
      ["a2", 1],
      ["b", 0],
    ])
  })
})
