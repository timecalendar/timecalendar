import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  IDENTITIES,
  OFFERS,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import {
  AccountStory,
  inEnglishDark,
  onPhone,
  storyDefaults,
} from "../testing/accountStories"

/** 14:05 of today. */
const today = new Date(new Date().setHours(14, 5, 0, 0)).toISOString()
const UNSAVED = { keeps: "nothing" } as const

const meta = {
  ...storyDefaults,
  title: "Account/States",
} satisfies Meta<typeof AccountStory>

export default meta
type Story = StoryObj<typeof meta>

export const UpToDate: Story = {
  args: { scene: { state: { ...STATES.upToDate, lastSyncAt: today } } },
}
export const UpToDateEnglishDark = inEnglishDark(UpToDate)
export const UpToDatePhone = onPhone(UpToDate)

export const UpToDateSinceAnotherDay: Story = {
  args: { scene: { state: STATES.upToDate } },
}
export const UpToDateSinceAnotherDayEnglishDark = inEnglishDark(
  UpToDateSinceAnotherDay,
)

export const HiddenAddress: Story = {
  args: {
    scene: { state: STATES.upToDate },
    session: { identity: IDENTITIES.appleHidden },
  },
}
export const HiddenAddressEnglishDark = inEnglishDark(HiddenAddress)

export const Waiting: Story = { args: { scene: { state: STATES.waiting } } }
export const WaitingEnglishDark = inEnglishDark(Waiting)

/** The box was left unticked: nothing is kept on this computer. */
export const WaitingUnsaved: Story = {
  args: { scene: { state: { ...STATES.waiting, ...UNSAVED } } },
}
export const WaitingUnsavedEnglishDark = inEnglishDark(WaitingUnsaved)

export const Offline: Story = { args: { scene: { state: STATES.offline } } }
export const OfflineEnglishDark = inEnglishDark(Offline)

export const OfflineUnsaved: Story = {
  args: { scene: { state: { ...STATES.offline, ...UNSAVED } } },
}
export const OfflineUnsavedEnglishDark = inEnglishDark(OfflineUnsaved)

export const Paused: Story = { args: { scene: { state: STATES.paused } } }
export const PausedEnglishDark = inEnglishDark(Paused)

export const PausedUnsaved: Story = {
  args: { scene: { state: { ...STATES.paused, ...UNSAVED } } },
}
export const PausedUnsavedEnglishDark = inEnglishDark(PausedUnsaved)

export const UpdateRequired: Story = {
  args: { scene: { state: STATES.updateRequired } },
}
export const UpdateRequiredEnglishDark = inEnglishDark(UpdateRequired)

export const UpdateRequiredUnsaved: Story = {
  args: { scene: { state: { ...STATES.updateRequired, ...UNSAVED } } },
}
export const UpdateRequiredUnsavedEnglishDark = inEnglishDark(
  UpdateRequiredUnsaved,
)

export const SessionEnded: Story = {
  args: { scene: { state: STATES.sessionEnded } },
}
export const SessionEndedEnglishDark = inEnglishDark(SessionEnded)
export const SessionEndedPhone = onPhone(SessionEnded)

export const SessionEndedUnsaved: Story = {
  args: { scene: { state: { ...STATES.sessionEnded, ...UNSAVED } } },
}
export const SessionEndedUnsavedEnglishDark = inEnglishDark(SessionEndedUnsaved)

/** The method used last time is not known any more. */
export const SessionEndedAnyMethod: Story = {
  args: { scene: { state: STATES.sessionEnded }, session: { identity: null } },
}
export const SessionEndedAnyMethodEnglishDark = inEnglishDark(
  SessionEndedAnyMethod,
)

export const NotStarted: Story = {
  args: { scene: { state: STATES.notStarted } },
}
export const NotStartedEnglishDark = inEnglishDark(NotStarted)

export const ItemsRefused: Story = {
  args: { scene: { state: STATES.itemsRefused, refused: REFUSED } },
}
export const ItemsRefusedEnglishDark = inEnglishDark(ItemsRefused)

export const RefusedList: Story = {
  args: {
    scene: { state: STATES.itemsRefused, refused: REFUSED },
    path: ["title", "state.view"],
  },
}
export const RefusedListEnglishDark = inEnglishDark(RefusedList)
export const RefusedListPhone = onPhone(RefusedList)

export const OfferedTexts: Story = {
  args: { scene: { state: STATES.upToDate, offers: OFFERS } },
}
export const OfferedTextsEnglishDark = inEnglishDark(OfferedTexts)
