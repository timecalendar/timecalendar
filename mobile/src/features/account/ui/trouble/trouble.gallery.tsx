import {
  createStandInClient,
  IDENTITIES,
  OFFERS,
  REFUSED,
  STATES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { type ComponentProps, type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet, View } from "react-native"

import { FilterChipRow } from "@/components/chrome"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import {
  AccountProvider,
  type AccountSession,
  type SignInResult,
} from "@/features/account/data"
import { AccountContent } from "@/features/account/ui/account-content"
import type { DeviceKind } from "@/features/account/ui/shared/device"
import { Spacing } from "@/theme"

import { HomeAccountLines, useHomeAccountLines } from "./home-lines"
import { AccountItemNotice } from "./item-notice"
import { OfferedTextsList } from "./offered-texts"
import { RefusedContent } from "./refused-content"
import { type StoppedState, SyncStoppedNotice } from "./sync-stopped"

type Props = ComponentProps<typeof SyncStoppedNotice>
type Story = GalleryStory<Props>

const meta: GalleryMeta<Props> = {
  id: "account-trouble",
  title: "gallery.account.trouble.title",
  component: SyncStoppedNotice,
  stories: [
    "Stopped",
    "StoppedTablet",
    "Session",
    "RefusedItems",
    "Offers",
    "Home",
    "Item",
  ],
}

export default meta

function Scene({
  scene,
  session,
  children,
}: {
  scene: Partial<StandInScene>
  session?: Partial<AccountSession>
  children: ReactNode
}) {
  const [client] = useState(() => createStandInClient(scene))
  return (
    <AccountProvider
      value={{
        client,
        identity: IDENTITIES.google,
        signIn: () => Promise.resolve("unavailable"),
        ...session,
      }}
    >
      {children}
    </AccountProvider>
  )
}

/** Chips that pick one scene. */
function Scenes<Name extends string>({
  names,
  isPage = false,
  children,
}: {
  names: readonly [Name, ...Name[]]
  /** The scene scrolls by itself. */
  isPage?: boolean
  children: (name: Name) => ReactNode
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<Name | null>(null)
  const shown = picked ?? names[0]
  return (
    <View style={styles.fill}>
      <FilterChipRow
        accessibilityLabel={t("gallery.account.states")}
        contentInset={Spacing.three}
        testID="gallery-account-trouble-scenes"
        chips={names.map((label) => ({
          label,
          selected: label === shown,
          testID: `gallery-account-trouble-${label}`,
          onPress: () => setPicked(label),
        }))}
      />
      {isPage ? (
        children(shown)
      ) : (
        <ScrollView contentContainerStyle={styles.page}>
          {children(shown)}
        </ScrollView>
      )}
    </View>
  )
}

const STOPPED = [
  "sessionEnded",
  "updateRequired",
  "notStarted",
  "offline",
  "paused",
  "itemsRefused",
] as const satisfies readonly StoppedState["status"][]

const stopped = (device: DeviceKind) => (
  <Scenes names={STOPPED}>
    {(status) => (
      <Scene key={status} scene={{ state: STATES[status], refused: REFUSED }}>
        <SyncStoppedNotice state={STATES[status]} device={device} />
      </Scene>
    )}
  </Scenes>
)

export const Stopped: Story = {
  name: "gallery.account.trouble.story.stopped",
  render: () => stopped("phone"),
}

export const StoppedTablet: Story = {
  name: "gallery.account.trouble.story.stoppedTablet",
  render: () => stopped("tablet"),
}

const ended = (result: SignInResult | null) => ({
  signInStatus: { method: null, result },
})
const SESSIONS = {
  google: {},
  apple: { identity: IDENTITIES.apple },
  appleHidden: { identity: IDENTITIES.appleHidden },
  email: { identity: IDENTITIES.email },
  offline: ended("offline"),
  wrongClock: ended("wrongClock"),
  unavailable: ended("unavailable"),
  failed: ended("failed"),
} satisfies Record<string, Partial<AccountSession>>

/** The whole account screen once the session has ended. */
export const Session: Story = {
  name: "gallery.account.trouble.story.session",
  render: () => (
    <Scenes
      names={[
        "google",
        "apple",
        "appleHidden",
        "email",
        "offline",
        "wrongClock",
        "unavailable",
        "failed",
      ]}
      isPage
    >
      {(name) => (
        <Scene
          key={name}
          scene={{ state: STATES.sessionEnded }}
          session={SESSIONS[name]}
        >
          <AccountContent />
        </Scene>
      )}
    </Scenes>
  ),
}

export const RefusedItems: Story = {
  name: "gallery.account.trouble.story.refusedItems",
  render: () => (
    <Scene scene={{ state: STATES.itemsRefused, refused: REFUSED }}>
      <RefusedContent />
    </Scene>
  ),
}

export const Offers: Story = {
  name: "gallery.account.trouble.story.offers",
  render: () => (
    <Scene scene={{ state: STATES.upToDate, offers: OFFERS }}>
      <ScrollView contentContainerStyle={styles.page}>
        <OfferedTextsList device="phone" />
      </ScrollView>
    </Scene>
  ),
}

function HomeFixture() {
  return (
    <HomeAccountLines
      lines={useHomeAccountLines()}
      updatedText="8:12"
      style={styles.home}
    />
  )
}

const HOME = {
  sessionEnded: { state: STATES.sessionEnded },
  updateRequired: { state: STATES.updateRequired },
  accountDeleted: { state: STATES.accountDeleted },
  deletedHere: { state: STATES.upToDate, offers: OFFERS.slice(0, 1) },
  deletedElsewhere: { state: STATES.upToDate, offers: OFFERS.slice(1) },
  both: { state: STATES.sessionEnded, offers: OFFERS },
  // The phone keeps its data, and the texts with it.
  signedOutOffer: { state: STATES.signedOut, offers: OFFERS },
  accountDeletedOffer: { state: STATES.accountDeleted, offers: OFFERS },
} satisfies Record<string, Partial<StandInScene>>

export const Home: Story = {
  name: "gallery.account.trouble.story.home",
  render: () => (
    <Scenes
      names={[
        "both",
        "sessionEnded",
        "updateRequired",
        "accountDeleted",
        "deletedHere",
        "deletedElsewhere",
        "signedOutOffer",
        "accountDeletedOffer",
      ]}
    >
      {(name) => (
        <Scene key={name} scene={HOME[name]}>
          <HomeFixture />
        </Scene>
      )}
    </Scenes>
  ),
}

export const Item: Story = {
  name: "gallery.account.trouble.story.item",
  render: () => (
    <Scene scene={{ state: STATES.itemsRefused, refused: REFUSED }}>
      <View style={styles.home}>
        {REFUSED.map(({ record }) => (
          <AccountItemNotice
            key={record}
            item={{ kind: "personalEvent", id: record }}
          />
        ))}
      </View>
    </Scene>
  ),
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { paddingVertical: Spacing.three },
  home: { paddingHorizontal: Spacing.three },
})
