import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor } from "storybook/test"
import { toast } from "sonner"
import {
  IDENTITIES,
  NOT_IN_ACCOUNT,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import {
  AccountStory,
  checkLayout,
  inEnglishDark,
  onPhone,
  playPath,
  press,
  shownAccount,
  storyDefaults,
} from "../testing/accountStories"
import { openUnsentItems } from "../testing/unsentItems"

const SIGN_OUT = ["title", "signOut.open"]
const DELETE = ["title", "delete.open"]
const DELETE_NOW = [...DELETE, "delete.open"]
const apple = { identity: IDENTITIES.apple }
/** An edit made in another tab, once the question is on screen. */
const oneMore = {
  waiting: [...NOT_IN_ACCOUNT.waiting, { kind: "subject", record: "maths" }],
  refused: NOT_IN_ACCOUNT.refused,
  count: 4,
} as const

const meta = {
  ...storyDefaults,
  title: "Account/Leaving",
} satisfies Meta<typeof AccountStory>

export default meta
type Story = StoryObj<typeof meta>

export const SignOut: Story = {
  args: { scene: { state: STATES.upToDate }, path: SIGN_OUT },
}
export const SignOutEnglishDark = inEnglishDark(SignOut)
export const SignOutPhone = onPhone(SignOut)

/** Two items wait, and the account refused a third one. Their texts can be copied. */
export const SignOutLosesEdits: Story = {
  beforeEach: openUnsentItems,
  args: {
    scene: { state: STATES.waiting, notInAccount: NOT_IN_ACCOUNT },
    path: SIGN_OUT,
  },
}
export const SignOutLosesEditsEnglishDark = inEnglishDark(SignOutLosesEdits)
export const SignOutLosesEditsPhone = onPhone(SignOutLosesEdits)

/** Trying again would not help: the items are shown instead. */
export const SignOutLosesRefused: Story = {
  args: {
    scene: {
      state: STATES.itemsRefused,
      refused: REFUSED,
      notInAccount: { ...NOT_IN_ACCOUNT, waiting: [], count: 1 },
    },
    path: SIGN_OUT,
  },
}
export const SignOutLosesRefusedEnglishDark = inEnglishDark(SignOutLosesRefused)

/** The number changed after [Remove anyway]: nothing was erased. */
export const SignOutAsksAgain: Story = {
  ...SignOutLosesEdits,
  play: async (context) => {
    await playPath(context)
    shownAccount().client.show({ notInAccount: oneMore })
    await press(context.globals, "signOut.anyway")
    const alert = await screen.findByText(/^4 /)
    await waitFor(() => expect(alert.closest('[role="alert"]')).toHaveFocus())
    await checkLayout()
  },
}
export const SignOutAsksAgainEnglishDark = inEnglishDark(SignOutAsksAgain)

const withTabs = { hasOtherTabs: () => Promise.resolve(true) }

export const SignOutWithOtherTabs: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: withTabs,
    path: SIGN_OUT,
  },
  play: async (context) => {
    await playPath(context)
    await screen.findByRole("alert")
    await checkLayout()
  },
}
export const SignOutWithOtherTabsEnglishDark =
  inEnglishDark(SignOutWithOtherTabs)
export const SignOutWithOtherTabsPhone = onPhone(SignOutWithOtherTabs)

/** Both warnings: the edits of this browser, and those of the other tabs. */
export const SignOutLosesEverywhere: Story = {
  ...SignOutLosesEdits,
  args: { ...SignOutLosesEdits.args, session: withTabs },
}
export const SignOutLosesEverywhereEnglishDark = inEnglishDark(
  SignOutLosesEverywhere,
)
export const SignOutLosesEverywherePhone = onPhone(SignOutLosesEverywhere)

export const SignOutWithDataSetAside: Story = {
  args: {
    scene: {
      state: {
        ...STATES.upToDate,
        setAside: {
          savedAt: "2026-03-12T07:30:00Z",
        },
      },
    },
    path: SIGN_OUT,
  },
}
export const SignOutWithDataSetAsideEnglishDark = inEnglishDark(
  SignOutWithDataSetAside,
)

export const SignedOutOfGoogle: Story = {
  args: {
    scene: { state: STATES.upToDate },
    path: [...SIGN_OUT, "signOut.open"],
  },
}
export const SignedOutOfGoogleEnglishDark = inEnglishDark(SignedOutOfGoogle)

export const SignedOutOfEmail: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: { identity: IDENTITIES.email },
    path: [...SIGN_OUT, "signOut.open"],
  },
}
export const SignedOutOfEmailEnglishDark = inEnglishDark(SignedOutOfEmail)

export const SignedOutPhone = onPhone(SignedOutOfGoogle)

/** Another tab signed out: what only this one had is gone. */
export const SignedOutLosesHere: Story = {
  args: { ...SignedOutOfGoogle.args, page: { lost: 2 } },
}
export const SignedOutLosesHereEnglishDark = inEnglishDark(SignedOutLosesHere)
export const SignedOutLosesHerePhone = onPhone(SignedOutLosesHere)

export const SignOutUnfinished: Story = {
  args: { ...SignedOutOfGoogle.args, page: { isCleaned: false } },
}
export const SignOutUnfinishedEnglishDark = inEnglishDark(SignOutUnfinished)
export const SignOutUnfinishedPhone = onPhone(SignOutUnfinished)

/** The page cannot show the calendar yet: it says so, and the button tries again. */
export const SignedOutStays: Story = {
  args: {
    ...SignedOutOfGoogle.args,
    path: [...SIGN_OUT, "signOut.open", "joining.finish"],
    page: { canClose: false },
  },
}
export const SignedOutStaysEnglishDark = inEnglishDark(SignedOutStays)

