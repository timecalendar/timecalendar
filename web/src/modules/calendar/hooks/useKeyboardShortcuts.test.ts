import { render } from "@testing-library/react"
import { createElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  formatShortcutKey,
  isShortcutBlocked,
  resolveShortcut,
  SHORTCUTS,
  useKeyboardShortcuts,
} from "./useKeyboardShortcuts"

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

describe("resolveShortcut", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  const onPage = () => {
    const div = document.createElement("div")
    document.body.appendChild(div)
    return div
  }

  it("maps plain keys to their actions", () => {
    const div = onPage()
    expect(resolveShortcut(keyEvent(div, { key: "w" }))).toBe("week")
    expect(resolveShortcut(keyEvent(div, { key: "ArrowLeft" }))).toBe(
      "previous",
    )
    expect(resolveShortcut(keyEvent(div, { key: "?" }))).toBe("help")
  })

  it("opens the search with ⌘K and Ctrl+K despite the modifier", () => {
    const div = onPage()
    expect(resolveShortcut(keyEvent(div, { key: "k", metaKey: true }))).toBe(
      "search",
    )
    expect(resolveShortcut(keyEvent(div, { key: "k", ctrlKey: true }))).toBe(
      "search",
    )
    expect(resolveShortcut(keyEvent(div, { key: "K", ctrlKey: true }))).toBe(
      "search",
    )
    // Non-Latin layouts report the physical key.
    expect(
      resolveShortcut(keyEvent(div, { key: "л", code: "KeyK", metaKey: true })),
    ).toBe("search")
    // A Latin layout that puts another letter there keeps that letter.
    expect(
      resolveShortcut(keyEvent(div, { key: "t", code: "KeyK", metaKey: true })),
    ).toBeNull()
  })

  it("does not take over other modifier combinations", () => {
    const div = onPage()
    expect(resolveShortcut(keyEvent(div, { key: "k" }))).toBeNull()
    expect(
      resolveShortcut(
        keyEvent(div, { key: "k", ctrlKey: true, shiftKey: true }),
      ),
    ).toBeNull()
    expect(
      resolveShortcut(keyEvent(div, { key: "k", ctrlKey: true, altKey: true })),
    ).toBeNull()
    expect(resolveShortcut(keyEvent(div, { key: "w", ctrlKey: true }))).toBe(
      null,
    )
  })

  it("opens the search with ⌘K even from a text field", () => {
    const input = document.createElement("input")
    document.body.appendChild(input)
    expect(resolveShortcut(keyEvent(input, { key: "k", ctrlKey: true }))).toBe(
      "search",
    )
  })

  it("ignores ⌘K over an open dialog and when repeated", () => {
    const div = onPage()
    expect(
      resolveShortcut(keyEvent(div, { key: "k", metaKey: true, repeat: true })),
    ).toBeNull()
    const modal = document.createElement("div")
    modal.className = "MuiModal-root"
    document.body.appendChild(modal)
    expect(
      resolveShortcut(keyEvent(div, { key: "k", metaKey: true })),
    ).toBeNull()
  })

  it("opens the search with / on the page but not while typing", () => {
    const div = onPage()
    expect(resolveShortcut(keyEvent(div, { key: "/" }))).toBe("search")
    // "/" is Shift+: on AZERTY keyboards: Shift alone never blocks.
    expect(resolveShortcut(keyEvent(div, { key: "/", shiftKey: true }))).toBe(
      "search",
    )
    const input = document.createElement("input")
    document.body.appendChild(input)
    expect(resolveShortcut(keyEvent(input, { key: "/" }))).toBeNull()
    const modal = document.createElement("div")
    modal.className = "MuiModal-root"
    document.body.appendChild(modal)
    expect(resolveShortcut(keyEvent(div, { key: "/" }))).toBeNull()
  })
})

describe("formatShortcutKey", () => {
  it("renders the platform modifier", () => {
    expect(formatShortcutKey("Mod K", true)).toBe("⌘K")
    expect(formatShortcutKey("Mod K", false)).toBe("Ctrl K")
    expect(formatShortcutKey("/", true)).toBe("/")
  })

  it("lists the search shortcut in the reference", () => {
    expect(SHORTCUTS.find((shortcut) => shortcut.keys.includes("/"))).toEqual({
      keys: ["Mod K", "/"],
      label: "Rechercher un cours",
    })
  })
})

describe("useKeyboardShortcuts", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  it("triggers search on Ctrl+K and prevents default even when a modal is open", () => {
    const search = vi.fn()
    const noop = vi.fn()
    function Harness() {
      useKeyboardShortcuts({
        previous: noop,
        next: noop,
        today: noop,
        workWeek: noop,
        week: noop,
        day: noop,
        agenda: noop,
        search,
        help: noop,
      })
      return null
    }
    const { unmount } = render(createElement(Harness))

    const openEvent = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      cancelable: true,
    })
    window.dispatchEvent(openEvent)
    expect(openEvent.defaultPrevented).toBe(true)
    expect(search).toHaveBeenCalledTimes(1)

    const modal = document.createElement("div")
    modal.className = "MuiModal-root"
    document.body.appendChild(modal)
    const blockedEvent = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      cancelable: true,
    })
    window.dispatchEvent(blockedEvent)
    expect(blockedEvent.defaultPrevented).toBe(true)
    expect(search).toHaveBeenCalledTimes(1)
    unmount()
  })
})
