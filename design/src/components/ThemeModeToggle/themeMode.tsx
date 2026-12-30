import DarkModeRounded from "@mui/icons-material/DarkModeRounded"
import LightModeRounded from "@mui/icons-material/LightModeRounded"
import SettingsBrightnessRounded from "@mui/icons-material/SettingsBrightnessRounded"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

export type ThemeMode = "light" | "dark" | "system"

export type ThemeModeToggleLabels = Record<ThemeMode, string>

/** The modes' labels from the `design` catalog, unless the caller passes its own. */
export const useModeLabels = (labels?: ThemeModeToggleLabels) => {
  const { t } = useTranslation("design")
  return (
    labels ?? {
      light: t("theme.light"),
      dark: t("theme.dark"),
      system: t("theme.system"),
    }
  )
}

export const THEME_MODE_ICONS: Record<ThemeMode, ReactNode> = {
  light: <LightModeRounded fontSize="small" />,
  dark: <DarkModeRounded fontSize="small" />,
  system: <SettingsBrightnessRounded fontSize="small" />,
}

export const THEME_MODES: readonly ThemeMode[] = ["light", "dark", "system"]
