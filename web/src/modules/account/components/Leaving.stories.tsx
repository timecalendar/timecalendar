import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor } from "storybook/test"
import { toast } from "sonner"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import {
  IDENTITIES,
  NOT_IN_ACCOUNT,
  OFFERS,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import type { Left } from "@/modules/sync/session/accountSession"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
} from "@/modules/calendar/testing/weeklySeries"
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
import { NO_REST } from "../testing/fakeAccount"
import { openStoredSeries, openUnsentItems } from "../testing/unsentItems"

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

/** A date moved to Friday waits as two edits. Another date was removed. */
export const SignOutLosesDates: Story = {
  beforeEach: () =>
    openStoredSeries({
      rows: [BASKET, ON_FRIDAY],
      marks: [hideDate("2026-10-22"), hideDate("2026-11-05")],
    }),
  args: {
    scene: {
      state: STATES.waiting,
      notInAccount: {
        waiting: [
          { kind: "personalEvent", record: ON_FRIDAY.id },
          ...["2026-10-22", "2026-11-05"].map((day) => ({
            kind: "dateMark" as const,
            record: getDerivedId("dateMark", BASKET.id, day),
          })),
        ],
        refused: [],
        count: 3,
      },
    },
    path: SIGN_OUT,
  },
}
export const SignOutLosesDatesEnglishDark = inEnglishDark(SignOutLosesDates)
export const SignOutLosesDatesPhone = onPhone(SignOutLosesDates)

/** Only here can the student read and copy them: there is nothing to send. */
export const SignOutLosesOffers: Story = {
  args: { scene: { state: STATES.upToDate, offers: OFFERS }, path: SIGN_OUT },
}
export const SignOutLosesOffersEnglishDark = inEnglishDark(SignOutLosesOffers)

/** A long list scrolls on its own: the buttons stay on the screen. */
const SignOutLosesMany: Story = {
  ...SignOutLosesEdits,
  args: {
    ...SignOutLosesEdits.args,
    scene: {
      state: STATES.waiting,
      notInAccount: NOT_IN_ACCOUNT,
      offers: Array.from({ length: 12 }, (_, index) =>
        OFFERS.map((offer) => ({ ...offer, record: `${offer.kind} ${index}` })),
      ).flat(),
    },
  },
  play: async (context) => {
    await playPath(context)
    await screen.findByText(/^27 /)
    await checkLayout()
    const list = screen.getByRole("region", { name: /^27 / })
    await expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
    await expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(
      window.innerHeight,
    )
    const cancel = screen.getAllByRole("button", { name: "Annuler" }).at(-1)!
    for (let presses = 0; presses < 10; presses++) {
      if (document.activeElement === cancel) break
      await userEvent.tab()
    }
    await expect(cancel).toHaveFocus()
    const { top, bottom } = cancel.getBoundingClientRect()
    await expect(top).toBeGreaterThanOrEqual(0)
    await expect(bottom).toBeLessThanOrEqual(window.innerHeight)
  },
}
export const SignOutLosesManyPhone = onPhone(SignOutLosesMany)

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
    await waitFor(() => expect(document.activeElement).toContainElement(alert))
    await checkLayout()
  },
}
export const SignOutAsksAgainEnglishDark = inEnglishDark(SignOutAsksAgain)

const withTabs = {
  readRest: () => Promise.resolve({ ...NO_REST, hasOtherTabs: true }),
}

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
export const SignOutWithDataSetAsidePhone = onPhone(SignOutWithDataSetAside)
export const SignOutWithDataSetAsideEnglishPhone = onPhone(
  SignOutWithDataSetAsideEnglishDark,
)

/** It was not added to the account: no button is needed. */
export const SignOutBeforeReturns: Story = {
  args: {
    ...SignOutWithDataSetAside.args,
    session: {
      readRest: () => Promise.resolve({ ...NO_REST, comesBack: true }),
    },
  },
}
export const SignOutBeforeReturnsEnglishDark =
  inEnglishDark(SignOutBeforeReturns)
