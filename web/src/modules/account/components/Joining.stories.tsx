import type { Meta, StoryObj } from "@storybook/react-vite"
import { screen } from "storybook/test"
import type {
  Contents,
  DateDifference,
  FieldDifference,
} from "@timecalendar/client-core/sync"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import {
  DIFFERENCES,
  IDENTITIES,
  SHEETS,
  STATES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { BASKET } from "@/modules/calendar/testing/weeklySeries"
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
import type { AccountStoryProps } from "../testing/accountStories"
import { NO_REST } from "../testing/fakeAccount"

/** Back from the sign-in page: the sheet opens by itself. */
const arriving = (
  joinStep: StandInScene["joinStep"],
  path: readonly string[] = [],
  session: AccountStoryProps["session"] = {},
) => ({
  args: {
    scene: {
      state: STATES.joining,
      joinStep,
      joinResult: { contents: SHEETS.full.inAccount, differences: DIFFERENCES },
    },
    session: { arrival: "signedIn" as const, ...session },
    path,
  },
})
const ask = (sheet: keyof typeof SHEETS) => ({
  step: "ask" as const,
  sheet: SHEETS[sheet],
})

const meta = {
  ...storyDefaults,
  title: "Account/Joining",
} satisfies Meta<typeof AccountStory>

export default meta
type Story = StoryObj<typeof meta>

export const Question: Story = arriving(ask("full"))
export const QuestionEnglishDark = inEnglishDark(Question)
export const QuestionPhone = onPhone(Question)

export const AccountEmpty: Story = arriving(ask("empty"))
export const AccountEmptyEnglishDark = inEnglishDark(AccountEmpty)

export const AccountNotStarted: Story = arriving(ask("notStarted"))
export const AccountNotStartedEnglishDark = inEnglishDark(AccountNotStarted)

export const BothEmpty: Story = arriving(ask("bothEmpty"))
export const BothEmptyEnglishDark = inEnglishDark(BothEmpty)
export const BothEmptyPhone = onPhone(BothEmpty)

/** The only things here are marks on classes. */
export const OnlyMarks: Story = arriving({
  step: "ask",
  sheet: {
    ...SHEETS.full,
    onDevice: { ...SHEETS.bothEmpty.onDevice, classMarks: 2 },
  },
})
export const OnlyMarksEnglishDark = inEnglishDark(OnlyMarks)
export const OnlyMarksPhone = onPhone(OnlyMarks)

export const DataOfOtherAccount: Story = arriving(ask("otherAccount"))
export const DataOfOtherAccountEnglishDark = inEnglishDark(DataOfOtherAccount)

/** An older copy is set aside here: [Do not add] erases it. */
export const ReplacesCopy: Story = arriving(ask("replacesCopy"))
export const ReplacesCopyEnglishDark = inEnglishDark(ReplacesCopy)
export const ReplacesCopyPhone = onPhone(ReplacesCopy)

/** Values differ too, and no copy will hold the ones of this browser. */
const notKept = { ...SHEETS.replacesCopy, notKept: DIFFERENCES }
export const ValuesNotKept: Story = arriving({ step: "ask", sheet: notKept })
export const ValuesNotKeptPhone = onPhone(ValuesNotKept)

/** The same, with nothing to add. */
export const OnlyValues: Story = arriving({
  step: "ask",
  sheet: { ...notKept, added: SHEETS.bothEmpty.onDevice },
})
export const OnlyValuesEnglishDark = inEnglishDark(OnlyValues)
export const OnlyValuesPhone = onPhone(OnlyValues)
export const OnlyValuesEnglishPhone = onPhone(OnlyValuesEnglishDark)

export const HiddenAddress: Story = arriving(ask("full"), [], {
  identity: IDENTITIES.appleHidden,
})
export const HiddenAddressEnglishDark = inEnglishDark(HiddenAddress)

export const EmailAddress: Story = arriving(ask("full"), [], {
  identity: IDENTITIES.email,
})
export const EmailAddressEnglishDark = inEnglishDark(EmailAddress)

export const Running: Story = { args: { scene: { state: STATES.joining } } }
export const RunningEnglishDark = inEnglishDark(Running)

export const Joined: Story = arriving({
  step: "done",
  result: { contents: SHEETS.full.inAccount, differences: [] },
})
export const JoinedEnglishDark = inEnglishDark(Joined)

const unsaved = { keeps: "nothing" } as const
/** The box is unticked, in a browser that had a calendar. */
const ofBefore = {
  readRest: () => Promise.resolve({ ...NO_REST, comesBack: true }),
}
const ended = (contents: Contents, isUnsaved = false): Story => ({
  args: {
    scene: {
      state: { ...STATES.joining, ...(isUnsaved && unsaved) },
      joinStep: { step: "done", result: { contents, differences: [] } },
    },
    session: { arrival: "signedIn", ...(isUnsaved && ofBefore) },
    path: [],
  },
})

export const BothEmptyWithCalendar: Story = {
  args: {
    scene: {
      state: { ...STATES.joining, ...unsaved },
      joinStep: ask("bothEmpty"),
    },
    session: { arrival: "signedIn", ...ofBefore },
    path: [],
  },
}
export const BothEmptyWithCalendarEnglishDark = inEnglishDark(
  BothEmptyWithCalendar,
)
export const BothEmptyWithCalendarPhone = onPhone(BothEmptyWithCalendar)
export const BothEmptyWithCalendarEnglishPhone = onPhone(
  BothEmptyWithCalendarEnglishDark,
)

export const JoinedUnsaved = ended(SHEETS.full.inAccount, true)
export const JoinedUnsavedEnglishDark = inEnglishDark(JoinedUnsaved)
export const JoinedUnsavedPhone = onPhone(JoinedUnsaved)
export const JoinedUnsavedEnglishPhone = onPhone(JoinedUnsavedEnglishDark)

export const JoinedEmpty = ended(SHEETS.bothEmpty.inAccount)
export const JoinedEmptyEnglishDark = inEnglishDark(JoinedEmpty)
export const JoinedEmptyPhone = onPhone(JoinedEmpty)
export const JoinedEmptyEnglishPhone = onPhone(JoinedEmptyEnglishDark)

/** Our server lost the account, and the student puts it back. */
export const AccountLost: Story = {
  args: {
    scene: { state: STATES.notStarted, joinStep: ask("notStarted") },
    path: ["title"],
  },
  play: async (context) => {
    await playPath(context)
    await press(context.globals, "state.resume")
    shownAccount().client.show({ state: STATES.joining })
    await screen.findByText(/^(Votre compte n’a plus|Your account no longer)/)
    await checkLayout()
  },
}
export const AccountLostEnglishDark = inEnglishDark(AccountLost)
export const AccountLostPhone = onPhone(AccountLost)
export const AccountLostEnglishPhone = onPhone(AccountLostEnglishDark)

export const WithDifferences: Story = arriving(ask("full"), ["joining.add"])
export const WithDifferencesEnglishDark = inEnglishDark(WithDifferences)
export const WithDifferencesPhone = onPhone(WithDifferences)

export const Compare: Story = arriving(ask("full"), [
  "joining.add",
  "joining.compare",
])
export const CompareEnglishDark = inEnglishDark(Compare)
export const ComparePhone = onPhone(Compare)

const markOf = (day: string, date: DateDifference): FieldDifference => ({
  kind: "dateMark",
  record: getDerivedId("dateMark", BASKET.id, day),
  name: "Basket",
  field: "hidden",
  onDevice: true,
  inAccount: false,
  date,
})

/**
 * The dates of two events that repeat: changed on one side, removed on one, changed on one
 * and removed on the other, and some that can differ.
 */
export const CompareDates: Story = {
  args: {
    ...Compare.args,
    scene: {
      ...Compare.args!.scene,
      joinResult: {
        contents: SHEETS.full.inAccount,
        differences: [
          markOf("2026-10-22", {
            startsAt: "2026-10-22T16:30:00.000Z",
            question: "changed",
            onDevice: "changed",
            inAccount: "shown",
          }),
          markOf("2026-11-05", {
            startsAt: "2026-11-05T17:30:00.000Z",
            question: "removed",
            onDevice: "removed",
            inAccount: "shown",
          }),
          markOf("2026-11-12", {
            startsAt: "2026-11-12T17:30:00.000Z",
            question: null,
            onDevice: "changed",
            inAccount: "removed",
          }),
          {
            kind: "personalEvent",
            record: "badminton",
            name: "Badminton",
            field: "partOf",
            onDevice: null,
            inAccount: { event: "badminton-2025", day: "2026-10-27" },
          },
        ],
      },
    },
  },
}
export const CompareDatesEnglishDark = inEnglishDark(CompareDates)
export const CompareDatesPhone = onPhone(CompareDates)

export const Failed: Story = arriving({ step: "failed", reason: "noSpace" })
export const FailedEnglishDark = inEnglishDark(Failed)

export const Unavailable: Story = arriving({
  step: "failed",
  reason: "unavailable",
})
export const UnavailableEnglishDark = inEnglishDark(Unavailable)

/** Somebody else signed in meanwhile, in another tab. */
export const SessionOfOtherAccount: Story = arriving({
  step: "failed",
  reason: "otherAccount",
})
export const SessionOfOtherAccountEnglishDark = inEnglishDark(
  SessionOfOtherAccount,
)
