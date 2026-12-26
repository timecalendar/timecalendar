import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { NotRemovedUI } from "./NotRemovedUI"

const meta = {
  title: "Account deletion/Not removed",
  component: NotRemovedUI,
  args: { lang: "fr", isRunning: false, onRetry: fn() },
} satisfies Meta<typeof NotRemovedUI>

export default meta
type Story = StoryObj<typeof meta>

export const French: Story = {}
export const English: Story = { args: { lang: "en" } }
export const Running: Story = { args: { isRunning: true } }
