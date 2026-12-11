import { Stack } from "expo-router"
import { type ReactNode, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, ScrollView, StyleSheet } from "react-native"

import { FullWidthMenuView, HeaderToolbar } from "@/components/chrome"
import {
  ErrorNotice,
  haptics,
  headerScrollProps,
  ListRow,
  ListSection,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
  SwipeableRow,
  type SwipeAction,
  UndoBanner,
} from "@/design"
import {
  type CalendarEvent,
  displayEventTitle,
  formatEventDateRange,
  resolveLocale,
  useSyncedEvents,
} from "@/features/calendar/data"
import { useHiddenEvents, useHideActions } from "@/features/hidden-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Layout } from "@/theme"

import { matchesHiddenQuery, UNDO_TIMEOUT_MS } from "./hidden-events-query"

// Hide-by-name has no per-event surface, so un-hide must be reachable here.
// Hidden uids that no longer resolve to a synced event are not listed (Flutter
// parity); the stored set still keeps them for the importer round-trip.
//
// Un-hiding is a swipe (or the iOS long-press menu, or a row accessibility
// action) and is reversible: a floating glass banner offers Undo for a few
// seconds, which re-hides exactly what was restored.

interface UidEntry {
  uid: string
  title: string
  when: string
}

/** What one un-hide restored, so Undo can hide it again. */
interface Restored {
  names: readonly string[]
  uids: readonly string[]
}

export function HiddenEventsScreen() {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const { uidHiddenEvents, namedHiddenEvents } = useHiddenEvents()
  const { unhideUid, unhideName, hideByUid, hideByName, failed } =
    useHideActions()
  const syncedEvents = useSyncedEvents()
  const [query, setQuery] = useState("")
  const [restored, setRestored] = useState<Restored | null>(null)

  // The banner is transient: it leaves on its own after a few seconds.
  useEffect(() => {
    if (restored === null) return
    const timer = setTimeout(() => setRestored(null), UNDO_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [restored])

  // Resolve each hidden uid to its current synced event (title + date/time).
  // Only still-resolving uids are listed (Flutter parity — a uid with no current
  // event is not shown, though the blob retains it for the importer round-trip).
  // The date is what tells hidden occurrences of one recurring class apart
  // (Flutter `eventDateTimeText`, G7-#3); an all-day event reads "All day"
  // instead of a meaningless midnight range.
  const describeWhen = (event: CalendarEvent): string => {
    const date = formatEventDateRange(
      event.startsAt,
      event.endsAt,
      locale,
      event.allDay,
      displayZone,
      uses24HourClock,
    )
    return event.allDay ? `${date} · ${t("calendar.allDay")}` : date
  }

  const uidEntries: UidEntry[] = uidHiddenEvents.flatMap((uid) => {
    const event = syncedEvents.find((candidate) => candidate.id === uid)
    if (event === undefined) return []
    return [
      {
        uid,
        title: displayEventTitle(event.title, t("calendar.event.noTitle")),
        when: describeWhen(event),
      },
    ]
  })

  const isEmpty = namedHiddenEvents.length === 0 && uidEntries.length === 0
  // With nothing hidden the SearchBar unmounts, and its field comes back empty
  // and closed when a row reappears (an Undo after "Un-hide all"): drop the
  // query with it, or the list would still be filtered by text no one sees.
  if (isEmpty && query !== "") setQuery("")
  const visibleNames = namedHiddenEvents.filter((name) =>
    matchesHiddenQuery([name], query),
  )
  const visibleUids = uidEntries.filter((entry) =>
    matchesHiddenQuery([entry.title, entry.when], query),
  )
  const noResults =
    !isEmpty && visibleNames.length === 0 && visibleUids.length === 0

  const restore = (names: readonly string[], uids: readonly string[]) => {
    const ok = [
      ...names.map((name) => unhideName(name)),
      ...uids.map((uid) => unhideUid(uid)),
    ].every(Boolean)
    if (!ok) {
      haptics.error()
      return
    }
    haptics.success()
    setRestored({ names, uids })
  }

  const undo = () => {
    if (restored === null) return
    haptics.selection()
    for (const name of restored.names) hideByName(name)
    for (const uid of restored.uids) hideByUid(uid)
    setRestored(null)
  }

  const confirmUnhideAll = () => {
    Alert.alert(
      t("hiddenEvents.unhideAll.title"),
      t("hiddenEvents.unhideAll.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("hiddenEvents.unhideAll.confirm"),
          onPress: () =>
            restore(
              namedHiddenEvents,
              uidEntries.map((entry) => entry.uid),
            ),
        },
      ],
      Platform.OS === "android" ? { cancelable: true } : undefined,
    )
  }

  const restoredCount =
    restored === null ? 0 : restored.names.length + restored.uids.length

  return (
    <>
      <Stack.Screen options={{ title: t("hiddenEvents.title") }} />
      {isEmpty ? null : (
        <>
          <HeaderToolbar
            menu={{
              accessibilityLabel: t("hiddenEvents.moreLabel"),
              testID: "hidden-events-more",
              sections: [
                {
                  id: "all",
                  actions: [
                    {
                      id: "unhide-all",
                      label: t("hiddenEvents.unhideAll.action"),
                      icon: { ios: "eye", android: "visibility" },
                      onPress: confirmUnhideAll,
                    },
                  ],
                },
              ],
            }}
          />
          <Stack.SearchBar
            autoCapitalize="none"
            hideWhenScrolling={false}
            onCancelButtonPress={() => setQuery("")}
            onChangeText={(event) => setQuery(event.nativeEvent.text)}
            onClose={() => setQuery("")}
            placeholder={t("hiddenEvents.searchPlaceholder")}
          />
        </>
      )}
      <RootPage
        surface="grouped"
        scrollsUnderHeader={!isEmpty}
        testID="hidden-events-layout-owner"
        lane="standard"
      >
        {({ laneStyle }) => (
          <>
            <ScrollView
              {...headerScrollProps(!isEmpty)}
              testID="hidden-events-responsive-content"
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                laneStyle,
                pageContentInsets(),
                styles.content,
              ]}
            >
              {failed && (
                <ErrorNotice
                  message={t("hiddenEvents.error")}
                  style={pageBlockStyle}
                />
              )}

              {isEmpty ? (
                <StatusView
                  kind="empty"
                  testID="hidden-events-empty"
                  presentation="section"
                  title={t("hiddenEvents.empty.title")}
                  caption={t("hiddenEvents.empty.caption")}
                  symbol={{ ios: "eye.slash", android: "visibility_off" }}
                />
              ) : noResults ? (
                <StatusView
                  kind="empty"
                  testID="hidden-events-no-results"
                  presentation="section"
                  title={t("hiddenEvents.noResults")}
                  announcementKey="noResults"
                  symbol={{ ios: "magnifyingglass", android: "search" }}
                />
              ) : (
                <>
                  {visibleNames.length > 0 && (
                    <ListSection
                      title={t("hiddenEvents.namedSection")}
                      testID="hidden-events-name-section"
                    >
                      {visibleNames.map((name) => (
                        <HiddenRow
                          key={`name-${name}`}
                          testID={`hidden-events-name-${name}`}
                          title={name}
                          onUnhide={() => restore([name], [])}
                        />
                      ))}
                    </ListSection>
                  )}

                  {visibleUids.length > 0 && (
                    <ListSection
                      title={t("hiddenEvents.uidSection")}
                      testID="hidden-events-uid-section"
                    >
                      {visibleUids.map((entry) => (
                        <HiddenRow
                          key={`uid-${entry.uid}`}
                          testID={`hidden-events-uid-${entry.uid}`}
                          title={entry.title}
                          subtitle={entry.when}
                          onUnhide={() => restore([], [entry.uid])}
                        />
                      ))}
                    </ListSection>
                  )}
                </>
              )}
            </ScrollView>
            {restored === null ? null : (
              <UndoBanner
                // A new restore re-mounts the banner so it is announced again.
                key={`${restored.names.join("|")}#${restored.uids.join("|")}`}
                message={t("hiddenEvents.undo.message", {
                  count: restoredCount,
                })}
                action={{ label: t("hiddenEvents.undo.action"), onPress: undo }}
                testID="hidden-events-undo"
              />
            )}
          </>
        )}
      </RootPage>
    </>
  )
}

