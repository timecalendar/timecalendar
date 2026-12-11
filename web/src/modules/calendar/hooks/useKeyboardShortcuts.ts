import { useEffect, useRef } from "react"

export type ShortcutHandlers = {
  previous: () => void
  next: () => void
  today: () => void
  workWeek: () => void
  week: () => void
  day: () => void
  agenda: () => void
  help: () => void
}

/** The workspace shortcuts, for the reference dialog. */
export const SHORTCUTS: readonly { keys: string[]; label: string }[] = [
  { keys: ["←"], label: "Période précédente" },
  { keys: ["→"], label: "Période suivante" },
  { keys: ["T"], label: "Aujourd'hui" },
  { keys: ["5"], label: "Vue 5 jours" },
  { keys: ["W"], label: "Vue semaine" },
  { keys: ["D"], label: "Vue jour" },
  { keys: ["A"], label: "Vue agenda" },
  { keys: ["?"], label: "Afficher les raccourcis" },
]

const KEY_MAP: Record<string, keyof ShortcutHandlers> = {
  ArrowLeft: "previous",
  ArrowRight: "next",
  t: "today",
  "5": "workWeek",
  w: "week",
  d: "day",
  a: "agenda",
  "?": "help",
}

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
  // Open MUI dialogs, drawers and menus (they unmount when closed).
  return document.querySelector(".MuiModal-root:not(.MuiModal-hidden)") !== null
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
      if (
        event.repeat &&
        event.key !== "ArrowLeft" &&
        event.key !== "ArrowRight"
      )
        return
      const action =
        KEY_MAP[event.key] ??
        KEY_MAP[event.key.toLowerCase()] ??
        (event.code === "Digit5" ? "workWeek" : undefined)
      if (!action || isShortcutBlocked(event)) return
      event.preventDefault()
      latest.current[action]()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [enabled])
}
