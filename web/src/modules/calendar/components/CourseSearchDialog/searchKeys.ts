import type { KeyboardEvent } from "react"

export type SearchKeyAction =
  | { type: "move"; index: number }
  | { type: "pick" }
  | { type: "close" }
  | null

const isToggleShortcut = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  !event.altKey &&
  !event.shiftKey &&
  event.key?.toLowerCase() === "k"

/** What a key does in the search field, given `count` results. */
export function searchKeyAction(
  event: KeyboardEvent,
  count: number,
  activeIndex: number,
): SearchKeyAction {
  if (event.nativeEvent.isComposing) return null
  if (count > 0) {
    if (event.key === "ArrowDown")
      return { type: "move", index: (activeIndex + 1) % count }
    if (event.key === "ArrowUp")
      return { type: "move", index: (activeIndex - 1 + count) % count }
    if (event.key === "Home" && event.ctrlKey) return { type: "move", index: 0 }
    if (event.key === "End" && event.ctrlKey)
      return { type: "move", index: count - 1 }
  }
  if (event.key === "Enter") return { type: "pick" }
  if (isToggleShortcut(event)) return { type: "close" }
  return null
}

/** The live status line: how many results or upcoming courses. */
export function searchStatus(count: number, hasQuery: boolean): string {
  const plural = count > 1 ? "s" : ""
  if (count === 0)
    return hasQuery ? "Aucun cours trouvé" : "Aucun cours à venir"
  return hasQuery
    ? `${count} résultat${plural}`
    : `${count} prochain${plural} cours`
}
