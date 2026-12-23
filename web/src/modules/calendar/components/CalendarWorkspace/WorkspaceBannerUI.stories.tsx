import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn } from "storybook/test"
import { WorkspaceBannerUI } from "./WorkspaceBannerUI"

const meta = {
  component: WorkspaceBannerUI,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof WorkspaceBannerUI>

export default meta
type Story = StoryObj<typeof meta>

export const Blocked: Story = {
  args: { problem: "blocked", onDismiss: fn() },
}

export const Full: Story = {
  args: { problem: "full", onDismiss: fn() },
}

export const ImportFailed: Story = {
  args: { problem: "importFailed", onReload: fn() },
}

export const Outdated: Story = {
  args: { problem: "outdated", onReload: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"))
    await expect(
      args.problem === "outdated" && args.onReload,
    ).toHaveBeenCalledOnce()
  },
}
