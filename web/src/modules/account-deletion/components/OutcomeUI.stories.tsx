import type { Meta, StoryObj } from "@storybook/react-vite"
import { OutcomeUI } from "./OutcomeUI"

const meta = {
  title: "Account deletion/Outcome",
  component: OutcomeUI,
  args: { lang: "fr", outcome: "deleted" },
} satisfies Meta<typeof OutcomeUI>

export default meta
type Story = StoryObj<typeof meta>

export const Deleted: Story = {}
export const DeletedRemoveAtApple: Story = { args: { outcome: "deletedApple" } }
export const Unknown: Story = { args: { outcome: "unknown" } }
export const NotOffered: Story = { args: { outcome: "notOffered" } }
export const Changed: Story = { args: { outcome: "changed" } }
export const SignedOut: Story = { args: { outcome: "signedOut" } }
export const SignOutUnavailable: Story = {
  args: { outcome: "signOutUnavailable" },
}
export const SignInFailed: Story = { args: { outcome: "signInFailed" } }
export const AppleOtherPerson: Story = {
  args: { outcome: "appleOtherPerson" },
}
export const English: Story = { args: { lang: "en", outcome: "deletedApple" } }
