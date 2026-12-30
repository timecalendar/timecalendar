import IconButton from "@mui/material/IconButton"
import { useColorScheme } from "@mui/material/styles"
import { lazy, Suspense, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  THEME_MODE_ICONS,
  useModeLabels,
  type ThemeMode,
  type ThemeModeToggleLabels,
} from "./themeMode"

export type { ThemeMode, ThemeModeToggleLabels } from "./themeMode"
export { useThemeModeMenuItems } from "./useThemeModeMenuItems"

const loadThemeModeMenu = () => import("./ThemeModeMenu")
const ThemeModeMenu = lazy(loadThemeModeMenu)

/**
 * Opens a menu to choose between Light, Dark, and System theme modes using
 * MUI's `useColorScheme` (CSS variables, no flash).
 *
 * The MUI Menu popover is lazy-loaded on interaction so the root entry bundle
 * does not ship `@popperjs/core` and Menu/Popover machinery on initial load.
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
  const preloadMenu = () => {
    void loadThemeModeMenu()
  }

  return (
    <>
      <IconButton
        title={t("theme.heading")}
        aria-label={t("theme.current", { mode: labels[current] })}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onPointerEnter={preloadMenu}
        onFocus={preloadMenu}
        onClick={(event) => setAnchor(event.currentTarget)}
        disabled={!mode}
      >
        {!mode
          ? THEME_MODE_ICONS.system
          : THEME_MODE_ICONS[current === "system" ? resolved : current]}
      </IconButton>
      {anchor !== null && (
        <Suspense fallback={null}>
          <ThemeModeMenu
            anchor={anchor}
            labels={labels}
            onClose={() => setAnchor(null)}
          />
        </Suspense>
      )}
    </>
  )
}