function HiddenRow({
  title,
  subtitle,
  testID,
  onUnhide,
}: {
  title: string
  subtitle?: string | undefined
  testID: string
  onUnhide: () => void
}) {
  const { t } = useTranslation()
  const unhide: SwipeAction = {
    id: "unhide",
    label: t("hiddenEvents.unhide"),
    icon: { ios: "eye", android: "visibility" },
    tone: "brand",
    onPress: onUnhide,
  }
  return (
    <SwipeableRow testID={`${testID}-swipe`} trailingActions={[unhide]}>
      <RowContextMenu
        testID={`${testID}-menu`}
        action={unhide}
        accessibilityLabel={t("hiddenEvents.unhideLabel", { title })}
      >
        <ListRow label={title} subtitle={subtitle} testID={testID} />
      </RowContextMenu>
    </SwipeableRow>
  )
}

/**
 * The iOS long-press context menu over a row. Android lists have no long-press
 * menu in Material 3; the swipe action and the row's custom accessibility
 * action carry the same command there.
 */
function RowContextMenu({
  action,
  accessibilityLabel,
  testID,
  children,
}: {
  action: SwipeAction
  accessibilityLabel: string
  testID: string
  children: ReactNode
}) {
  if (Platform.OS !== "ios") return children
  return (
    <FullWidthMenuView
      shouldOpenOnLongPress
      style={styles.menu}
      testID={testID}
      actions={[
        { id: action.id, title: accessibilityLabel, image: action.icon.ios },
      ]}
      onPressAction={() => action.onPress()}
    >
      {children}
    </FullWidthMenuView>
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    // Room for the floating undo banner over the last row.
    paddingBottom: Layout.fabClearance,
  },
  menu: {
    width: "100%",
  },
})
