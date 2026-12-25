import type { Theme } from "@mui/material/styles"
import { overlaySurface } from "../../theme/foundations"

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
  keyboardInset,
  messageHeight,
}: {
  phone: boolean
  keyboardInset: number
  messageHeight: number
}) => {
  const without = (page: number) => `100dvh - ${page + keyboardInset}px`
  if (!phone)
    return `calc(${without(2 * (keyboardInset ? PAGE_BESIDE_KEYBOARD : PAGE_AROUND_DIALOG))})`
  const all = without(PAGE_OVER_SHEET)
  // A message ends over the handle of the sheet, and leaves its close button.
  const underMessage = without(Math.max(PAGE_OVER_SHEET, messageHeight + 8))
  return `max(${underMessage}, min(${all}, ${SMALLEST_SHEET}rem))`
}

/** Over the body, in the color of the sheet. */
export const keptInView = (edge: "top" | "bottom", isKept: boolean) =>
  ({
    flexShrink: 0,
    bgcolor: "inherit",
    position: isKept ? "sticky" : undefined,
    top: edge === "top" ? 0 : undefined,
    bottom: edge === "bottom" ? 0 : undefined,
    zIndex: isKept ? 1 : undefined,
  }) as const

export const phoneSheet = (keyboardInset: number) => ({
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  // Over the keyboard, with its answers in view.
  bottom: keyboardInset,
})

export const wideSheet =
  ({ width, keyboardInset }: { width: number; keyboardInset: number }) =>
  (theme: Theme) => ({
    ...overlaySurface(theme, { level: "overlay" }),
    borderRadius: `${theme.design.radius.xl}px`,
    // In the middle of what the keyboard leaves.
    top: 0,
    bottom: keyboardInset,
    margin: "auto",
    height: "fit-content",
    width: `calc(100% - ${2 * PAGE_AROUND_DIALOG}px)`,
    maxWidth: width,
  })
