import DarkModeRounded from "@mui/icons-material/DarkModeRounded"
import LightModeRounded from "@mui/icons-material/LightModeRounded"
import SettingsBrightnessRounded from "@mui/icons-material/SettingsBrightnessRounded"
import IconButton from "@mui/material/IconButton"
import { useColorScheme } from "@mui/material/styles"
import Tooltip from "@mui/material/Tooltip"

type Mode = "light" | "dark" | "system"

export type ThemeModeToggleLabels = Record<Mode, string>

const defaultLabels: ThemeModeToggleLabels = {
  light: "Thème clair",
  dark: "Thème sombre",
  system: "Thème du système",
}

const ICONS = {
  light: <LightModeRounded fontSize="small" />,
  dark: <DarkModeRounded fontSize="small" />,
  system: <SettingsBrightnessRounded fontSize="small" />,
} as const

/**
 * Toggles directly between light and dark with MUI's `useColorScheme` so every
 * click immediately changes the visible theme (even when starting in `system`
 * mode). The colours themselves come from CSS variables and never flash.
 */
export const ThemeModeToggle = ({
  labels = defaultLabels,
}: {
  labels?: ThemeModeToggleLabels
}) => {
  const { mode, systemMode, setMode } = useColorScheme()
  const resolved: "light" | "dark" =
    mode === "dark" || (mode === "system" && systemMode === "dark")
      ? "dark"
      : "light"
  const next: "light" | "dark" = resolved === "dark" ? "light" : "dark"
  const current: Mode = mode ?? "system"
  const label = !mode
    ? labels.system
    : `${labels[resolved]} (changer pour : ${labels[next].toLowerCase()})`
  return (
    <Tooltip title={!mode ? labels.system : labels[next]}>
      <IconButton
        aria-label={label}
        onClick={() => setMode(next)}
        disabled={!mode}
      >
        {!mode
          ? ICONS.system
          : ICONS[current === "system" ? resolved : current]}
      </IconButton>
    </Tooltip>
  )
}
