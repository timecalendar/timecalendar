import Menu from "@mui/material/Menu"
import type { ThemeModeToggleLabels } from "./themeMode"
import { useThemeModeMenuItems } from "./useThemeModeMenuItems"

export interface ThemeModeMenuProps {
  anchor: HTMLElement | null
  labels: ThemeModeToggleLabels
  onClose: () => void
}

export default function ThemeModeMenu({
  anchor,
  labels,
  onClose,
}: ThemeModeMenuProps) {
  const menuItems = useThemeModeMenuItems({
    labels,
    heading: null,
    onSelect: onClose,
  })

  return (
    <Menu
      anchorEl={anchor}
      open={anchor !== null}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "right" }}
    >
      {menuItems}
    </Menu>
  )
}
