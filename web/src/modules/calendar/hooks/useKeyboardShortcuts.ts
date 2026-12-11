import { useEffect, useRef } from "react"

export type ShortcutHandlers = {
  previous: () => void
  next: () => void
  today: () => void
  workWeek: () => void
  week: () => void
  day: () => void
  agenda: () => void
  search: () => void
  help: () => void
}

/** `Mod` stands for ⌘ on Apple keyboards and Ctrl elsewhere. */
export const MOD_KEY = "Mod"

/** The workspace shortcuts, for the reference dialog. */
export const SHORTCUTS: readonly { keys: string[]; label: string }[] = [
  { keys: ["←"], label: "Période précédente" },
  { keys: ["→"], label: "Période suivante" },
  { keys: ["T"], label: "Aujourd'hui" },
  { keys: ["5"], label: "Vue 5 jours" },
  { keys: ["W"], label: "Vue semaine" },
  { keys: ["D"], label: "Vue jour" },
  { keys: ["A"], label: "Vue agenda" },
  { keys: [`${MOD_KEY} K`, "/"], label: "Rechercher un cours" },
  { keys: ["?"], label: "Afficher les raccourcis" },
]

export const isApplePlatform = () =>
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ??
      navigator.platform ??
      navigator.userAgent,
  )

/** `"Mod K"` → `"⌘K"` on Apple platforms, `"Ctrl K"` elsewhere. */
export const formatShortcutKey = (key: string, apple = isApplePlatform()) =>
  key.startsWith(`${MOD_KEY} `)
    ? `${apple ? "⌘" : "Ctrl "}${key.slice(MOD_KEY.length + 1)}`
    : key

const KEY_MAP: Record<string, keyof ShortcutHandlers> = {
  ArrowLeft: "previous",
  ArrowRight: "next",
  t: "today",
  "5": "workWeek",
  w: "week",
  d: "day",
  a: "agenda",
  "/": "search",
  "?": "help",
}

/** Any open MUI dialog, drawer or menu (they unmount when closed). */
const isModalOpen = () =>
  document.querySelector(".MuiModal-root:not(.MuiModal-hidden)") !== null

/** Typing in a field or working in a modal never triggers a shortcut. */
export function isShortcutBlocked(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
    return true
  const target = event.target
  if (target instanceof HTMLElement) {
    if (target.isContentEditable) return true
    if (target.closest("input, textarea, select, [contenteditable]"))
      return true
  }
  return isModalOpen()
}

/** ⌘K / Ctrl+K: the one shortcut that uses (and needs) a modifier. */
export const isSearchCombo = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  !event.altKey &&
  !event.shiftKey &&
  (event.key?.toLowerCase() === "k" ||
    // Non-Latin layouts (e.g. Cyrillic) report the physical key only.
    (event.code === "KeyK" && !/^[a-z]$/i.test(event.key ?? "")))

/**
 * ⌘K opens the search from anywhere on the page, even from a field, but not
 * over another dialog.
 */
export const isSearchComboBlocked = (event: KeyboardEvent) =>
  event.defaultPrevented || isModalOpen()

/** The shortcut a key press triggers, if any. */
export function resolveShortcut(
  event: KeyboardEvent,
): keyof ShortcutHandlers | null {
  if (isSearchCombo(event))
    return isSearchComboBlocked(event) || event.repeat ? null : "search"
  if (!event.key) return null
  if (event.repeat && event.key !== "ArrowLeft" && event.key !== "ArrowRight")
    return null
  const action =
    KEY_MAP[event.key] ??
    KEY_MAP[event.key.toLowerCase()] ??
    (event.code === "Digit5" ? "workWeek" : undefined)
  if (!action || isShortcutBlocked(event)) return null
  return action
}

export function useKeyboardShortcuts(
  handlers: ShortcutHandlers,
  enabled = true,
) {
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })

  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      // Prevent browser address-bar focus even when a modal suppresses opening.
      if (isSearchCombo(event)) event.preventDefault()
      const action = resolveShortcut(event)
      if (!action) return
      event.preventDefault()
      latest.current[action]()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [enabled])
}
