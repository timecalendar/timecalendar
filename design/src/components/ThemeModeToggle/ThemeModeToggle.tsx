import CheckRounded from "@mui/icons-material/CheckRounded"
import DarkModeRounded from "@mui/icons-material/DarkModeRounded"
import LightModeRounded from "@mui/icons-material/LightModeRounded"
import SettingsBrightnessRounded from "@mui/icons-material/SettingsBrightnessRounded"
import IconButton from "@mui/material/IconButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import ListSubheader from "@mui/material/ListSubheader"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import { useColorScheme } from "@mui/material/styles"
import Tooltip from "@mui/material/Tooltip"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

export type ThemeMode = "light" | "dark" | "system"

export type ThemeModeToggleLabels = Record<ThemeMode, string>

/** The modes' labels from the `design` catalog, unless the caller passes its own. */
const useModeLabels = (labels?: ThemeModeToggleLabels) => {
  const { t } = useTranslation("design")
  return (
    labels ?? {
      light: t("theme.light"),
      dark: t("theme.dark"),
      system: t("theme.system"),
    }
  )
}

const ICONS: Record<ThemeMode, ReactNode> = {
  light: <LightModeRounded fontSize="small" />,
  dark: <DarkModeRounded fontSize="small" />,
  system: <SettingsBrightnessRounded fontSize="small" />,
}

const MODES: readonly ThemeMode[] = ["light", "dark", "system"]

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

  for (const option of MODES) {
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
        <ListItemIcon>{ICONS[option]}</ListItemIcon>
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

/**
 * Opens a menu to choose between Light, Dark, and System theme modes using
 * MUI's `useColorScheme` (CSS variables, no flash).
 */
export const ThemeModeToggle = ({
  labels: customLabels,
}: {
  labels?: ThemeModeToggleLabels
}) => {
  const { t } = useTranslation("design")
  const labels = useModeLabels(customLabels)
  const { mode, systemMode } = useColorScheme()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const resolved: "light" | "dark" =
    mode === "dark" || (mode === "system" && systemMode === "dark")
      ? "dark"
      : "light"
  const current: ThemeMode = mode ?? "system"
  const menuItems = useThemeModeMenuItems({
    labels,
    heading: null,
    onSelect: () => setAnchor(null),
  })

  return (
    <>
      <Tooltip title={t("theme.heading")}>
        <IconButton
          aria-label={t("theme.current", { mode: labels[current] })}
          aria-haspopup="menu"
          aria-expanded={anchor !== null}
          onClick={(event) => setAnchor(event.currentTarget)}
          disabled={!mode}
        >
          {!mode
            ? ICONS.system
            : ICONS[current === "system" ? resolved : current]}
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {menuItems}
      </Menu>
    </>
  )
}
