const toKebabCase = (property: string) =>
  property.startsWith("--")
    ? property
    : property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

export type ThemeStyleDeclarationBlock = Record<
  string,
  string | number | undefined
>
export type ThemeStyleSheetEntry = Record<string, ThemeStyleDeclarationBlock>

const HEADER =
  "/* Generated from createTimeCalendarTheme().generateStyleSheets(). Verified by themeVarsCss.test.ts. */"

/**
 * Serializes `theme.generateStyleSheets()` into a static CSS stylesheet so the
 * app can load `:root` / `[data-light]` / `[data-dark]` variables from `<head>`
 * instead of injecting a 26 KB `<style>` block at the end of `<body>`.
 */
export const renderThemeVarsCss = (
  styleSheets: readonly ThemeStyleSheetEntry[],
): string => {
  const blocks: string[] = [HEADER]
  for (const sheet of styleSheets) {
    for (const [selector, declarations] of Object.entries(sheet)) {
      const lines = Object.entries(declarations)
        .filter(([, value]) => value !== undefined)
        .map(([prop, value]) => `  ${toKebabCase(prop)}: ${value};`)
      if (lines.length > 0) {
        blocks.push(`${selector} {\n${lines.join("\n")}\n}`)
      }
    }
  }
  return `${blocks.join("\n\n")}\n`
}
