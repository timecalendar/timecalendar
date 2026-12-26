import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, waitFor } from "storybook/test"
import type { RefusedItem } from "@timecalendar/client-core/sync"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import {
  IDENTITIES,
  NOT_IN_ACCOUNT,
  OFFERS,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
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
export const OfflineUnsavedPhone = onPhone(OfflineUnsaved)
export const OfflineUnsavedEnglishPhone = onPhone(OfflineUnsavedEnglishDark)

/** With the calendar that this browser held before. */
export const UnsavedWithCalendar: Story = {
  args: {
    scene: { state: { ...STATES.upToDate, ...UNSAVED } },
    session: {
      readRest: () => Promise.resolve({ ...NO_REST, comesBack: true }),
    },
  },
}
export const UnsavedWithCalendarEnglishDark = inEnglishDark(UnsavedWithCalendar)
export const UnsavedWithCalendarPhone = onPhone(UnsavedWithCalendar)
export const UnsavedWithCalendarEnglishPhone = onPhone(
  UnsavedWithCalendarEnglishDark,
)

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

/** A reload empties a temporary session: it says first what would be lost. */
export const ReloadLosesEdits: Story = {
  beforeEach: openUnsentItems,
  args: {
    scene: {
      state: { ...STATES.updateRequired, ...UNSAVED },
      notInAccount: NOT_IN_ACCOUNT,
    },
    path: ["title", "state.reload"],
  },
}
export const ReloadLosesEditsEnglishDark = inEnglishDark(ReloadLosesEdits)
export const ReloadLosesEditsPhone = onPhone(ReloadLosesEdits)

/** An edit was made after the list: the new list has the focus. */
export const ReloadAsksAgain: Story = {
  ...ReloadLosesEdits,
  play: async (context) => {
    await playPath(context)
    await screen.findByText(/^3 /)
    shownAccount().client.show({
      notInAccount: {
        waiting: [
          ...NOT_IN_ACCOUNT.waiting,
          { kind: "subject", record: "maths" },
        ],
        refused: NOT_IN_ACCOUNT.refused,
        count: 4,
      },
    })
    await press(context.globals, "state.reload")
    const alert = await screen.findByText(/^4 /)
    await waitFor(() => expect(document.activeElement).toContainElement(alert))
    await checkLayout()
  },
}
export const ReloadAsksAgainEnglishDark = inEnglishDark(ReloadAsksAgain)

export const SessionEnded: Story = {
  args: { scene: { state: STATES.sessionEnded } },
}
export const SessionEndedEnglishDark = inEnglishDark(SessionEnded)
export const SessionEndedPhone = onPhone(SessionEnded)

export const SessionEndedHiddenAddress: Story = {
  args: {
    scene: { state: STATES.sessionEnded },
    session: { identity: IDENTITIES.appleHidden },
  },
}
export const SessionEndedHiddenAddressEnglishDark = inEnglishDark(
  SessionEndedHiddenAddress,
)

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
export const NotStartedPhone = onPhone(NotStarted)
export const NotStartedEnglishPhone = onPhone(NotStartedEnglishDark)

export const NotStartedUnsaved: Story = {
  args: { scene: { state: { ...STATES.notStarted, ...UNSAVED } } },
}
export const NotStartedUnsavedEnglishDark = inEnglishDark(NotStartedUnsaved)
export const NotStartedUnsavedPhone = onPhone(NotStartedUnsaved)
export const NotStartedUnsavedEnglishPhone = onPhone(
  NotStartedUnsavedEnglishDark,
)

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

const markOf = (day: string): RefusedItem => ({
  kind: "dateMark",
  record: getDerivedId("dateMark", BASKET.id, day),
  name: "",
  refused: [{ field: null, reason: "account_full" }],
})

/** The account is full: it refused a date that was deleted, and one that was changed. */
export const RefusedDate: Story = {
  beforeEach: () =>
    openStoredSeries({
      rows: [BASKET, ON_FRIDAY],
      marks: [hideDate("2026-10-22"), hideDate("2026-11-05")],
    }),
  args: {
    scene: {
      state: STATES.itemsRefused,
      refused: [...REFUSED, markOf("2026-11-05"), markOf("2026-10-22")],
    },
    path: ["title", "state.view"],
  },
}
export const RefusedDateEnglishDark = inEnglishDark(RefusedDate)
export const RefusedDatePhone = onPhone(RefusedDate)

export const OfferedTexts: Story = {
  args: { scene: { state: STATES.upToDate, offers: OFFERS } },
}
export const OfferedTextsEnglishDark = inEnglishDark(OfferedTexts)
