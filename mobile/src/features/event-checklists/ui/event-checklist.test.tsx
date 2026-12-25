import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
  within,
} from "@testing-library/react-native"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { Keyboard, Platform, StyleSheet, TextInput } from "react-native"
import { GestureHandlerRootView, State } from "react-native-gesture-handler"
import {
  fireGestureHandler,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils"

import { haptics } from "@/design"
import {
  type ChecklistItem,
  useChecklist,
  useChecklistActions,
} from "@/features/event-checklists/data"
import { inAccount } from "@/test-support/in-account"
import { usePlatform } from "@/test-support/platform"
import { Colors, MinTouchTarget, TypeRamp } from "@/theme"
import { contrastRatio } from "@/theme/contrast"

import { EventChecklist } from "./event-checklist"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 402,
    height: 874,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

// Presentational checklist section (70% floor): renders through the real theme +
// i18n trees. The reactive read + the write controller are mocked so the
// render/interaction wiring (add → action + focus, toggle → setChecked, edit →
// setContent, the a11y move-up/down → reorder, remove → delete, the long-press
// drag → reorder, and the failure surface) is provable without
// a SQLite/firebase dependency (the data layer is proven in its own tests, the
// drag's slot math in reorder-math.test.ts).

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
  reorder: jest.fn((_order: readonly string[]) => Promise.resolve(true)),
  remove: jest.fn(),
  failed: false,
}

// GestureDetector requires the root view the app layout mounts.
function renderChecklist(
  props: { onReorderActiveChange?: (active: boolean) => void } = {},
) {
  return render(<EventChecklist eventUid="ev-1" {...props} />, {
    wrapper: GestureHandlerRootView,
  })
}

const ROW_HEIGHT = 44

// Each row reports its measured height, as onLayout does on device.
async function layoutRows(heights: Record<string, number>) {
  for (const [uuid, height] of Object.entries(heights)) {
    await fireEvent(screen.getByTestId(`checklist-slot-${uuid}`), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 320, height } },
    })
  }
}

// A full hold-and-drag on a row: the pan activates (the long press elapsed),
// travels through `travel`, then ends (or is interrupted).
async function dragRow(
  uuid: string,
  travel: number[],
  end: typeof State.END | typeof State.CANCELLED = State.END,
) {
  await act(async () => {
    fireGestureHandler(getByGestureTestId(`checklist-slot-${uuid}-drag`), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: 0 },
      ...travel.map((translationY) => ({
        state: State.ACTIVE,
        translationY,
      })),
      { state: end, translationY: travel.at(-1) ?? 0 },
    ])
  })
  // The UI thread hands lift / slot / drop back to React as microtasks.
  await act(async () => {
    await Promise.resolve()
  })
}

function renderedOrder() {
  return screen
    .getAllByTestId(/^checklist-input-/)
    .map((input) => String(input.props.testID).replace("checklist-input-", ""))
}

function threeItems() {
  return [
    item({ uuid: "u-1", content: "Lab coat", order: 1 }),
    item({ uuid: "u-2", content: "Goggles", order: 2 }),
    item({ uuid: "u-3", content: "Gloves", order: 3 }),
  ]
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
  mockScheme = "light"
  mockFontScale = 1
  mockUseChecklist.mockReturnValue([])
  mockUseChecklistActions.mockReturnValue({ ...actions, failed: false })
})

// The note's text is a child of its input (see EventChecklistRow), so read
// what the row renders rather than the input's display value.
const noteText = (uuid: string) =>
  screen.getByTestId(`checklist-text-${uuid}`).props.children as string

