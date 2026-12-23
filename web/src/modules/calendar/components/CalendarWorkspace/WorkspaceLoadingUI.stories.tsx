import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { WorkspaceLoadingUI } from "./WorkspaceLoadingUI"

const meta = {
  component: WorkspaceLoadingUI,
} satisfies Meta<typeof WorkspaceLoadingUI>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("progressbar")).toHaveAccessibleName()
  },
}
