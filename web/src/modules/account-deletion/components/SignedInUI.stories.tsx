import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { SignedInUI } from "./SignedInUI"

const meta = {
  title: "Account deletion/SignedIn",
  component: SignedInUI,
  args: {
    lang: "fr",
    address: "lea.martin@example.test",
    account: "open",
    isReady: true,
    isSigningOut: false,
    onDelete: fn(),
    onSignOut: fn(),
  },
} satisfies Meta<typeof SignedInUI>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}
export const HiddenAddress: Story = {
  args: { address: "noreply@privaterelay.appleid.com" },
}
export const NoAddress: Story = { args: { address: null } }
export const LongAddress: Story = {
  args: { address: `${"lea-martin-".repeat(8)}@example.test` },
  globals: { viewport: { value: "phone" } },
}
export const NoAccount: Story = { args: { account: "none" } }
export const Closed: Story = { args: { account: "closed" } }
export const NotOffered: Story = { args: { account: "notOffered" } }
export const Unreadable: Story = { args: { account: "unreadable" } }
export const NotReady: Story = { args: { isReady: false } }
export const SigningOut: Story = { args: { isSigningOut: true } }
