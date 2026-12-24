import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn } from "storybook/test"
import { WorkspaceLoadingUI } from "./WorkspaceLoadingUI"

const meta = {
  component: WorkspaceLoadingUI,
  args: { slow: false, onReload: fn() },
} satisfies Meta<typeof WorkspaceLoadingUI>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("progressbar")).toHaveAccessibleName()
  },
}

export const Slow: Story = {
  args: { slow: true },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"))
    await expect(args.onReload).toHaveBeenCalledOnce()
  },
}
