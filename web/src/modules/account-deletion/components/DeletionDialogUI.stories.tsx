import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { DeletionDialogUI } from "./DeletionDialogUI"

const meta = {
  title: "Account deletion/Dialog",
  component: DeletionDialogUI,
  args: {
    lang: "fr",
    session: "the-session",
    isOpen: true,
    step: "confirm",
    isAppleConfirmed: false,
    isDeleting: false,
    problem: null,
    onCancel: fn(),
    onConfirm: fn(),
    onSkipApple: fn(),
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 480 } },
  },
} satisfies Meta<typeof DeletionDialogUI>

export default meta
type Story = StoryObj<typeof meta>

export const Confirm: Story = {}
export const AppleStep: Story = { args: { step: "apple" } }
export const AppleConfirmed: Story = { args: { isAppleConfirmed: true } }
export const AppleOtherPerson: Story = {
  args: { step: "apple", problem: "otherPerson" },
}
export const Deleting: Story = { args: { isDeleting: true } }
export const Failed: Story = { args: { problem: "failed" } }
export const Phone: Story = {
  args: { step: "apple" },
  globals: { viewport: { value: "phone" } },
}
