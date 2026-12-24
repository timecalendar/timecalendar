import { getStoryContext, type TestRunnerConfig } from "@storybook/test-runner"

const DESKTOP = { width: 1280, height: 720 }
/** The `phone` viewport of preview.tsx. */
const PHONE = { width: 390, height: 844 }

/** Opens a story at the size of its viewport, as Storybook itself shows it. */
const config: TestRunnerConfig = {
  async preVisit(page, story) {
    const context: { storyGlobals?: { viewport?: { value?: string } } } =
      await getStoryContext(page, story)
    const isPhone = context.storyGlobals?.viewport?.value === "phone"
    await page.setViewportSize(isPhone ? PHONE : DESKTOP)
  },
}

export default config
