import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { SignedInUI } from "./SignedInUI"

const meta = {
  title: "Account deletion/SignedIn",
  component: SignedInUI,
  args: {
    lang: "fr",
    account: "open",
    isSigningOut: false,
    onDelete: fn(),
    onSignOut: fn(),
  },
} satisfies Meta<typeof SignedInUI>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}
export const NoAccount: Story = { args: { account: "none" } }
export const Closed: Story = { args: { account: "closed" } }
export const NotOffered: Story = { args: { account: "notOffered" } }
export const Unreadable: Story = { args: { account: "unreadable" } }
export const SigningOut: Story = { args: { isSigningOut: true } }
