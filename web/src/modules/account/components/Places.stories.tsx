import type { Meta, StoryObj } from "@storybook/react-vite"
import { OFFERS, REFUSED, STATES } from "@timecalendar/client-core/sync/testing"
import {
  AccountStory,
  inEnglishDark,
  onPhone,
  storyDefaults,
} from "../testing/accountStories"
import { AccountRemoveCalendarSheet } from "./AccountRemoveCalendarSheet"

const today = new Date(new Date().setHours(14, 5, 0, 0)).toISOString()

const removing = (props: { taskCount?: number; onHide?: () => void }) => (
  <AccountRemoveCalendarSheet
    open
    name="TD2 Info"
    onCancel={() => undefined}
    onConfirm={() => undefined}
    {...props}
  >
    {null}
  </AccountRemoveCalendarSheet>
)

const meta = {
  ...storyDefaults,
  title: "Account/Places in the calendar",
  args: { ...storyDefaults.args, path: [] },
} satisfies Meta<typeof AccountStory>

export default meta
type Story = StoryObj<typeof meta>

export const SignedOut: Story = {}
export const SignedOutEnglishDark = inEnglishDark(SignedOut)

export const Saved: Story = {
  args: { scene: { state: { ...STATES.upToDate, lastSyncAt: today } } },
}
export const SavedEnglishDark = inEnglishDark(Saved)
export const SavedPhone = onPhone(Saved)

export const Waiting: Story = { args: { scene: { state: STATES.waiting } } }
export const WaitingEnglishDark = inEnglishDark(Waiting)

export const WaitingUnsaved: Story = {
  args: { scene: { state: { ...STATES.waiting, keeps: "nothing" } } },
}
export const WaitingUnsavedEnglishDark = inEnglishDark(WaitingUnsaved)

export const TemporarySession: Story = {
  args: { scene: { state: { ...STATES.upToDate, keeps: "nothing" } } },
}
export const TemporarySessionEnglishDark = inEnglishDark(TemporarySession)

export const StorageBlocked: Story = {
  args: { scene: { state: { ...STATES.waiting, keeps: "blocked" } } },
}
export const StorageBlockedEnglishDark = inEnglishDark(StorageBlocked)

export const SyncPaused: Story = {
  args: { scene: { state: STATES.sessionEnded } },
}
export const SyncPausedEnglishDark = inEnglishDark(SyncPaused)

/** The student changed the text on another device meanwhile. */
export const DeletedHere: Story = {
  args: { scene: { state: STATES.upToDate, offers: OFFERS.slice(0, 1) } },
}
export const DeletedHereEnglishDark = inEnglishDark(DeletedHere)
export const DeletedHerePhone = onPhone(DeletedHere)

export const DeletedElsewhere: Story = {
  args: { scene: { state: STATES.upToDate, offers: OFFERS.slice(1) } },
}
export const DeletedElsewhereEnglishDark = inEnglishDark(DeletedElsewhere)

export const AccountDeleted: Story = {
  args: {
    scene: {
      state: { status: "accountDeleted", isDataKept: false, setAside: null },
    },
  },
}
export const AccountDeletedEnglishDark = inEnglishDark(AccountDeleted)

export const AccountDeletedDataKept: Story = {
  args: { scene: { state: STATES.accountDeleted } },
}
export const AccountDeletedDataKeptEnglishDark = inEnglishDark(
  AccountDeletedDataKept,
)

export const TooLong: Story = {
  args: { scene: { state: STATES.itemsRefused, refused: REFUSED } },
}
export const TooLongEnglishDark = inEnglishDark(TooLong)

export const RemoveCalendar: Story = {
  args: {
    scene: { state: STATES.upToDate },
    children: removing({ taskCount: 4, onHide: () => undefined }),
  },
}
export const RemoveCalendarEnglishDark = inEnglishDark(RemoveCalendar)
export const RemoveCalendarPhone = onPhone(RemoveCalendar)

export const RemoveHiddenCalendar: Story = {
  args: { scene: { state: STATES.upToDate }, children: removing({}) },
}
export const RemoveHiddenCalendarEnglishDark =
  inEnglishDark(RemoveHiddenCalendar)
