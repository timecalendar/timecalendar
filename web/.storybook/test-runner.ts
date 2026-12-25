import { getStoryContext, type TestRunnerConfig } from "@storybook/test-runner"

const DESKTOP = { width: 1280, height: 720 }
/** The viewports of preview.tsx. */
const PHONES: Partial<Record<string, typeof DESKTOP>> = {
  phone: { width: 390, height: 844 },
  smallPhone: { width: 320, height: 568 },
}

/** Opens a story at the size of its viewport, as Storybook itself shows it. */
const config: TestRunnerConfig = {
  async preVisit(page, story) {
    const context: {
      storyGlobals?: { viewport?: { value?: string; isRotated?: boolean } }
    } = await getStoryContext(page, story)
    const { value = "", isRotated } = context.storyGlobals?.viewport ?? {}
    const { width, height } = PHONES[value] ?? DESKTOP
    await page.setViewportSize(
      isRotated ? { width: height, height: width } : { width, height },
    )
  },
}

export default config
