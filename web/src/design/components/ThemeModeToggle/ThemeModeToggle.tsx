import DarkModeRounded from "@mui/icons-material/DarkModeRounded"
import LightModeRounded from "@mui/icons-material/LightModeRounded"
import SettingsBrightnessRounded from "@mui/icons-material/SettingsBrightnessRounded"
import IconButton from "@mui/material/IconButton"
import { useColorScheme } from "@mui/material/styles"
import Tooltip from "@mui/material/Tooltip"

type Mode = "light" | "dark" | "system"

const NEXT: Record<Mode, Mode> = {
  system: "light",
  light: "dark",
  dark: "system",
}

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
 * Cycles system → light → dark with MUI's `useColorScheme`. The server does not
 * know the stored mode, so the button renders the system icon until the client
 * reads it; the colours themselves come from CSS variables and never flash.
 */
export const ThemeModeToggle = ({
  labels = defaultLabels,
}: {
  labels?: ThemeModeToggleLabels
}) => {
  const { mode, setMode } = useColorScheme()
  const current: Mode = mode ?? "system"
  const label = `${labels[current]} (changer pour : ${labels[NEXT[current]].toLowerCase()})`
  return (
    <Tooltip title={labels[current]}>
      <IconButton
        aria-label={label}
        onClick={() => setMode(NEXT[current])}
        disabled={!mode}
      >
        {ICONS[current]}
      </IconButton>
    </Tooltip>
  )
}