describe("EventChecklist", () => {
  it("renders the section heading and the add row", async () => {
    await renderChecklist()
    expect(screen.getByRole("header", { name: "Checklist" })).toBeTruthy()
    expect(
      within(screen.getByLabelText("Add a task to the checklist")).getByText(
        "Add task",
      ),
    ).toHaveStyle({ color: Colors.light.actionText })
    expect(screen.queryByTestId("checklist-progress")).toBeNull()
  })

  it("renders an item's content + a checkbox exposing its checked state", async () => {
    mockUseChecklist.mockReturnValue([
      item({ content: "Lab coat", isChecked: true }),
    ])
    await renderChecklist()
    expect(noteText("u-1")).toBe("Lab coat")
    const checkbox = screen.getByRole("checkbox")
    expect(checkbox.props.accessibilityState.checked).toBe(true)
  })

  it("names each checkbox after its task, and says done in its state alone", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "done", content: " Lab coat ", isChecked: true }),
      item({ uuid: "open", content: "Goggles", order: 2 }),
      item({ uuid: "empty", content: " ", order: 3 }),
    ])
    await renderChecklist()
    expect(
      screen.getByRole("checkbox", { name: "Lab coat", checked: true }),
    ).toBeOnTheScreen()
    expect(
      screen.getByRole("checkbox", { name: "Goggles", checked: false }),
    ).toBeOnTheScreen()
    expect(
      screen.getByRole("checkbox", { name: "Task without text" }),
    ).toBeOnTheScreen()

    await fireEvent.changeText(
      screen.getByTestId("checklist-input-empty"),
      "Gloves",
    )
    expect(screen.getByRole("checkbox", { name: "Gloves" })).toBeOnTheScreen()
  })

  it("takes the touch on the whole row that adds a task", async () => {
    await renderChecklist()
    expect(screen.getByTestId("checklist-add")).toHaveStyle({
      minHeight: 44,
      paddingHorizontal: 16,
      paddingVertical: 12,
    })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("checklist-add-row-content").props.style,
      ),
    ).not.toHaveProperty("paddingVertical")
  })

  it("puts the circle over the note at the accessibility text sizes", async () => {
    mockUseChecklist.mockReturnValue([item()])
    const { rerender } = await renderChecklist()
    const line = () => screen.getByTestId("checklist-line-u-1")
    expect(line()).toHaveStyle({ flexDirection: "row" })
    mockFontScale = 3.1
    await rerender(<EventChecklist eventUid="ev-1" />)
    expect(line()).not.toHaveStyle({ flexDirection: "row" })
    expect(screen.getByTestId("checklist-add")).not.toHaveStyle({
      flexDirection: "row",
    })
  })

  it("calls add when the add control is pressed", async () => {
    await renderChecklist()
    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Add a task to the checklist"))
    expect(actions.add).toHaveBeenCalled()
  })

  it("wires the add → new-item sequence (D6 — the live read surfaces the added item)", async () => {
    // add resolves with "new-uuid"; the live read then surfaces that item, the
    // row the component auto-focuses. CI asserts the wiring (the add fires and the
    // matching row renders); the keyboard-raise feel is the on-device pass.
    mockUseChecklist.mockReturnValue([item({ uuid: "new-uuid", content: "" })])
    await renderChecklist()
    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Add a task to the checklist"))
    expect(actions.add).toHaveBeenCalled()
    expect(screen.getByTestId("checklist-input-new-uuid")).toBeTruthy()
  })

  it("toggles an item via the checkbox", async () => {
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", isChecked: false })])
    await renderChecklist()
    const user = userEvent.setup()
    await user.press(screen.getByTestId("checklist-check-u-1"))
    expect(actions.setChecked).toHaveBeenCalledWith("u-1", true)
  })

  it("edits an item's content via the inline input", async () => {
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "" })])
    await renderChecklist()
    const user = userEvent.setup()
    await user.type(screen.getByTestId("checklist-input-u-1"), "X")
    expect(actions.setContent).toHaveBeenCalledWith("u-1", "X")
  })

  // Regression (G7-#4): the note input was single-line, so a multi-line
  // homework note (Flutter `maxLines: null`) was cut off and Return could not
  // break a line.
  it("edits a multi-line note in a growing input where Return breaks the line", async () => {
    const note = "Exercises 1-4\nRead chapter 2"
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: note })])
    await renderChecklist()
    const input = screen.getByTestId("checklist-input-u-1")
    expect(input.props.multiline).toBe(true)
    expect(input.props.submitBehavior).toBe("newline")
    expect(input.props.scrollEnabled).toBe(false)
    expect(noteText("u-1")).toBe(note)

    await fireEvent.changeText(input, `${note}\nBring calculator`)
    expect(actions.setContent).toHaveBeenLastCalledWith(
      "u-1",
      `${note}\nBring calculator`,
    )
  })

  it("keeps every typed character while the live value lags behind the writes", async () => {
    // TIM-268: `item.content` comes from an async live query over SQLite, so it
    // trails the keystrokes. A stale re-emission must never clobber what the user
    // has typed — that silently dropped characters AND persisted the truncation.
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "" })])
    const { rerender } = await renderChecklist()
    const input = screen.getByTestId("checklist-input-u-1")

    // Three keystrokes, none of which the live read has echoed back yet.
    for (const typed of ["B", "Bu", "Buy"]) {
      await fireEvent.changeText(input, typed)
    }
    expect(actions.setContent).toHaveBeenLastCalledWith("u-1", "Buy")
    expect(noteText("u-1")).toBe("Buy")

    // The live read finally re-emits — still two writes behind.
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "B" })])
    await rerender(<EventChecklist eventUid="ev-1" />)

    expect(noteText("u-1")).toBe("Buy")

    // ...and again, one write behind. Each echo must drop only itself and what
    // preceded it: forgetting the *rest* of the writes makes this second echo
    // look external, and the row adopts "Bu" over what the user typed. One echo
    // per keystroke is the normal path, so this is the common case, not an edge.
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "Bu" })])
    await rerender(<EventChecklist eventUid="ev-1" />)

    expect(noteText("u-1")).toBe("Buy")
  })

  it("adopts a live value the row never wrote", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", content: "Lab coat" }),
    ])
    const { rerender } = await renderChecklist()

    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "Gloves" })])
    await rerender(<EventChecklist eventUid="ev-1" />)

    expect(noteText("u-1")).toBe("Gloves")
  })

  it("draws no `•••` menu: a row is driven by native gestures alone", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    expect(screen.queryByTestId("checklist-more-u-1")).toBeNull()
    expect(screen.queryByLabelText("Item actions")).toBeNull()
    expect(screen.queryByRole("button", { name: /actions/i })).toBeNull()
  })

  it("deletes an item from its red trailing swipe action", async () => {
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1" })])
    await renderChecklist()
    const user = userEvent.setup()
    await user.press(
      screen.getByTestId("checklist-swipe-u-1-delete", {
        includeHiddenElements: true,
      }),
    )
    expect(actions.remove).toHaveBeenCalledWith("u-1")
  })

  it("withholds Move up on the first note and Move down on the last", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    const names = (uuid: string) =>
      screen
        .getByTestId(`checklist-input-${uuid}`)
        .props.accessibilityActions.map((a: { name: string }) => a.name)
    expect(names("u-1")).toEqual(["move-down", "delete"])
    expect(names("u-2")).toEqual(["move-up", "move-down", "delete"])
    expect(names("u-3")).toEqual(["move-up", "delete"])
  })

  it("moves a note up through its accessibility action", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await fireEvent(
      screen.getByTestId("checklist-input-u-3"),
      "accessibilityAction",
      { nativeEvent: { actionName: "move-up" } },
    )
    expect(actions.moveUp).toHaveBeenCalledWith("u-3")
  })

  it("deletes through the accessibility action with a commit haptic", async () => {
    const impact = jest.spyOn(haptics, "impactMedium")
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1" })])
    await renderChecklist()
    await fireEvent(
      screen.getByTestId("checklist-input-u-1"),
      "accessibilityAction",
      { nativeEvent: { actionName: "delete" } },
    )
    expect(actions.remove).toHaveBeenCalledWith("u-1")
    expect(impact).toHaveBeenCalledTimes(1)
    impact.mockRestore()
  })

  it("exposes reorder and delete as accessibility actions on the note", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", order: 1 }),
      item({ uuid: "u-2", order: 2 }),
    ])
    await renderChecklist()
    const first = screen.getByTestId("checklist-input-u-1")
    expect(
      first.props.accessibilityActions.map((a: { name: string }) => a.name),
    ).toEqual(["move-down", "delete"])
    await fireEvent(first, "accessibilityAction", {
      nativeEvent: { actionName: "move-down" },
    })
    expect(actions.moveDown).toHaveBeenCalledWith("u-1")
    await fireEvent(
      screen.getByTestId("checklist-input-u-2"),
      "accessibilityAction",
      {
        nativeEvent: { actionName: "delete" },
      },
    )
    expect(actions.remove).toHaveBeenCalledWith("u-2")
  })

  it("removes an empty item on backspace, but not a non-empty one", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", content: "" }),
      item({ uuid: "u-2", content: "Keep", order: 2 }),
    ])
    await renderChecklist()
    await fireEvent(screen.getByTestId("checklist-input-u-2"), "keyPress", {
      nativeEvent: { key: "Backspace" },
    })
    expect(actions.remove).not.toHaveBeenCalled()
    await fireEvent(screen.getByTestId("checklist-input-u-1"), "keyPress", {
      nativeEvent: { key: "Backspace" },
    })
    expect(actions.remove).toHaveBeenCalledWith("u-1")
  })

  it("draws a circular check, filled in the brand color with a struck-through note when done", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", isChecked: true }),
      item({ uuid: "u-2", isChecked: false, order: 2 }),
    ])
    await renderChecklist()
    expect(screen.getByTestId("checklist-input-u-1")).toHaveStyle({
      color: Colors.light.textSecondary,
    })
    expect(screen.getByTestId("checklist-text-u-1")).toHaveStyle({
      textDecorationLine: "line-through",
    })
    expect(screen.getByTestId("checklist-text-u-2")).not.toHaveStyle({
      textDecorationLine: "line-through",
    })
  })

  // Regression: iOS recycles native text inputs across the whole app, and an
  // input styled `line-through` passed that strike to the next field's
  // placeholder (onboarding's Formation field). Only the note's text is struck.
  it("never puts a text decoration on the note input itself", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", isChecked: true }),
      item({ uuid: "u-2", isChecked: false, order: 2 }),
    ])
    await renderChecklist()
    for (const uuid of ["u-1", "u-2"]) {
      expect(
        StyleSheet.flatten(
          screen.getByTestId(`checklist-input-${uuid}`).props.style,
        ).textDecorationLine,
      ).toBeUndefined()
    }
  })

  it("shows done / total progress beside the heading", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", isChecked: true }),
      item({ uuid: "u-2", order: 2 }),
      item({ uuid: "u-3", order: 3 }),
    ])
    await renderChecklist()
    const progress = screen.getByTestId("checklist-progress")
    expect(progress).toHaveTextContent("1/3")
    expect(progress.props.accessibilityLabel).toBe("Tasks completed: 1 of 3")
  })

  it("plays a selection haptic when an item is toggled", async () => {
    const selection = jest.spyOn(haptics, "selection")
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1" })])
    await renderChecklist()
    const user = userEvent.setup()
    await user.press(screen.getByTestId("checklist-check-u-1"))
    expect(selection).toHaveBeenCalledTimes(1)
    selection.mockRestore()
  })

  it("surfaces an accessible failure state when a write failed", async () => {
    mockUseChecklistActions.mockReturnValue({ ...actions, failed: true })
    await renderChecklist()
    expect(
      screen.getByText(
        "We couldn't save your checklist change. Please try again.",
      ),
    ).toBeTruthy()
  })
  it("focuses the added item exactly once — later re-renders never steal focus back (G3-C5)", async () => {
    // The jest TextInput mock exposes `focus` as a shared prototype jest.fn.
    const focus = (TextInput.prototype as unknown as { focus: jest.Mock }).focus
    focus.mockClear()
    mockUseChecklist.mockReturnValue([
      item({ uuid: "other", content: "Other", order: 1 }),
      item({ uuid: "new-uuid", content: "", order: 2 }),
    ])
    const { rerender } = await renderChecklist()
    expect(focus).not.toHaveBeenCalled()

    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Add a task to the checklist"))
    expect(focus).toHaveBeenCalledTimes(1)

    // Typing in another row, toggling a checkbox and the live read re-emitting
    // all re-render; the one-shot focus request was consumed, so the new row
    // must not re-focus (the old callback ref re-focused on every render).
    await fireEvent.changeText(
      screen.getByTestId("checklist-input-other"),
      "Ot",
    )
    await user.press(screen.getByTestId("checklist-check-other"))
    // …and the live read re-emits (the toggle landed), re-rendering every row.
    mockUseChecklist.mockReturnValue([
      item({ uuid: "other", content: "Ot", isChecked: true, order: 1 }),
      item({ uuid: "new-uuid", content: "", order: 2 }),
    ])
    await rerender(<EventChecklist eventUid="ev-1" />)
    await rerender(<EventChecklist eventUid="ev-1" />)
    expect(focus).toHaveBeenCalledTimes(1)
  })
})

