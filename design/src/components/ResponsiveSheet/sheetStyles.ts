import type { Theme } from "@mui/material/styles"
import { overlaySurface } from "../../theme/foundations"
import type { KeyboardRoom } from "./useKeyboardRoom"

/** The page behind still shows over a sheet, and around a dialog. */
const PAGE_OVER_SHEET = 48
const PAGE_AROUND_DIALOG = 32
/** A message never leaves a sheet less than that, in rem. */
const SMALLEST_SHEET = 12
/** Beside a keyboard there is no room to lose. */
const PAGE_BESIDE_KEYBOARD = 8

/** What the sheet can take of the page, over the keyboard. */
export const sheetMaxHeight = ({
  phone,
  room,
  messageHeight,
}: {
  phone: boolean
  room: KeyboardRoom | null
  messageHeight: number
}) => {
  const height = room ? `${room.height}px` : "100dvh"
  const without = (page: number) => `${height} - ${page}px`
  if (!phone)
    return `calc(${without(2 * (room ? PAGE_BESIDE_KEYBOARD : PAGE_AROUND_DIALOG))})`
  const all = without(PAGE_OVER_SHEET)
  // A message ends over the handle of the sheet, and leaves its close button.
  const underMessage = without(Math.max(PAGE_OVER_SHEET, messageHeight + 8))
  return `max(${underMessage}, min(${all}, ${SMALLEST_SHEET}rem))`
}

/** The title at the top and the answers at the bottom, over the body. */
export const keptInView = (isKept: boolean) =>
  ({
    position: isKept ? "sticky" : "static",
    insetBlock: 0,
    zIndex: 1,
    flexShrink: 0,
    bgcolor: "inherit",
  }) as const

export const phoneSheet = (room: KeyboardRoom | null) => ({
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  // Over the keyboard, with its answers in view.
  bottom: room?.bottom ?? 0,
})

export const wideSheet =
  ({ width, room }: { width: number; room: KeyboardRoom | null }) =>
  (theme: Theme) => ({
    ...overlaySurface(theme, { level: "overlay" }),
    borderRadius: `${theme.design.radius.xl}px`,
    // In the middle of what the keyboard leaves.
    top: room ? `calc(100% - ${room.bottom + room.height}px)` : 0,
    bottom: room?.bottom ?? 0,
    margin: "auto",
    height: "fit-content",
    width: `calc(100% - ${2 * PAGE_AROUND_DIALOG}px)`,
    maxWidth: width,
  })
