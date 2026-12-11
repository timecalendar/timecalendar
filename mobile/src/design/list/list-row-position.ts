import { createContext } from "react"

export type ListRowPosition = "first" | "middle" | "last" | "single"

export const ListRowPositionContext = createContext<ListRowPosition | null>(
  null,
)

// Rows drawn straight on the page canvas instead of as one inset-grouped card:
// the same positions and inset dividers, with the canvas fill and no corners.
// A screen uses it for a secondary list that must not outweigh a primary card.
export const ListPlainContext = createContext(false)

export function listRowPosition(index: number, count: number): ListRowPosition {
  if (count === 1) return "single"
  if (index === 0) return "first"
  return index === count - 1 ? "last" : "middle"
}