describe.each(["ios", "android"] as const)(
  "the prompt of an empty task on %s",
  (platform) => {
    usePlatform(platform)

    it.each(["light", "dark"] as const)("can be read in %s", async (scheme) => {
      mockScheme = scheme
      mockUseChecklist.mockReturnValue([item({ content: "" })])
      await renderChecklist()
      const prompt = screen.getByPlaceholderText("New task").props
        .placeholderTextColor as string
      const ground =
        platform === "android"
          ? Colors[scheme].background
          : (StyleSheet.flatten(
              screen.getByTestId("checklist-row-u-1").props.style,
            ).backgroundColor as string)
      expect(contrastRatio(prompt, ground)).toBeGreaterThanOrEqual(4.5)
    })
  },
)

describe("EventChecklist on the plain page of Android", () => {
  usePlatform("android")

  const renderTasks = (items: ChecklistItem[]) => {
    mockUseChecklist.mockReturnValue(items)
    return render(<EventChecklist eventUid="ev-1" eventColor="#FFE08A" />, {
      wrapper: GestureHandlerRootView,
    })
  }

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
    // Jest loads the 44 pt of iPhone here, the app the 48 dp of Android.
    for (const uuid of ["done", "open"]) {
      const circle = screen.getByTestId(`checklist-check-${uuid}`)
      const { minWidth, minHeight } = StyleSheet.flatten(
        circle.props.style,
      ) as { minWidth: number; minHeight: number }
      const slop = circle.props.hitSlop as number
      expect([minWidth + 2 * slop, minHeight + 2 * slop]).toEqual([
        MinTouchTarget,
        MinTouchTarget,
      ])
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
      fontWeight: 600,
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
    await renderTasks(threeItems())
    await fireEvent.press(screen.getByTestId("checklist-check-u-1"))
    expect(actions.setChecked).toHaveBeenCalledWith("u-1", true)
    expect(
      screen.getByTestId("checklist-open-u-1", { includeHiddenElements: true }),
    ).toHaveStyle({ position: "absolute", start: 52 })
  })
})

