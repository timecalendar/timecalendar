import type { TestRunnerConfig } from "@storybook/test-runner"
import type { Page } from "playwright"

// scripts/test-storybook.mjs runs all the stories once for each of these.
const viewport =
  process.env.STORYBOOK_VIEWPORT === "desktop"
    ? { width: 1280, height: 800 }
    : { width: 360, height: 640 }
const colorScheme =
  process.env.STORYBOOK_COLOR_SCHEME === "dark" ? "dark" : "light"

/** The colours that Google and Apple ask for do not change under the pointer. */
const checkProviders = async (page: Page) => {
  for (const button of await page.locator("[id^='social-']").all()) {
    const colours = () =>
      button.evaluate(async (element) => {
        await Promise.all(
          element.getAnimations().map(({ finished }) => finished),
        )
        const { color, backgroundColor } = getComputedStyle(element)
        return `${color} on ${backgroundColor}`
      })
    const atRest = await colours()
    await button.hover()
    const hovered = await colours()
    if (hovered !== atRest)
      throw new Error(
        `${await button.innerText()}: ${atRest}, but ${hovered} under the pointer`,
      )
  }
}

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
    await checkProviders(page)
  },
}

export default config
