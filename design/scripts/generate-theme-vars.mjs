// Writes src/theme-vars.css from createTimeCalendarTheme().generateStyleSheets(),
// so the web app can load MUI's :root / [data-light] / [data-dark] CSS variables
// as a static <head> stylesheet instead of injecting 26 KB of inline <style> at
// the end of <body>.
import { writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { createServer } from "vite"

const root = resolve(import.meta.dirname, "..")
const outFile = resolve(root, "src/theme-vars.css")

const server = await createServer({
  root,
  logLevel: "error",
  server: { middlewareMode: true, ws: false },
  appType: "custom",
})

try {
  /** @type {{ renderThemeVarsCss: (sheets: readonly Record<string, Record<string, string | number | undefined>>[]) => string, theme: { generateStyleSheets: () => Record<string, Record<string, string | number | undefined>>[] } }} */
  const loaded = /** @type {never} */ (
    await server.ssrLoadModule("/src/theme/index.ts")
  )
  const css = loaded.renderThemeVarsCss(loaded.theme.generateStyleSheets())
  writeFileSync(outFile, css, "utf8")
} finally {
  await server.close()
}