describe("EventChecklist long-press drag", () => {
  // The Reanimated Jest mock lands every spring at once, so a drag plays
  // lift → travel → release → settle → commit synchronously; what is proven
  // here is the wiring (haptics, keyboard, scroll lock, the persisted order,
  // the optimistic order and the remount hand-off). The slot math is proven in
  // reorder-math.test.ts; the feel is the on-device pass.

  it("lifts with a firm haptic, dismisses the keyboard and locks the page", async () => {
    const impact = jest.spyOn(haptics, "impactMedium")
    const dismiss = jest.spyOn(Keyboard, "dismiss")
    const onReorderActiveChange = jest.fn()
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist({ onReorderActiveChange })
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })

    await dragRow("u-1", [10])

    expect(impact).toHaveBeenCalledTimes(1)
    expect(dismiss).toHaveBeenCalledTimes(1)
    // Locked at the lift, released with the finger.
    expect(onReorderActiveChange.mock.calls).toEqual([[true], [false]])
    impact.mockRestore()
    dismiss.mockRestore()
  })

  it("ticks a selection haptic each time the row claims a new slot", async () => {
    const selection = jest.spyOn(haptics, "selection")
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })

    // Half a row is not enough; past the next midpoint it is, twice over.
    await dragRow("u-1", [10, 22, 30, 70])

    expect(selection).toHaveBeenCalledTimes(2)
    selection.mockRestore()
  })

  it("persists the dropped order and shows it at once", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })

    await dragRow("u-1", [30])

    expect(actions.reorder).toHaveBeenCalledWith(["u-2", "u-1", "u-3"])
    // The live read has not re-emitted yet; the drop's order stands in for it.
    expect(renderedOrder()).toEqual(["u-2", "u-1", "u-3"])
  })

  it("keeps the order once the live read catches up", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    const { rerender } = await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })
    await dragRow("u-3", [-50])
    expect(renderedOrder()).toEqual(["u-1", "u-3", "u-2"])

    const [first, second, third] = threeItems()
    if (!first || !second || !third) throw new Error("fixture")
    mockUseChecklist.mockReturnValue([first, third, second])
    await rerender(<EventChecklist eventUid="ev-1" />)
    expect(renderedOrder()).toEqual(["u-1", "u-3", "u-2"])

    // The optimistic order retired: a later change (an a11y move landing)
    // shows the live order, not the old drop.
    mockUseChecklist.mockReturnValue([third, first, second])
    await rerender(<EventChecklist eventUid="ev-1" />)
    expect(renderedOrder()).toEqual(["u-3", "u-1", "u-2"])
  })

  it("measures wrapped notes: a short drag does not pass a three-line note", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    // u-2 wraps onto three lines (88 pt): 30 pt of travel passed a one-line
    // note above, but is short of this one's midpoint.
    await layoutRows({ "u-1": ROW_HEIGHT, "u-2": 88, "u-3": ROW_HEIGHT })

    await dragRow("u-1", [30])

    expect(actions.reorder).not.toHaveBeenCalled()
    expect(renderedOrder()).toEqual(["u-1", "u-2", "u-3"])
  })

  it("remounts only the rows the drop moved, so no stale offset survives", async () => {
    mockUseChecklist.mockReturnValue([
      ...threeItems(),
      item({ uuid: "u-4", content: "Notebook", order: 4 }),
    ])
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
      "u-4": ROW_HEIGHT,
    })
    const before = {
      "u-1": screen.getByTestId("checklist-input-u-1"),
      "u-2": screen.getByTestId("checklist-input-u-2"),
      "u-4": screen.getByTestId("checklist-input-u-4"),
    }

    // u-2 to slot 2: u-2 and u-3 swap; u-1 and u-4 never moved.
    await dragRow("u-2", [30])

    expect(renderedOrder()).toEqual(["u-1", "u-3", "u-2", "u-4"])
    expect(screen.getByTestId("checklist-input-u-1")).toBe(before["u-1"])
    expect(screen.getByTestId("checklist-input-u-4")).toBe(before["u-4"])
    expect(screen.getByTestId("checklist-input-u-2")).not.toBe(before["u-2"])
  })

  it("drops back home on a release over its own slot — no write", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })

    await dragRow("u-2", [10, -10])

    expect(actions.reorder).not.toHaveBeenCalled()
    expect(renderedOrder()).toEqual(["u-1", "u-2", "u-3"])
  })

  it("puts the row back when the drag is interrupted", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })

    await dragRow("u-1", [70], State.CANCELLED)

    expect(actions.reorder).not.toHaveBeenCalled()
    expect(renderedOrder()).toEqual(["u-1", "u-2", "u-3"])
  })

  it("shows the stored order again when the write fails", async () => {
    mockUseChecklistActions.mockReturnValue({
      ...actions,
      reorder: jest.fn(() => Promise.resolve(false)),
    })
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })

    await dragRow("u-1", [30])
    await act(async () => {
      await Promise.resolve()
    })

    expect(renderedOrder()).toEqual(["u-1", "u-2", "u-3"])
  })

  it("can drag again once a drop settled", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })

    await dragRow("u-1", [30])
    // The second drag snapshots the order the first one showed.
    await dragRow("u-3", [-80])

    expect(actions.reorder).toHaveBeenLastCalledWith(["u-3", "u-2", "u-1"])
    expect(renderedOrder()).toEqual(["u-3", "u-2", "u-1"])
  })

  it("never lifts a lone item", async () => {
    const impact = jest.spyOn(haptics, "impactMedium")
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1" })])
    await renderChecklist()

    const gesture = getByGestureTestId(
      "checklist-slot-u-1-drag",
    ) as unknown as {
      config: { enabled?: boolean }
    }
    expect(gesture.config.enabled).toBe(false)
    await dragRow("u-1", [30])
    expect(impact).not.toHaveBeenCalled()
    impact.mockRestore()
  })

  it("does not lift the note being edited, so a hold there moves the cursor", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    const enabled = () =>
      (
        getByGestureTestId("checklist-slot-u-2-drag") as unknown as {
          config: { enabled?: boolean }
        }
      ).config.enabled

    expect(enabled()).toBe(true)
    await fireEvent(screen.getByTestId("checklist-input-u-2"), "focus")
    expect(enabled()).toBe(false)
    await fireEvent(screen.getByTestId("checklist-input-u-2"), "blur")
    expect(enabled()).toBe(true)
  })
})

