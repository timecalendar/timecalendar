import type { SyncStatus } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { FilterChipRow } from "@/components/chrome"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { AccountProvider, useAccount } from "@/features/account/data"
import { Spacing } from "@/theme"

import { AccountContent } from "./account-content"
import { SavedContent } from "./session/saved-content"

type Story = GalleryStory<object>

const STATUSES = Object.keys(STATES) as SyncStatus[]

function StatePicker({ onPick }: { onPick: (status: SyncStatus) => void }) {
  const { t } = useTranslation()
  const { state } = useAccount()
  return (
    <FilterChipRow
      accessibilityLabel={t("gallery.account.states")}
      contentInset={Spacing.three}
      testID="gallery-account-states"
      chips={STATUSES.map((status) => ({
        label: status,
        selected: state.status === status,
        testID: `gallery-account-state-${status}`,
        onPress: () => onPick(status),
      }))}
    />
  )
}

function StatesFixture() {
  const [client] = useState(() => createStandInClient())
  const signIn = () => {
    // Joining follows every sign-in.
    client.show({ state: STATES.joining })
    return Promise.resolve("signedIn" as const)
  }
  return (
    <AccountProvider value={{ client, identity: IDENTITIES.apple, signIn }}>
      <View style={styles.fill}>
        <StatePicker
          onPick={(status) => client.show({ state: STATES[status] })}
        />
        <AccountContent />
      </View>
    </AccountProvider>
  )
}

const meta: GalleryMeta<object> = {
  id: "account",
  title: "gallery.account.title",
  component: AccountContent,
  stories: ["States", "Saved"],
}

export default meta

export const States: Story = {
  name: "gallery.account.story.states",
  render: () => <StatesFixture />,
}

export const Saved: Story = {
  name: "gallery.account.story.saved",
  render: () => <SavedContent />,
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
