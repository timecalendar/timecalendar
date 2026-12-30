import CheckRounded from "@mui/icons-material/CheckRounded"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import ListSubheader from "@mui/material/ListSubheader"
import MenuItem from "@mui/material/MenuItem"
import { useColorScheme } from "@mui/material/styles"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import {
  THEME_MODES,
  THEME_MODE_ICONS,
  useModeLabels,
  type ThemeMode,
  type ThemeModeToggleLabels,
} from "./themeMode"

/**
 * Renders the Light / Dark / System theme choices inside an existing MUI Menu.
 * Returns an array of Menu elements so MUI MenuList keyboard navigation works
 * natively without an intermediate wrapper.
 */
export function useThemeModeMenuItems({
  labels: customLabels,
  heading: customHeading,
  onSelect,
}: {
  labels?: ThemeModeToggleLabels
  /** The list's subheader; `null` hides it. Defaults to the catalog's "Thème". */
  heading?: string | null
  onSelect?: () => void
} = {}): ReactNode[] {
  const { t } = useTranslation("design")
  const labels = useModeLabels(customLabels)
  const heading =
    customHeading === undefined ? t("theme.heading") : customHeading
  const { mode, setMode } = useColorScheme()
  const active: ThemeMode = mode ?? "system"

  const items: ReactNode[] = []
  if (heading) {
    items.push(
      <ListSubheader
        key="theme-heading"
        component="li"
        // Its words name the choices under it, which are the only items.
        role="presentation"
        disableSticky
        sx={{
          px: 3.5,
          bgcolor: "transparent",
          lineHeight: "28px",
          fontSize: "0.75rem",
          fontWeight: 700,
          color: "text.secondary",
        }}
      >
        {heading}
      </ListSubheader>,
    )
  }

  for (const option of THEME_MODES) {
    const selected = active === option
    items.push(
      <MenuItem
        key={`theme-${option}`}
        role="menuitemradio"
        aria-checked={selected}
        selected={selected}
        disabled={!mode}
        onClick={() => {
          setMode(option)
          onSelect?.()
        }}
      >
        <ListItemIcon>{THEME_MODE_ICONS[option]}</ListItemIcon>
        <ListItemText>{labels[option]}</ListItemText>
        {selected && (
          <CheckRounded
            fontSize="small"
            aria-hidden
            sx={{ ml: 2, color: "accent.fg" }}
          />
        )}
      </MenuItem>,
    )
  }

  return items
}