// Jest has no text field of Android, so these tests check what covers it: the
// field must not get the touch of a row that can lift.
describe("the text of a row on Android", () => {
  const os = Platform.OS
  beforeEach(() => {
    Platform.OS = "android"
  })
  afterEach(() => {
    Platform.OS = os
  })

  const cover = (uuid: string) =>
    screen.queryByTestId(`checklist-open-${uuid}`, {
      includeHiddenElements: true,
    })

  it("is covered while the row can lift, and free in the note being edited", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    const covered = () =>
      ["u-1", "u-2", "u-3"].filter((uuid) => cover(uuid) !== null)

    expect(covered()).toEqual(["u-1", "u-2", "u-3"])
    expect(StyleSheet.flatten(cover("u-2")?.props.style)).toMatchObject({
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    })
    await fireEvent(screen.getByTestId("checklist-input-u-2"), "focus")
    expect(covered()).toEqual(["u-1", "u-3"])
    await fireEvent(screen.getByTestId("checklist-input-u-2"), "blur")
    expect(covered()).toEqual(["u-1", "u-2", "u-3"])
  })

  it("opens the note at one tap, with the cursor at its end, also after a drag", async () => {
    const input = TextInput.prototype as unknown as {
      focus: jest.Mock
      setSelection?: jest.Mock
    }
    // The jest TextInput mock has `focus` but no `setSelection`.
    const setSelection = jest.fn()
    input.setSelection = setSelection
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    await layoutRows({
      "u-1": ROW_HEIGHT,
      "u-2": ROW_HEIGHT,
      "u-3": ROW_HEIGHT,
    })
    await dragRow("u-1", [30])
    expect(renderedOrder()).toEqual(["u-2", "u-1", "u-3"])

    input.focus.mockClear()
    const area = cover("u-1")
    if (area === null) throw new Error("nothing covers the text")
    await fireEvent.press(area)

    expect(setSelection).toHaveBeenCalledWith(8, 8)
    expect(input.focus).toHaveBeenCalledTimes(1)
    expect(input.focus.mock.contexts[0]).toMatchObject({
      props: { testID: "checklist-input-u-1" },
    })
    delete input.setSelection
  })

  it("is not covered in a lone row, which never lifts", async () => {
    mockUseChecklist.mockReturnValue([item()])
    await renderChecklist()
    expect(cover("u-1")).toBeNull()
  })

  // The note and the circle answer their own touches; the row gets the others.
  it("has a lone row that opens the note around its text too", async () => {
    const input = TextInput.prototype as unknown as {
      focus: jest.Mock
      setSelection?: jest.Mock
    }
    const setSelection = jest.fn()
    input.setSelection = setSelection
    mockUseChecklist.mockReturnValue([item({ content: "Goggles" })])
    await renderChecklist()
    input.focus.mockClear()
    const row = () =>
      screen.getByTestId("checklist-row-u-1", { includeHiddenElements: true })
    expect(row().props).toMatchObject({
      accessible: false,
      importantForAccessibility: "no",
      focusable: false,
    })

    await fireEvent.press(row())
    expect(setSelection).toHaveBeenCalledWith(7, 7)
    expect(input.focus).toHaveBeenCalledTimes(1)

    // Beside the text of the note being edited, the cursor stays where it is.
    await fireEvent(screen.getByTestId("checklist-input-u-1"), "focus")
    await fireEvent.press(row())
    expect(setSelection).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByTestId("checklist-check-u-1"))
    expect(actions.setChecked).toHaveBeenCalledWith("u-1", true)
    expect(input.focus).toHaveBeenCalledTimes(1)
    delete input.setSelection
  })

  it("stays the only thing a screen reader finds on the text", async () => {
    mockUseChecklist.mockReturnValue(threeItems())
    await renderChecklist()
    expect(cover("u-1")?.props).toMatchObject({
      accessible: false,
      importantForAccessibility: "no",
      focusable: false,
    })
    await fireEvent(
      screen.getByTestId("checklist-input-u-1"),
      "accessibilityAction",
      { nativeEvent: { actionName: "move-down" } },
    )
    expect(actions.moveDown).toHaveBeenCalledWith("u-1")
  })
})

