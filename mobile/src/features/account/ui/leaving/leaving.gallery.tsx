import {
  createStandInClient,
  NOT_IN_ACCOUNT,
  OFFERS,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { type ComponentProps, type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet, View } from "react-native"

import { FilterChipRow } from "@/components/chrome"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import type {
  AccountServer,
  DeletionProblem,
  DeletionState,
  SignOutState,
} from "@/features/account/data/leaving"
import { Spacing } from "@/theme"

import { CopySetAsideRow } from "./copy-set-aside-row"
import { DataRemovalScreen } from "./data-removal-gate"
import { DeleteSteps } from "./delete-steps"
import {
  AccountDeletedNotice,
  DeleteAccountRow,
  OtherDevicesRow,
  SignOutRow,
} from "./rows"
import { SignOutSteps } from "./sign-out-steps"

type Props = ComponentProps<typeof SignOutSteps>
type Story = GalleryStory<Props>

const nothing = () => undefined

const meta: GalleryMeta<Props> = {
  id: "account-leaving",
  title: "gallery.account.leaving.title",
  component: SignOutSteps,
  stories: [
    "SignOut",
    "SignOutTablet",
    "PutBack",
    "CopyRow",
    "KeepWarning",
    "RemoveWarning",
    "RemoveRefused",
    "RefusedItems",
    "PutBackWarning",
    "SignOutFailed",
    "Waiting",
    "DeleteAccount",
    "AppleStep",
    "DeleteProblems",
    "Deleted",
    "DeletedAppleSteps",
    "Removal",
    "RemovalFailed",
    "Rows",
  ],
}

export default meta

const args: Props = {
  state: { step: "choose", hasFailed: false },
  setAside: null,
  device: "phone",
  actions: {
    choose: nothing,
    goOn: nothing,
    viewRefused: nothing,
    closeRefused: nothing,
    close: nothing,
  },
}

const SET_ASIDE = { savedAt: "2026-03-12T07:30:00Z" }

const list = { ...NOT_IN_ACCOUNT, offered: [], revision: 1 }
const refusedList = {
  waiting: [],
  refused: NOT_IN_ACCOUNT.refused,
  offered: [],
  count: 1,
  revision: 1,
}

export const SignOut: Story = {
  name: "gallery.account.leaving.story.signOut",
  args,
}

export const SignOutTablet: Story = {
  name: "gallery.account.leaving.story.signOutTablet",
  args: { ...args, device: "tablet" },
}

export const PutBack: Story = {
  name: "gallery.account.leaving.story.putBack",
  args: { ...args, setAside: SET_ASIDE },
}

export const KeepWarning: Story = {
  name: "gallery.account.leaving.story.keepWarning",
  args: { ...args, state: { step: "warn", choice: "keep", list } },
}

export const RemoveWarning: Story = {
  name: "gallery.account.leaving.story.removeWarning",
  args: { ...args, state: { step: "warn", choice: "remove", list } },
}

export const RemoveRefused: Story = {
  name: "gallery.account.leaving.story.removeRefused",
  args: {
    ...args,
    state: { step: "warn", choice: "remove", list: refusedList },
  },
}

export const RefusedItems: Story = {
  name: "gallery.account.leaving.story.refusedItems",
  args: {
    ...args,
    state: {
      step: "refused",
      choice: "remove",
      list: { ...refusedList, offered: OFFERS, count: 3 },
      items: REFUSED,
    },
  },
}

export const PutBackWarning: Story = {
  name: "gallery.account.leaving.story.putBackWarning",
  args: { ...args, state: { step: "warn", choice: "putBack", list } },
}

export const SignOutFailed: Story = {
  name: "gallery.account.leaving.story.signOutFailed",
  args: { ...args, state: { step: "choose", hasFailed: true } },
}

/** Chips that pick one variant of a page, for the variants that differ by a line. */
function Variants<Name extends string>({
  names,
  children,
}: {
  names: readonly [Name, ...Name[]]
  children: (name: Name) => ReactNode
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<Name | null>(null)
  const shown = picked ?? names[0]
  return (
    <View style={styles.fill}>
      <FilterChipRow
        accessibilityLabel={t("gallery.account.leaving.choices")}
        contentInset={Spacing.three}
        testID="gallery-account-leaving-variants"
        chips={names.map((label) => ({
          label,
          selected: label === shown,
          testID: `gallery-account-leaving-${label}`,
          onPress: () => setPicked(label),
        }))}
      />
      {children(shown)}
    </View>
  )
}

const WAITS = ["sending", "leaving"] as const satisfies readonly [
  SignOutState["step"],
  SignOutState["step"],
]

export const Waiting: Story = {
  name: "gallery.account.leaving.story.waiting",
  render: () => (
    <Variants names={[...WAITS, "askingApple", "deleting"]}>
      {(step) =>
        step === "askingApple" || step === "deleting" ? (
          deletePage({ step })
        ) : (
          <SignOutSteps {...args} state={{ step }} />
        )
      }
    </Variants>
  ),
}

const deletePage = (state: DeletionState) => (
  <DeleteSteps
    state={state}
    device="phone"
    actions={{
      confirm: nothing,
      continueWithApple: nothing,
      skipApple: nothing,
      close: nothing,
      removeData: nothing,
    }}
  />
)

export const DeleteAccount: Story = {
  name: "gallery.account.leaving.story.deleteAccount",
  render: () => deletePage({ step: "confirm", problem: null }),
}

export const AppleStep: Story = {
  name: "gallery.account.leaving.story.appleStep",
  render: () => deletePage({ step: "apple", problem: null }),
}

const PROBLEMS = [
  "failed",
  "signInFirst",
  "appleRefused",
  "otherPerson",
  "unsure",
  "notStarted",
] as const satisfies readonly DeletionProblem[]

const withProblem = (problem: DeletionProblem): DeletionState => ({
  step: "apple",
  problem,
})

export const DeleteProblems: Story = {
  name: "gallery.account.leaving.story.deleteProblems",
  render: () => (
    <Variants names={PROBLEMS}>
      {(problem) => deletePage(withProblem(problem))}
    </Variants>
  ),
}

export const Deleted: Story = {
  name: "gallery.account.leaving.story.deleted",
  render: () => deletePage({ step: "done", needsAppleSteps: false }),
}

export const DeletedAppleSteps: Story = {
  name: "gallery.account.leaving.story.deletedAppleSteps",
  render: () => deletePage({ step: "done", needsAppleSteps: true }),
}

export const Removal: Story = {
  name: "gallery.account.leaving.story.removal",
  render: () => <DataRemovalScreen state="running" onRetry={nothing} />,
}

export const RemovalFailed: Story = {
  name: "gallery.account.leaving.story.removalFailed",
  render: () => <DataRemovalScreen state="failed" onRetry={nothing} />,
}

const offline = { status: "none", isOffline: true } as const
const server: AccountServer = {
  confirmWithApple: () => Promise.resolve({ status: "refused" }),
  deleteAccount: () => Promise.resolve(offline),
  signOutOthers: () => Promise.resolve(offline),
}

function RowsFixture() {
  const [client] = useState(() =>
    createStandInClient({ state: STATES.accountDeleted }),
  )
  return (
    <Variants names={["idle", "done", "failed", "signInFirst"]}>
      {(result) => (
        <ScrollView contentContainerStyle={styles.rows}>
          <AccountDeletedNotice client={client} />
          <SignOutRow onPress={nothing} />
          <OtherDevicesRow
            key={result}
            server={server}
            initialResult={result}
          />
          <DeleteAccountRow onPress={nothing} />
        </ScrollView>
      )}
    </Variants>
  )
}

/** Its question is the alert of the system. */
function CopyRowFixture() {
  const [client] = useState(() =>
    createStandInClient({
      state: { ...STATES.signedOut, setAside: SET_ASIDE },
      notInAccount: NOT_IN_ACCOUNT,
    }),
  )
  return (
    <Variants names={["idle", "failed"]}>
      {(step) => (
        <ScrollView contentContainerStyle={styles.rows}>
          <CopySetAsideRow
            key={step}
            client={client}
            setAside={SET_ASIDE}
            initialStep={step}
          />
        </ScrollView>
      )}
    </Variants>
  )
}

export const CopyRow: Story = {
  name: "gallery.account.leaving.story.copyRow",
  render: () => <CopyRowFixture />,
}

export const Rows: Story = {
  name: "gallery.account.leaving.story.rows",
  render: () => <RowsFixture />,
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  rows: { gap: Spacing.three, paddingVertical: Spacing.three },
})
