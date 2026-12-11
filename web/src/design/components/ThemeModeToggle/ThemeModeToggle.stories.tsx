import type { Meta, StoryObj } from "@storybook/react-vite"
import { ThemeModeToggle } from "./ThemeModeToggle"

const meta = {
  title: "Components/ThemeModeToggle",
  component: ThemeModeToggle,
} satisfies Meta<typeof ThemeModeToggle>

export default meta
type Story = StoryObj<typeof meta>

/** Click to toggle directly between light and dark; the Storybook toolbar sets the starting scheme. */
export const Default: Story = {}

export const EnglishLabels: Story = {
  args: {
    labels: {
      light: "Light theme",
      dark: "Dark theme",
      system: "System theme",
    },
  },
}
