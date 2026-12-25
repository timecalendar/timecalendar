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
import { JoiningEnd } from "./end"
import { FailureMessage, JoiningFailed } from "./failure"
import { JoiningWait } from "./joining-content"
import { JoiningNotYet } from "./not-yet"
import { JoiningQuestion } from "./question"

type Props = ComponentProps<typeof JoiningQuestion>
type Story = GalleryStory<Props>

const nothing = () => undefined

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
    "QuestionSignedIn",
    "NotYet",
    "Waiting",
    "End",
    "EndWaiting",
    "Differences",
    "Failures",
    "FailureAfterClose",
  ],
}

export default meta

const args: Props = {
  sheet: SHEETS.full,
  identity: IDENTITIES.apple,
  device: "phone",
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

/** [Resume syncing], when the account does not exist any more. */
export const QuestionSignedIn: Story = {
  name: "gallery.account.joining.story.questionSignedIn",
  args: { ...args, sheet: SHEETS.empty, isSignedIn: true },
}

export const NotYet: Story = {
  name: "gallery.account.joining.story.notYet",
  render: () => <JoiningNotYet device="phone" onClose={nothing} />,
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

export const Differences: Story = {
  name: "gallery.account.joining.story.differences",
  render: () => <JoiningDifferences differences={DIFFERENCES} device="phone" />,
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
