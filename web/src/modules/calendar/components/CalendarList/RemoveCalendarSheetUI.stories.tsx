import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { RemoveCalendarSheetUI } from "./RemoveCalendarSheetUI"

const meta = {
  title: "Calendar/RemoveCalendarSheet",
  component: RemoveCalendarSheetUI,
  args: {
    open: true,
    name: "L3 Informatique",
    onCancel: fn(),
    onConfirm: fn(),
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 420 } },
  },
} satisfies Meta<typeof RemoveCalendarSheetUI>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** Its classes have tasks, that stay without them. */
export const WithTasks: Story = { args: { taskCount: 3 } }

export const WithOneTaskEnglishDark: Story = {
  args: { taskCount: 1 },
  globals: { scheme: "dark", language: "en" },
}
