import type {
  FieldDifference,
  JoiningSheet,
} from "@timecalendar/client-core/sync"
import {
  DIFFERENCES,
  IDENTITIES,
  SHEETS,
} from "@timecalendar/client-core/sync/testing"
import { type ComponentProps, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { FilterChipRow } from "@/components/chrome"
import { ListCell, ListSection } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import type { JoiningFailure } from "@/features/account/data/joining"
import { Spacing } from "@/theme"

import { JoiningDifferences } from "./differences"
import { getNotKeptText } from "./differences-text"
import { JoiningEnd } from "./end"
import { FailureMessage, JoiningFailed } from "./failure"
import { JoiningWait } from "./joining-content"
import { JoiningQuestion } from "./question"

type Props = ComponentProps<typeof JoiningQuestion>
type Story = GalleryStory<Props>

const nothing = () => undefined

/** One subject with another name and another note. */
const NOT_KEPT: readonly FieldDifference[] = [
  {
    kind: "subject",
    record: "algèbre linéaire",
    name: "Algèbre linéaire",
    field: "title",
    onDevice: "Algèbre",
    inAccount: "Maths",
  },
  {
    kind: "subject",
    record: "algèbre linéaire",
    name: "Algèbre linéaire",
    field: "note",
    onDevice: "Apporter la calculatrice",
    inAccount: "Salle B12",
  },
]
const OTHER_PLACE: FieldDifference = {
  kind: "personalEvent",
  record: "3f0a4f0e-7f0b-4d44-9c39-0c7a5a5f1e01",
  name: "Dentiste",
  field: "location",
  onDevice: "12 rue des Lilas",
  inAccount: null,
}

const meta: GalleryMeta<Props> = {
  id: "account-joining",
  title: "gallery.account.joining.title",
  component: JoiningQuestion,
  stories: [
    "Question",
    "QuestionTablet",
    "HiddenAddress",
    "EmptyAccount",
    "NothingAnywhere",
    "OtherAccount",
    "ReplacesCopy",
    "NotKept",
    "OtherValues",
    "OtherValuesTablet",
    "NotKeptOtherAccount",
    "NotKeptDifferences",
    "QuestionSignedIn",
    "Waiting",
    "End",
    "EndWaiting",
    "Differences",
    "SeriesDifferences",
    "Failures",
    "FailureAfterClose",
  ],
}

export default meta

const args: Props = {
  sheet: SHEETS.full,
  identity: IDENTITIES.apple,
  device: "phone",
  onCompare: nothing,
  onAnswer: nothing,
  onCancel: nothing,
}

export const Question: Story = {
  name: "gallery.account.joining.story.question",
  args,
}

export const QuestionTablet: Story = {
  name: "gallery.account.joining.story.questionTablet",
  args: { ...args, device: "tablet", identity: IDENTITIES.google },
}

export const HiddenAddress: Story = {
  name: "gallery.account.joining.story.hiddenAddress",
  args: { ...args, identity: IDENTITIES.appleHidden },
}

export const EmptyAccount: Story = {
  name: "gallery.account.joining.story.emptyAccount",
  args: { ...args, sheet: SHEETS.empty, identity: IDENTITIES.email },
}

export const NothingAnywhere: Story = {
  name: "gallery.account.joining.story.nothingAnywhere",
  args: { ...args, sheet: SHEETS.bothEmpty },
}

export const OtherAccount: Story = {
  name: "gallery.account.joining.story.otherAccount",
  args: { ...args, sheet: SHEETS.otherAccount },
}

export const ReplacesCopy: Story = {
  name: "gallery.account.joining.story.replacesCopy",
  args: { ...args, sheet: SHEETS.replacesCopy },
}

/** An older copy is already there, and a note differs: no copy will hold it. */
const notKept = {
  ...SHEETS.replacesCopy,
  notKept: NOT_KEPT,
} satisfies JoiningSheet
const otherValues = { ...notKept, added: SHEETS.bothEmpty.added }

export const NotKept: Story = {
  name: "gallery.account.joining.story.notKept",
  args: { ...args, sheet: notKept },
}

export const OtherValues: Story = {
  name: "gallery.account.joining.story.otherValues",
  args: { ...args, sheet: otherValues },
}

export const OtherValuesTablet: Story = {
  name: "gallery.account.joining.story.otherValuesTablet",
  args: {
    ...args,
    device: "tablet",
    // An event as well: the sentence no longer speaks of subjects.
    sheet: { ...otherValues, notKept: [...NOT_KEPT, OTHER_PLACE] },
  },
}

export const NotKeptOtherAccount: Story = {
  name: "gallery.account.joining.story.notKeptOtherAccount",
  args: {
    ...args,
    sheet: { ...otherValues, isFromOtherAccount: true, notKept: [OTHER_PLACE] },
  },
}

function NotKeptDifferencesFixture() {
  const { t } = useTranslation()
  const differences = [...NOT_KEPT, OTHER_PLACE]
  return (
    <JoiningDifferences
      intro={getNotKeptText(differences, t)}
      differences={differences}
      device="phone"
    />
  )
}

/** The page behind [Compare], before the answer. */
export const NotKeptDifferences: Story = {
  name: "gallery.account.joining.story.notKeptDifferences",
  render: () => <NotKeptDifferencesFixture />,
}

/** [Resume syncing], when the account does not exist any more. */
export const QuestionSignedIn: Story = {
  name: "gallery.account.joining.story.questionSignedIn",
  args: { ...args, sheet: SHEETS.empty, isSignedIn: true },
}

export const Waiting: Story = {
  name: "gallery.account.joining.story.waiting",
  render: () => <JoiningWait />,
}

const end = {
  result: { contents: SHEETS.full.inAccount, differences: DIFFERENCES },
  onCompare: nothing,
  onSetUpNotifications: nothing,
  onDone: nothing,
}

export const End: Story = {
  name: "gallery.account.joining.story.end",
  render: () => <JoiningEnd {...end} classes="ready" />,
}

export const EndWaiting: Story = {
  name: "gallery.account.joining.story.endWaiting",
  render: () => <JoiningEnd {...end} classes="loading" />,
}

function DifferencesFixture() {
  const { t } = useTranslation()
  return (
    <JoiningDifferences
      intro={t("account.joining.compareIntro")}
      differences={DIFFERENCES}
      device="phone"
    />
  )
}

export const Differences: Story = {
  name: "gallery.account.joining.story.differences",
  render: () => <DifferencesFixture />,
}

const SERIES_DATE = {
  kind: "dateMark",
  name: "Basket",
  field: "hidden",
  onDevice: true,
  inAccount: false,
} as const
/** Changed on one side, removed on one, and changed on one and removed on the other. */
const SERIES_DIFFERENCES: readonly FieldDifference[] = [
  {
    kind: "personalEvent",
    record: "practice",
    name: "Basket",
    field: "partOf",
    onDevice: null,
    inAccount: { event: "3f0a", day: "2026-10-22" },
  },
  {
    ...SERIES_DATE,
    record: "changed",
    date: {
      startsAt: "2026-10-22T16:30:00.000Z",
      question: "changed",
      onDevice: "changed",
      inAccount: "shown",
    },
  },
  {
    ...SERIES_DATE,
    record: "removed",
    date: {
      startsAt: "2026-11-05T17:30:00.000Z",
      question: "removed",
      onDevice: "removed",
      inAccount: "shown",
    },
  },
  {
    ...SERIES_DATE,
    record: "both",
    date: {
      startsAt: "2026-11-12T17:30:00.000Z",
      question: null,
      onDevice: "changed",
      inAccount: "removed",
    },
  },
]

function SeriesDifferencesFixture() {
  const { t } = useTranslation()
  return (
    <JoiningDifferences
      intro={t("account.joining.compareIntro")}
      differences={SERIES_DIFFERENCES}
      device="phone"
    />
  )
}

export const SeriesDifferences: Story = {
  name: "gallery.account.joining.story.seriesDifferences",
  render: () => <SeriesDifferencesFixture />,
}

const REASONS: readonly JoiningFailure[] = [
  "offline",
  "unavailable",
  "newAccountsPaused",
  "noSpace",
  "otherAccount",
  "importPending",
]

function FailuresFixture() {
  const { t } = useTranslation()
  const [reason, setReason] = useState<JoiningFailure>("offline")
  return (
    <View style={styles.fill}>
      <FilterChipRow
        accessibilityLabel={t("gallery.account.joining.reasons")}
        contentInset={Spacing.three}
        testID="gallery-account-joining-reasons"
        chips={REASONS.map((label) => ({
          label,
          selected: label === reason,
          testID: `gallery-account-joining-reason-${label}`,
          onPress: () => setReason(label),
        }))}
      />
      <JoiningFailed
        reason={reason}
        device="phone"
        onRetry={nothing}
        onClose={nothing}
      />
    </View>
  )
}

export const Failures: Story = {
  name: "gallery.account.joining.story.failures",
  render: () => <FailuresFixture />,
}

/** On the account screen, when the sheet was closed before the failure. */
export const FailureAfterClose: Story = {
  name: "gallery.account.joining.story.failureAfterClose",
  render: () => (
    <View style={styles.message}>
      <ListSection>
        <ListCell testID="account-joining-failed">
          <FailureMessage
            presentation="inline"
            reason="offline"
            device="phone"
            onRetry={nothing}
            onClose={nothing}
          />
        </ListCell>
      </ListSection>
    </View>
  ),
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  message: { padding: Spacing.three },
})
