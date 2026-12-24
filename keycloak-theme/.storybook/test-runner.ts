import type { TestRunnerConfig } from "@storybook/test-runner"

// scripts/test-storybook.mjs runs all the stories once for each of these.
const viewport =
  process.env.STORYBOOK_VIEWPORT === "desktop"
    ? { width: 1280, height: 800 }
    : { width: 360, height: 640 }
const colorScheme =
  process.env.STORYBOOK_COLOR_SCHEME === "dark" ? "dark" : "light"

const config: TestRunnerConfig = {
  async preVisit(page) {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" })
  },
  async postVisit(page) {
    const { background, width } = await page.evaluate(() => ({
      background: getComputedStyle(document.body).backgroundColor,
      width: document.documentElement.scrollWidth,
    }))
    if (width > viewport.width)
      throw new Error(`The page is ${width} px wide in ${viewport.width} px`)
    const dark = background === "rgb(17, 17, 19)"
    if (dark !== (colorScheme === "dark"))
      throw new Error(`Expected the ${colorScheme} colours, got ${background}`)
  },
}

export default config
