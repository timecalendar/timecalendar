import { fireEvent, render, screen } from "@testing-library/react-native"
import { Platform, StyleSheet } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import {
  type ChecklistItem,
  useChecklist,
  useChecklistActions,
} from "@/features/event-checklists/data"
import { Colors, TypeRamp } from "@/theme"
import { contrastRatio } from "@/theme/contrast"

import { EventChecklist } from "./event-checklist"

// The sizes, the type ramp and the styles choose their platform when they load. This mock
// is hoisted above the imports, so all of them are those of Android in this file.
jest.mock("react-native/Libraries/Utilities/Platform", () =>
  jest.requireActual("react-native/Libraries/Utilities/Platform.android"),
)

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}))

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 412,
    height: 915,
    scale: 2.625,
    fontScale: mockFontScale,
  }),
}))

jest.mock("@/features/event-checklists/data", () => ({
  useChecklist: jest.fn(),
  useChecklistActions: jest.fn(),
}))

const mockUseChecklist = useChecklist as jest.Mock
const mockUseChecklistActions = useChecklistActions as jest.Mock

const actions = {
  add: jest.fn(() => Promise.resolve("new-uuid")),
  setContent: jest.fn(),
  setChecked: jest.fn(),
  moveUp: jest.fn(),
  moveDown: jest.fn(),
  reorder: jest.fn(() => Promise.resolve(true)),
  remove: jest.fn(),
  unsaved: [] as ChecklistItem[],
  failed: false,
}

function item(overrides: Partial<ChecklistItem> = {}): ChecklistItem {
  return {
    uuid: "u-1",
    eventUid: "ev-1",
    content: "Bring the lab coat",
    isChecked: false,
    order: 1,
    createdAt: undefined,
    updatedAt: undefined,
    deletedAt: undefined,
    ...overrides,
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockFontScale = 1
  mockUseChecklistActions.mockReturnValue(actions)
})

describe("EventChecklist on the plain page of Android", () => {
  const renderTasks = (items: ChecklistItem[]) => {
    mockUseChecklist.mockReturnValue(items)
    return render(<EventChecklist eventUid="ev-1" eventColor="#FFE08A" />, {
      wrapper: GestureHandlerRootView,
    })
  }

  it("is loaded with the values of Android", () => {
    expect(Platform.OS).toBe("android")
    expect(TypeRamp.label.style.fontWeight).toBe(500)
  })

  it("shows one action and no heading while there is no task", async () => {
    await renderTasks([])
    expect(screen.queryByRole("header")).toBeNull()
    expect(screen.queryByTestId("checklist-progress")).toBeNull()
    await fireEvent.press(
      screen.getByRole("button", { name: "Add a task to the checklist" }),
    )
    expect(actions.add).toHaveBeenCalledTimes(1)
  })

  it("fills the circle of a done task, in the one color of the action", async () => {
    await renderTasks([
      item({ uuid: "done", isChecked: true }),
      item({ uuid: "open", order: 2 }),
    ])
    const { color } = StyleSheet.flatten(
      screen.getByText("Add task").props.style,
    ) as { color: string }
    expect(
      contrastRatio(color, Colors.light.background),
    ).toBeGreaterThanOrEqual(4.5)
    const icon = (uuid: string) =>
      screen.getByTestId(`checklist-check-icon-${uuid}`, {
        includeHiddenElements: true,
      })
    expect(icon("done")).toHaveStyle({ backgroundColor: color })
    expect(icon("open")).not.toHaveStyle({ backgroundColor: color })
    expect(screen.getByRole("header", { name: "Checklist" })).toHaveStyle({
      color: Colors.light.textSecondary,
    })
  })

  it("gives the circle one full touch area, done or not", async () => {
    await renderTasks([
      item({ uuid: "done", isChecked: true }),
      item({ uuid: "open", order: 2 }),
    ])
    for (const uuid of ["done", "open"]) {
      const circle = screen.getByTestId(`checklist-check-${uuid}`)
      const { minWidth, minHeight } = StyleSheet.flatten(
        circle.props.style,
      ) as { minWidth: number; minHeight: number }
      const slop = circle.props.hitSlop as number
      expect([minWidth + 2 * slop, minHeight + 2 * slop]).toEqual([48, 48])
      expect(circle).toHaveStyle({
        alignItems: "center",
        justifyContent: "center",
      })
    }
  })

  it("puts the count at the edge, lighter than the heading", async () => {
    await renderTasks([item({ isChecked: true })])
    expect(screen.getByRole("header", { name: "Checklist" })).toHaveStyle({
      flex: 1,
      fontWeight: 500,
    })
    const progress = screen.getByLabelText("Tasks completed: 1 of 1")
    expect(progress).toHaveTextContent("1/1")
    expect(progress).toHaveStyle({ fontWeight: 400 })
    expect(screen.getByText("Add task")).toHaveStyle(TypeRamp.headline.style)
  })

  it("keeps the circle beside the note at the largest text", async () => {
    mockFontScale = 2
    await renderTasks([item()])
    expect(screen.getByTestId("checklist-row-u-1")).toBeOnTheScreen()
    expect(screen.queryByTestId("checklist-line-u-1")).toBeNull()
  })

  it("checks a task from its circle and opens its note from the rest of the row", async () => {
    await renderTasks([item(), item({ uuid: "u-2", order: 2 })])
    await fireEvent.press(screen.getByTestId("checklist-check-u-1"))
    expect(actions.setChecked).toHaveBeenCalledWith("u-1", true)
    expect(
      screen.getByTestId("checklist-open-u-1", { includeHiddenElements: true }),
    ).toHaveStyle({ position: "absolute", start: 52 })
  })
})
