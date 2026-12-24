import type { Meta, StoryObj } from "@storybook/react-vite"
import { STATES } from "@timecalendar/client-core/sync/testing"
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

/** The account was deleted from another device. */
export const DeletedElsewhere: Story = {
  args: {
    scene: {
      state: { status: "accountDeleted", isDataKept: false, setAside: null },
    },
  },
}
export const DeletedElsewhereEnglishDark = inEnglishDark(DeletedElsewhere)

export const DeletedElsewhereDataKept: Story = {
  args: { scene: { state: STATES.accountDeleted } },
}
export const DeletedElsewhereDataKeptEnglishDark = inEnglishDark(
  DeletedElsewhereDataKept,
)