/** Somebody else signed in from another tab: this one shows nothing more. */
export const OtherAccount: Story = {
  args: { scene: { state: { status: "otherAccount" } }, path: [] },
}
export const OtherAccountEnglishDark = inEnglishDark(OtherAccount)
export const OtherAccountPhone = onPhone(OtherAccount)

export const OtherAccountLosesHere: Story = {
  args: { ...OtherAccount.args, page: { lost: 1 } },
}
export const OtherAccountLosesHereEnglishDark = inEnglishDark(
  OtherAccountLosesHere,
)

/** Our server does not say who is signed in: there is nothing to show yet. */
export const OtherAccountStays: Story = {
  args: {
    ...OtherAccount.args,
    path: ["common:navigation.openCalendar"],
    page: { canClose: false },
  },
}
export const OtherAccountStaysEnglishDark = inEnglishDark(OtherAccountStays)
export const OtherAccountStaysPhone = onPhone(OtherAccountStays)

export const OtherDevices: Story = {
  args: {
    scene: { state: STATES.upToDate },
    path: ["title", "otherDevices.open"],
  },
}
export const OtherDevicesEnglishDark = inEnglishDark(OtherDevices)
export const OtherDevicesPhone = onPhone(OtherDevices)

const OTHER_DEVICES_NOW = ["title", "otherDevices.open", "otherDevices.open"]

export const OtherDevicesDone: Story = {
  // A message lives outside the page: the next story would still show it.
  beforeEach: () => () => {
    toast.dismiss()
  },
  args: { scene: { state: STATES.upToDate }, path: OTHER_DEVICES_NOW },
  play: async (context) => {
    await playPath(context)
    await screen.findByText(/5 minutes/)
    await checkLayout()
  },
}
export const OtherDevicesDoneEnglishDark = inEnglishDark(OtherDevicesDone)
export const OtherDevicesDonePhone = onPhone(OtherDevicesDone)

/** Our server did not answer: the dialog stays open. */
export const OtherDevicesFailed: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: { signOutOthers: () => Promise.reject(new Error("offline")) },
    path: OTHER_DEVICES_NOW,
  },
  play: async (context) => {
    await playPath(context)
    await screen.findByRole("alert")
    await checkLayout()
  },
}
export const OtherDevicesFailedEnglishDark = inEnglishDark(OtherDevicesFailed)
export const OtherDevicesFailedPhone = onPhone(OtherDevicesFailed)

export const DeleteAccount: Story = {
  args: { scene: { state: STATES.upToDate }, path: DELETE },
}
export const DeleteAccountEnglishDark = inEnglishDark(DeleteAccount)
export const DeleteAccountPhone = onPhone(DeleteAccount)

/** Who used Apple confirms there, or skips the step. */
export const DeleteWithApple: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: apple,
    path: DELETE_NOW,
  },
}
export const DeleteWithAppleEnglishDark = inEnglishDark(DeleteWithApple)
export const DeleteWithApplePhone = onPhone(DeleteWithApple)

/** Back from Apple: the deletion is confirmed once more. */
export const DeleteAfterApple: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: { ...apple, arrival: "appleConfirmed" },
    path: [],
  },
}
export const DeleteAfterAppleEnglishDark = inEnglishDark(DeleteAfterApple)

export const DeleteFailed: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: { deleteAccount: () => Promise.reject(new Error("offline")) },
    path: DELETE_NOW,
  },
}
export const DeleteFailedEnglishDark = inEnglishDark(DeleteFailed)

/** The answer was lost, and the server cannot be asked again. */
export const DeleteUnknown: Story = {
  args: { ...DeleteFailed.args, scene: { state: STATES.offline } },
}
export const DeleteUnknownEnglishDark = inEnglishDark(DeleteUnknown)
export const DeleteUnknownPhone = onPhone(DeleteUnknown)

const never = () => new Promise<never>(() => undefined)

/** It cannot be dismissed any more. */
export const DeleteRunning: Story = {
  args: { ...DeleteFailed.args, session: { deleteAccount: never } },
  play: async (context) => {
    await playPath(context)
    await userEvent.keyboard("{Escape}")
    await expect(screen.getAllByRole("dialog")).toHaveLength(1)
    await checkLayout()
  },
}
export const DeleteRunningEnglishDark = inEnglishDark(DeleteRunning)
export const DeleteRunningPhone = onPhone(DeleteRunning)

/** Deleted on the server. The data of this browser goes next. */
export const DeletedRemoving: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: { end: never },
    path: DELETE_NOW,
  },
}
export const DeletedRemovingEnglishDark = inEnglishDark(DeletedRemoving)

/** The browser refused: the data is still here. */
export const DeletedRemovalFailed: Story = {
  args: { scene: { state: STATES.upToDate }, path: DELETE_NOW },
  play: async (context) => {
    const { client } = shownAccount()
    client.accountDeleted = () => Promise.reject(new Error("blocked"))
    await playPath(context)
    await screen.findByRole("button", { name: /^(Réessayer|Try again)$/ })
  },
}
export const DeletedRemovalFailedEnglishDark =
  inEnglishDark(DeletedRemovalFailed)
export const DeletedRemovalFailedPhone = onPhone(DeletedRemovalFailed)

export const Deleted: Story = {
  args: { scene: { state: STATES.upToDate }, path: DELETE_NOW },
}
export const DeletedEnglishDark = inEnglishDark(Deleted)
export const DeletedPhone = onPhone(Deleted)

export const DeletedWithoutApple: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: apple,
    path: [...DELETE, "delete.open", "delete.withoutApple"],
  },
}
export const DeletedWithoutAppleEnglishDark = inEnglishDark(DeletedWithoutApple)
