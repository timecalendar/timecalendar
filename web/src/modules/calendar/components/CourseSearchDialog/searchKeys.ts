import type { TFunction } from "i18next"
import type { KeyboardEvent } from "react"

export type SearchKeyAction =
  | { type: "move"; index: number }
  | { type: "more" }
  | { type: "pick" }
  | { type: "close" }
  | null

const isToggleShortcut = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  !event.altKey &&
  !event.shiftKey &&
  event.key?.toLowerCase() === "k"

/**
 * What a key does in the search field, given `count` results on screen. At the
 * last one, the arrow asks for more while there are some.
 */
export function searchKeyAction(
  event: KeyboardEvent,
  count: number,
  activeIndex: number,
  hasMore: boolean,
): SearchKeyAction {
  if (event.nativeEvent.isComposing) return null
  if (count > 0) {
    if (event.key === "ArrowDown" && hasMore && activeIndex === count - 1)
      return { type: "more" }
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
export function searchStatus(
  count: number,
  hasQuery: boolean,
  t: TFunction<"calendar">,
): string {
  return hasQuery
    ? t("search.statusResults", { count })
    : t("search.statusUpcoming", { count })
}