export const SignOutBeforeReturnsPhone = onPhone(SignOutBeforeReturns)
export const SignOutBeforeReturnsEnglishPhone = onPhone(
  SignOutBeforeReturnsEnglishDark,
)

/** The list, and how many edits of other tabs are not in it. */
export const SignOutLosesOthers: Story = {
  ...SignOutLosesEdits,
  args: {
    ...SignOutLosesEdits.args,
    session: { readRest: () => Promise.resolve({ ...NO_REST, unsent: 2 }) },
  },
  play: async (context) => {
    await playPath(context)
    await screen.findByText(/^(Et|And) 2/)
    await checkLayout()
  },
}
export const SignOutLosesOthersEnglishDark = inEnglishDark(SignOutLosesOthers)
export const SignOutLosesOthersPhone = onPhone(SignOutLosesOthers)
export const SignOutLosesOthersEnglishPhone = onPhone(
  SignOutLosesOthersEnglishDark,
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

const gone = (left: Partial<Left>): Story => ({
  args: { scene: { state: STATES.upToDate }, path: [], page: { left } },
})

/** Another tab signed out: what only this one had is gone. */
export const SignedOutLosesHere = gone({ lost: 2 })
export const SignedOutLosesHereEnglishDark = inEnglishDark(SignedOutLosesHere)
export const SignedOutLosesHerePhone = onPhone(SignedOutLosesHere)

/** The box was not ticked: 12 hours later, the page is empty. */
export const SessionOver = gone({ because: "sessionOver", lost: 1 })
export const SessionOverEnglishDark = inEnglishDark(SessionOver)
export const SessionOverPhone = onPhone(SessionOver)

export const SigningOut = gone({ isCleaned: null })
export const SigningOutEnglishDark = inEnglishDark(SigningOut)

export const SignOutUnfinished = gone({ isCleaned: false })
export const SignOutUnfinishedEnglishDark = inEnglishDark(SignOutUnfinished)
export const SignOutUnfinishedPhone = onPhone(SignOutUnfinished)

/** The copy set aside comes back once there is room. */
export const SignOutNoSpace = gone({ isCleaned: false, isFull: true })
export const SignOutNoSpaceEnglishDark = inEnglishDark(SignOutNoSpace)

/** The data is gone from the browser, but our server did not hear it. */
export const SignOutNotHeard = gone({ isCleaned: false, isRemovedHere: true })
export const SignOutNotHeardEnglishDark = inEnglishDark(SignOutNotHeard)

/** Somebody else signed in from another tab: this one shows nothing more. */
export const OtherAccount = gone({ because: "otherAccount" })
export const OtherAccountEnglishDark = inEnglishDark(OtherAccount)
export const OtherAccountPhone = onPhone(OtherAccount)

export const OtherAccountLosesHere = gone({ because: "otherAccount", lost: 1 })
export const OtherAccountLosesHereEnglishDark = inEnglishDark(
  OtherAccountLosesHere,
)

/** The account was deleted from another device. */
export const DeletedElsewhere = gone({ because: "deleted" })
export const DeletedElsewhereEnglishDark = inEnglishDark(DeletedElsewhere)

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
export const DeleteAfterApplePhone = onPhone(DeleteAfterApple)
export const DeleteAfterAppleEnglishPhone = onPhone(DeleteAfterAppleEnglishDark)

/** Apple answered for somebody else: nothing was deleted. */
export const DeleteAppleOther: Story = {
  args: {
    ...DeleteAfterApple.args,
    session: { ...apple, arrival: "appleOther" },
  },
}
export const DeleteAppleOtherEnglishDark = inEnglishDark(DeleteAppleOther)
export const DeleteAppleOtherPhone = onPhone(DeleteAppleOther)
export const DeleteAppleOtherEnglishPhone = onPhone(DeleteAppleOtherEnglishDark)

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
  args: {
    scene: { state: STATES.upToDate },
    path: DELETE_NOW,
    page: { end: { isCleaned: false } },
  },
  play: async (context) => {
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
