import {
  fireEvent,
  render,
  screen,
  userEvent,
  within,
} from "@testing-library/react-native"
import { TextInput } from "react-native"

import {
  type ChecklistItem,
  useChecklist,
  useChecklistActions,
} from "@/features/event-checklists/data"
import { Colors } from "@/theme"

import { EventChecklist } from "./event-checklist"

// Presentational checklist section (70% floor): renders through the real theme +
// i18n trees. The reactive read + the write controller are mocked so the
// render/interaction wiring (add → action + focus, toggle → setChecked, edit →
// setContent, move-up/down → reorder, remove → delete, the empty state, and the
// failure surface) is provable without a SQLite/firebase dependency (the data
// layer is proven in its own tests).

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
  remove: jest.fn(),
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
  mockUseChecklist.mockReturnValue([])
  mockUseChecklistActions.mockReturnValue({ ...actions, failed: false })
})

describe("EventChecklist", () => {
  it("renders the section heading and the add control", async () => {
    await render(<EventChecklist eventUid="ev-1" />)
    expect(screen.getByRole("header", { name: "Checklist" })).toBeTruthy()
    expect(
      within(screen.getByLabelText("Add a checklist item")).getByText(
        "Add note",
      ),
    ).toHaveStyle({ color: Colors.light.actionText })
  })

  it("shows the empty state when there are no items", async () => {
    await render(<EventChecklist eventUid="ev-1" />)
    expect(screen.getByText("No items yet.")).toBeTruthy()
  })

  it("renders an item's content + a checkbox exposing its checked state", async () => {
    mockUseChecklist.mockReturnValue([
      item({ content: "Lab coat", isChecked: true }),
    ])
    await render(<EventChecklist eventUid="ev-1" />)
    expect(screen.getByDisplayValue("Lab coat")).toBeTruthy()
    const checkbox = screen.getByRole("checkbox")
    expect(checkbox.props.accessibilityState.checked).toBe(true)
  })

  it("calls add when the add control is pressed", async () => {
    await render(<EventChecklist eventUid="ev-1" />)
    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Add a checklist item"))
    expect(actions.add).toHaveBeenCalled()
  })

  it("wires the add → new-item sequence (D6 — the live read surfaces the added item)", async () => {
    // add resolves with "new-uuid"; the live read then surfaces that item, the
    // row the component auto-focuses. CI asserts the wiring (the add fires and the
    // matching row renders); the keyboard-raise feel is the on-device pass.
    mockUseChecklist.mockReturnValue([item({ uuid: "new-uuid", content: "" })])
    await render(<EventChecklist eventUid="ev-1" />)
    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Add a checklist item"))
    expect(actions.add).toHaveBeenCalled()
    expect(screen.getByTestId("checklist-input-new-uuid")).toBeTruthy()
  })

  it("toggles an item via the checkbox", async () => {
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", isChecked: false })])
    await render(<EventChecklist eventUid="ev-1" />)
    const user = userEvent.setup()
    await user.press(screen.getByTestId("checklist-check-u-1"))
    expect(actions.setChecked).toHaveBeenCalledWith("u-1", true)
  })

  it("edits an item's content via the inline input", async () => {
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "" })])
    await render(<EventChecklist eventUid="ev-1" />)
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
    await render(<EventChecklist eventUid="ev-1" />)
    const input = screen.getByTestId("checklist-input-u-1")
    expect(input.props.multiline).toBe(true)
    expect(input.props.submitBehavior).toBe("newline")
    expect(input.props.scrollEnabled).toBe(false)
    expect(screen.getByDisplayValue(note)).toBeTruthy()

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
    const { rerender } = await render(<EventChecklist eventUid="ev-1" />)
    const input = screen.getByTestId("checklist-input-u-1")

    // Three keystrokes, none of which the live read has echoed back yet.
    for (const typed of ["B", "Bu", "Buy"]) {
      await fireEvent.changeText(input, typed)
    }
    expect(actions.setContent).toHaveBeenLastCalledWith("u-1", "Buy")
    expect(screen.getByDisplayValue("Buy")).toBeTruthy()

    // The live read finally re-emits — still two writes behind.
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "B" })])
    await rerender(<EventChecklist eventUid="ev-1" />)

    expect(screen.getByDisplayValue("Buy")).toBeTruthy()

    // ...and again, one write behind. Each echo must drop only itself and what
    // preceded it: forgetting the *rest* of the writes makes this second echo
    // look external, and the row adopts "Bu" over what the user typed. One echo
    // per keystroke is the normal path, so this is the common case, not an edge.
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "Bu" })])
    await rerender(<EventChecklist eventUid="ev-1" />)

    expect(screen.getByDisplayValue("Buy")).toBeTruthy()
  })

  it("adopts a live value the row never wrote", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", content: "Lab coat" }),
    ])
    const { rerender } = await render(<EventChecklist eventUid="ev-1" />)

    mockUseChecklist.mockReturnValue([item({ uuid: "u-1", content: "Gloves" })])
    await rerender(<EventChecklist eventUid="ev-1" />)

    expect(screen.getByDisplayValue("Gloves")).toBeTruthy()
  })

  it("moves an item up / down via the reorder controls", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", order: 1 }),
      item({ uuid: "u-2", order: 2 }),
    ])
    await render(<EventChecklist eventUid="ev-1" />)
    const user = userEvent.setup()
    await user.press(screen.getByTestId("checklist-down-u-1"))
    expect(actions.moveDown).toHaveBeenCalledWith("u-1")
    await user.press(screen.getByTestId("checklist-up-u-2"))
    expect(actions.moveUp).toHaveBeenCalledWith("u-2")
  })

  it("disables move-up on the first item and move-down on the last", async () => {
    mockUseChecklist.mockReturnValue([
      item({ uuid: "u-1", order: 1 }),
      item({ uuid: "u-2", order: 2 }),
    ])
    await render(<EventChecklist eventUid="ev-1" />)
    expect(
      screen.getByTestId("checklist-up-u-1").props.accessibilityState.disabled,
    ).toBe(true)
    expect(
      screen.getByTestId("checklist-down-u-2").props.accessibilityState
        .disabled,
    ).toBe(true)
  })

  it("removes an item via the remove control", async () => {
    mockUseChecklist.mockReturnValue([item({ uuid: "u-1" })])
    await render(<EventChecklist eventUid="ev-1" />)
    const user = userEvent.setup()
    await user.press(screen.getByTestId("checklist-remove-u-1"))
    expect(actions.remove).toHaveBeenCalledWith("u-1")
  })

  it("surfaces an accessible failure state when a write failed", async () => {
    mockUseChecklistActions.mockReturnValue({ ...actions, failed: true })
    await render(<EventChecklist eventUid="ev-1" />)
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
    const { rerender } = await render(<EventChecklist eventUid="ev-1" />)
    expect(focus).not.toHaveBeenCalled()

    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Add a checklist item"))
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
