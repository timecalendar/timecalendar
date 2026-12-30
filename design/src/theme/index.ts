// The MUI theme augmentation (palette roles, typography variants, button
// variants) is a declaration file: this import brings it into every program
// that imports the theme, the app's included.
import type {} from "./augmentation"

export { createTimeCalendarTheme, theme } from "./createTimeCalendarTheme"
export { CSS_VAR_PREFIX, focusRing, overlaySurface } from "./foundations"
export { renderThemeVarsCss } from "./themeVarsCss"
