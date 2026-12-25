import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  AccountStory,
  inEnglishDark,
  onPhone,
  storyDefaults,
} from "../testing/accountStories"
import { openUnsentItems } from "../testing/unsentItems"

const meta = {
  ...storyDefaults,
  title: "Account/Sign in",
} satisfies Meta<typeof AccountStory>

export default meta
type Story = StoryObj<typeof meta>

export const SignedOut: Story = {}
export const SignedOutEnglishDark = inEnglishDark(SignedOut)
export const SignedOutPhone = onPhone(SignedOut)

/** The calendar of this browser stays out of the account with the box unticked. */
export const WithCalendar: Story = { beforeEach: openUnsentItems }
export const WithCalendarEnglishDark = inEnglishDark(WithCalendar)
export const WithCalendarPhone = onPhone(WithCalendar)
export const WithCalendarEnglishPhone = onPhone(WithCalendarEnglishDark)

/** Back from the sign-in page, which could not finish. */
export const Failed: Story = {
  args: { session: { arrival: "signInFailed" }, path: [] },
}
export const FailedEnglishDark = inEnglishDark(Failed)

export const Unavailable: Story = {
  args: { session: { arrival: "signInUnavailable" }, path: [] },
}
export const UnavailableEnglishDark = inEnglishDark(Unavailable)
