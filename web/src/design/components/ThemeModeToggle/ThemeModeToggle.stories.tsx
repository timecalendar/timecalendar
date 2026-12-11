import type { Meta, StoryObj } from "@storybook/react-vite"
import { ThemeModeToggle } from "./ThemeModeToggle"

const meta = {
  title: "Components/ThemeModeToggle",
  component: ThemeModeToggle,
} satisfies Meta<typeof ThemeModeToggle>

export default meta
type Story = StoryObj<typeof meta>

/** Click to pick between Light, Dark, and System theme modes. */
export const Default: Story = {}

export const EnglishLabels: Story = {
  args: {
    labels: {
      light: "Light",
      dark: "Dark",
      system: "System",
    },
  },
}
