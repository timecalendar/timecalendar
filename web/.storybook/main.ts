import type { StorybookConfig } from "@storybook/react-vite"

const config: StorybookConfig = {
  // The app's stories and the design system's (@timecalendar/design) in one
  // Storybook, so test-storybook covers both.
  stories: [
    "../src/**/*.mdx",
    "../src/**/*.stories.@(ts|tsx)",
    "../../design/src/**/*.stories.@(ts|tsx)",
  ],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y"],
  framework: "@storybook/react-vite",
  core: {
    disableTelemetry: true,
    builder: {
      name: "@storybook/builder-vite",
      options: { viteConfigPath: ".storybook/vite.config.ts" },
    },
  },
}

export default config
