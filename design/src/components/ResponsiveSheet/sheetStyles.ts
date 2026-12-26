import type { Theme } from "@mui/material/styles"
import { overlaySurface } from "../../theme/foundations"

const PAGE_AROUND_DIALOG = 32
/** A message never leaves a sheet less than that, in rem. */
const SMALLEST_SHEET = 12

/** What the sheet can take of the page, which still shows behind it. */
export const sheetMaxHeight = ({
  phone,
  messageHeight,
}: {
  phone: boolean
  messageHeight: number
}) => {
  if (!phone) return `calc(100dvh - ${2 * PAGE_AROUND_DIALOG}px)`
  // A message ends over the handle of the sheet, and leaves its close button.
  const underMessage = `100dvh - ${messageHeight + 8}px`
  return `min(90dvh, max(${underMessage}, ${SMALLEST_SHEET}rem))`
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

const line = (theme: Theme) => (theme.vars ?? theme).palette.border.default

/** More of the body is over or under. A shadow takes no room in the sheet. */
export const lineBelow = (theme: Theme) => ({
  boxShadow: `inset 0 -1px ${line(theme)}`,
})
export const lineAbove = (theme: Theme) => ({
  boxShadow: `inset 0 1px ${line(theme)}`,
})

export const phoneSheet = {
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
}

export const wideSheet = (width: number) => (theme: Theme) => ({
  ...overlaySurface(theme, { level: "overlay" }),
  borderRadius: `${theme.design.radius.xl}px`,
  top: 0,
  margin: "auto",
  height: "fit-content",
  width: `calc(100% - ${2 * PAGE_AROUND_DIALOG}px)`,
  maxWidth: width,
})
