import IconButton from "@mui/material/IconButton"
import Tooltip from "@mui/material/Tooltip"
import type { ReactNode } from "react"

/** An icon button named (and tooltipped) by `label`. */
export function ActionIconUI({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} onClick={onClick}>
        {children}
      </IconButton>
    </Tooltip>
  )
}