// Only a phone shows a keyboard. These tests check who asks for it: the field
// itself when it arrives, or a focus call. Both together lose the keyboard.
describe("the keyboard of an added item", () => {
  const os = Platform.OS
  const focus = (TextInput.prototype as unknown as { focus: jest.Mock }).focus
  beforeEach(() => focus.mockClear())
  afterEach(() => {
    Platform.OS = os
  })

  const other = item({ uuid: "other", order: 1 })
  const added = item({ uuid: "new-uuid", content: "", order: 2 })
  const addItem = async (before: ChecklistItem[]) => {
    mockUseChecklist.mockReturnValue(before)
    const { rerender } = await renderChecklist()
    // No ripple in Jest: a full press of Android needs its native commands.
    await fireEvent.press(screen.getByLabelText("Add a task to the checklist"))
    mockUseChecklist.mockReturnValue([other, added])
    await rerender(<EventChecklist eventUid="ev-1" />)
  }
  const asks = (uuid: string) =>
    screen.getByTestId(`checklist-input-${uuid}`).props.autoFocus

  it("is asked by the new field alone on Android", async () => {
    Platform.OS = "android"
    await addItem([other])
    expect(asks("new-uuid")).toBe(true)
    expect(asks("other")).toBe(false)
    expect(focus).not.toHaveBeenCalled()
  })

  it("is asked by one focus call when Android already drew the row", async () => {
    Platform.OS = "android"
    await addItem([other, added])
    expect(asks("new-uuid")).toBe(false)
    expect(focus).toHaveBeenCalledTimes(1)
  })

  it("is not asked again by a row that a drag drew again", async () => {
    Platform.OS = "android"
    await addItem([other])
    await layoutRows({ other: ROW_HEIGHT, "new-uuid": ROW_HEIGHT })
    await dragRow("new-uuid", [-50])
    expect(renderedOrder()).toEqual(["new-uuid", "other"])
    expect(asks("new-uuid")).toBe(false)
    expect(focus).not.toHaveBeenCalled()
  })

  it("is asked by one focus call on iOS", async () => {
    await addItem([other])
    expect(asks("new-uuid")).toBe(false)
    expect(focus).toHaveBeenCalledTimes(1)
  })
})

it("leaves the text of a row to the field on iOS", async () => {
  mockUseChecklist.mockReturnValue(threeItems())
  await renderChecklist()
  expect(
    screen.queryByTestId("checklist-open-u-1", { includeHiddenElements: true }),
  ).toBeNull()
})

it("says under a task that the account refused it", async () => {
  mockUseChecklist.mockReturnValue(threeItems())
  await render(
    inAccount(<EventChecklist eventUid="ev-1" />, {
      state: STATES.itemsRefused,
      refused: [
        {
          kind: "task",
          record: "u-2",
          name: "Goggles",
          refused: [{ field: "text", reason: "too_long" }],
        },
      ],
    }),
    { wrapper: GestureHandlerRootView },
  )
  expect(await screen.findAllByText(/^Too long to sync/)).toHaveLength(1)
  expect(
    within(screen.getByTestId("checklist-slot-u-2")).getByTestId(
      "account-item-notice",
    ),
  ).toBeOnTheScreen()
})
