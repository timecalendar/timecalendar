import type { Meta, StoryObj } from "@storybook/react-vite"
import type { ImportFailure } from "@timecalendar/client-core/import-recovery"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { type FailedImport, planOf } from "./failedImport"
import { LinkRecovery } from "./LinkRecovery"
import { RecoveryActionsUI } from "./RecoveryActionsUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

type Props = {
  url: string
  failure: Partial<ImportFailure> & Pick<ImportFailure, "reason">
  repeats: number
  pasteReady: boolean
  assistant?: string
  groups?: string[]
  pending: boolean
  error: string | null
}

function RecoveryStory({
  url,
  failure,
  repeats,
  pasteReady,
  assistant,
  groups,
  pending,
  error,
}: Props) {
  const texts = useRecoveryTexts()
  const failed: FailedImport = {
    pasted: { url, name: "", color: "#000", assistant, groups },
    failure: { software: null, linkPage: null, ...failure },
    firstFailure: failure.reason,
    failedBefore: repeats,
    repeats,
  }
  return (
    <ResponsiveSheet
      open
      onClose={() => {}}
      onBack={() => {}}
      title={texts.reasons[planOf(failed).words].title}
      width={560}
      actions={
        <RecoveryActionsUI
          failed={failed}
          pasteReady={pasteReady}
          pending={pending}
          error={error}
          onNewLink={() => {}}
          onTryAgain={() => {}}
          onOtherGroups={() => {}}
        />
      }
    >
      <LinkRecovery
        failed={failed}
        pasteReady={pasteReady}
        onPasteReady={() => {}}
        onAddByHand={() => {}}
      />
    </ResponsiveSheet>
  )
}

const meta = {
  title: "Calendar/LinkRecovery",
  component: RecoveryStory,
  args: {
    url: "https://planning.univ-exemple.fr/portal/#/timetable?group=12",
    failure: {
      reason: "ade_page_new",
      software: "ade_new",
      linkPage: "https://planning.univ-exemple.fr/portal/",
    },
    repeats: 0,
    pasteReady: false,
    pending: false,
    error: null,
  },
} satisfies Meta<typeof RecoveryStory>

export default meta
type Story = StoryObj<typeof meta>

const onPhone = (story: Story): Story => ({
  ...story,
  globals: { ...story.globals, viewport: { value: "phone" } },
})
const inEnglishDark = (story: Story): Story => ({
  ...story,
  globals: { ...story.globals, scheme: "dark", language: "en" },
})

/** The most frequent failure: the address of the timetable page. */
export const TimetablePage: Story = {}
export const TimetablePagePhone = onPhone(TimetablePage)
export const TimetablePageEnglishDark = inEnglishDark(TimetablePage)

/** Back from the site of the school: the paste is the next gesture. */
export const ReadyToPaste: Story = { args: { pasteReady: true } }

export const SameProblemAgain: Story = { args: { repeats: 1 } }

/** Two screens for one software: nobody knows the name of theirs. */
export const WhichScreen: Story = {
  args: {
    url: "https://planning.univ-exemple.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?projectId=3",
    failure: { reason: "nothing_selected" },
  },
}
export const WhichScreenPhone = onPhone(WhichScreen)
export const WhichScreenEnglishDark = inEnglishDark(WhichScreen)

export const NotALink: Story = {
  args: { url: "L3 informatique TD 2", failure: { reason: "not_a_link" } },
}

export const LoginCode: Story = {
  args: { url: "invented", failure: { reason: "login_code" } },
}

export const Pending: Story = { args: { pending: true } }

export const NetworkError: Story = {
  args: { error: "Vous êtes hors ligne. Réessayez une fois connecté." },
}

const schoolLink =
  "https://planning.univ-exemple.fr/jsp/custom/modules/plannings/k3yEx4mp.shu"

export const SchoolNotAnswering: Story = {
  args: { url: schoolLink, failure: { reason: "school_not_answering" } },
}
export const SchoolNotAnsweringPhone = onPhone(SchoolNotAnswering)

export const SchoolStillNotAnswering: Story = {
  args: { ...SchoolNotAnswering.args, repeats: 1 },
}

/** Nobody but the school can repair its links. */
export const SchoolOnly: Story = {
  args: { url: schoolLink, failure: { reason: "school_only" } },
}
export const SchoolOnlyPhone = onPhone(SchoolOnly)
export const SchoolOnlyEnglishDark = inEnglishDark(SchoolOnly)

/** Picked in the list of the school: the student never saw a link. */
export const EmptyGroups: Story = {
  args: { url: schoolLink, groups: ["td1"], failure: { reason: "no_classes" } },
}
export const EmptyGroupsPhone = onPhone(EmptyGroups)
