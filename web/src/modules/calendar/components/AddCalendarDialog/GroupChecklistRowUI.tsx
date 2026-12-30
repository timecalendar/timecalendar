import Checkbox from "@mui/material/Checkbox"
import ListItemButton from "@mui/material/ListItemButton"
import ListItemText from "@mui/material/ListItemText"
import { memo, useCallback } from "react"

export type GroupChecklistRowUIProps = {
  value: string
  text: string
  secondary: string | undefined
  checked: boolean
  top: number
  height: number
  onToggle: (value: string) => void
}

const rowSx = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  borderRadius: "8px",
  py: 0,
} as const

const textSlotProps = {
  primary: {
    sx: {
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
  },
  secondary: {
    sx: {
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
  },
} as const

const checkboxSlotProps = {
  input: { "aria-hidden": true },
} as const

/** One memoised row of the virtualised school group checklist. */
export const GroupChecklistRowUI = memo(function GroupChecklistRowUI({
  value,
  text,
  secondary,
  checked,
  top,
  height,
  onToggle,
}: GroupChecklistRowUIProps) {
  const handleClick = useCallback(() => onToggle(value), [onToggle, value])

  return (
    <ListItemButton
      onClick={handleClick}
      role="checkbox"
      aria-checked={checked}
      sx={rowSx}
      style={{ height, transform: `translateY(${top}px)` }}
    >
      <Checkbox
        edge="start"
        size="small"
        checked={checked}
        tabIndex={-1}
        disableRipple
        slotProps={checkboxSlotProps}
      />
      <ListItemText
        primary={text}
        secondary={secondary}
        slotProps={textSlotProps}
      />
    </ListItemButton>
  )
})
