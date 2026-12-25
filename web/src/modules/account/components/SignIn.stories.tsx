import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  AccountStory,
  inEnglishDark,
  onPhone,
  storyDefaults,
} from "../testing/accountStories"

const meta = {
  ...storyDefaults,
  title: "Account/Sign in",
} satisfies Meta<typeof AccountStory>

export default meta
type Story = StoryObj<typeof meta>

export const SignedOut: Story = {}
export const SignedOutEnglishDark = inEnglishDark(SignedOut)
export const SignedOutPhone = onPhone(SignedOut)

/** Back from the sign-in page, which could not finish. */
export const Failed: Story = {
  args: { session: { arrival: "signInFailed" }, path: [] },
}
export const FailedEnglishDark = inEnglishDark(Failed)

export const Unavailable: Story = {
  args: { session: { arrival: "signInUnavailable" }, path: [] },
}
export const UnavailableEnglishDark = inEnglishDark(Unavailable)
