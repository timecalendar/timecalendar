import { afterEach, describe, expect, it } from "vitest"
import { isShortcutBlocked } from "./useKeyboardShortcuts"

function keyEvent(
  target: EventTarget | null,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: "w", ...init })
  Object.defineProperty(event, "target", { value: target })
  return event
}

describe("isShortcutBlocked", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("allows plain keys on normal page elements", () => {
    const div = document.createElement("div")
    document.body.appendChild(div)
    expect(isShortcutBlocked(keyEvent(div))).toBe(false)
  })

  it("blocks when modifier keys are pressed", () => {
    const div = document.createElement("div")
    expect(isShortcutBlocked(keyEvent(div, { ctrlKey: true }))).toBe(true)
    expect(isShortcutBlocked(keyEvent(div, { metaKey: true }))).toBe(true)
    expect(isShortcutBlocked(keyEvent(div, { altKey: true }))).toBe(true)
  })

  it("blocks inside form inputs, textareas, selects, and contenteditable", () => {
    for (const tag of ["input", "textarea", "select"] as const) {
      const el = document.createElement(tag)
      document.body.appendChild(el)
      expect(isShortcutBlocked(keyEvent(el))).toBe(true)
    }
    const editable = document.createElement("div")
    editable.setAttribute("contenteditable", "true")
    document.body.appendChild(editable)
    expect(isShortcutBlocked(keyEvent(editable))).toBe(true)
  })

  it("blocks while a visible MUI modal is open, and allows when hidden", () => {
    const div = document.createElement("div")
    const modal = document.createElement("div")
    modal.className = "MuiModal-root"
    document.body.append(div, modal)
    expect(isShortcutBlocked(keyEvent(div))).toBe(true)

    modal.classList.add("MuiModal-hidden")
    expect(isShortcutBlocked(keyEvent(div))).toBe(false)
  })
})
