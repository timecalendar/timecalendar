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
  ListSectionFooter,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
  SwipeableRow,
  type SwipeAction,
  UndoBanner,
} from "@/design"
import {
  displayEventTitle,
  formatEventDateRange,
  resolveLocale,
  useSyncedEvents,
} from "@/features/calendar/data"
import type { MarkUndo, ShowAgain } from "@/features/class-marks/data"
import { useHideActions, useMarkBook } from "@/features/hidden-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Layout } from "@/theme"

import { matchesHiddenQuery, UNDO_TIMEOUT_MS } from "./hidden-events-query"

// A class hidden with its whole subject has no surface of its own, so it is shown again
// from here. So is a class that the school took away: it hides nothing any more, and is
// listed as it was when the student hid it.
//
// Un-hiding is a swipe (or the iOS long-press menu, or a row accessibility
// action) and is reversible: a floating glass banner offers Undo for a few
// seconds, which takes back that action and nothing else.

interface Row {
  key: string
  testID: string
  title: string
  when?: string | undefined
  /** What the student shows again with this row. */
  shows: ShowAgain
}

interface Section {
  id: string
  title: string
  rows: Row[]
}

/** What one un-hide showed again, and what takes it back. */
interface Restored {
  count: number
  edits: MarkUndo
}

// A saved class does not say it, but a whole day is stored from midnight to midnight.
const isMidnight = (instant: string | null | undefined) =>
  /T00:00(?::00(?:\.0+)?)?Z$/u.test(instant ?? "")

const everything = (rows: readonly Row[]): ShowAgain => ({
  subjects: rows.flatMap(({ shows }) => shows.subjects ?? []),
  classes: rows.flatMap(({ shows }) => shows.classes ?? []),
  lost: rows.flatMap(({ shows }) => shows.lost ?? []),
})

export function HiddenEventsScreen() {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const { hiddenSubjects, hiddenClasses, lostHides } = useMarkBook()
  const { showAgain, undo: takeBack, failed } = useHideActions()
  const syncedEvents = useSyncedEvents()
  const [query, setQuery] = useState("")
  const [restored, setRestored] = useState<Restored | null>(null)

  // The banner is transient: it leaves on its own after a few seconds.
  useEffect(() => {
    if (restored === null) return
    const timer = setTimeout(() => setRestored(null), UNDO_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [restored])

  // The date tells hidden occurrences of one recurring class apart; an all-day event
  // shows the date alone instead of a meaningless midnight range.
  const describeWhen = (startsAt: Date, endsAt: Date, allDay: boolean) =>
    formatEventDateRange(
      startsAt,
      endsAt,
      locale,
      allDay,
      displayZone,
      uses24HourClock,
    )
  const titleOf = (title: string | null | undefined) =>
    displayEventTitle(title?.trim() || undefined, t("calendar.event.noTitle"))

  const eventsById = new Map(syncedEvents.map((event) => [event.id, event]))
  const classRows = hiddenClasses.flatMap((hidden): Row[] => {
    const uid = hidden.uid.trim()
    const event = eventsById.get(uid)
    if (event === undefined) return []
    return [
      {
        key: uid,
        testID: `hidden-events-uid-${uid}`,
        title: titleOf(event.title),
        when: describeWhen(event.startsAt, event.endsAt, event.allDay),
        shows: { classes: [uid] },
      },
    ]
  })
  const lostRows = lostHides.flatMap(({ key, savedClass }): Row[] => {
    if (savedClass === null) return []
    const startsAt = new Date(savedClass.start ?? "")
    const endsAt = new Date(savedClass.end ?? "")
    const isDated = ![startsAt, endsAt].some((date) => isNaN(date.getTime()))
    return [
      {
        key,
        testID: `hidden-events-lost-${savedClass.uid ?? key}`,
        title: titleOf(savedClass.title),
        when: isDated
          ? describeWhen(
              startsAt,
              endsAt,
              isMidnight(savedClass.start) && isMidnight(savedClass.end),
            )
          : undefined,
        shows: { lost: [key] },
      },
    ]
  })
  // Only an id is known of these: one row says how many there are.
  const nameless = lostHides.filter(({ savedClass }) => savedClass === null)
  if (nameless.length > 0)
    lostRows.push({
      key: "nameless",
      testID: "hidden-events-lost-nameless",
      title: t("hiddenEvents.nameless", { count: nameless.length }),
      shows: { lost: nameless.map(({ key }) => key) },
    })

  const sections: Section[] = [
    {
      id: "name",
      title: t("hiddenEvents.namedSection"),
      rows: hiddenSubjects.map(({ key, title }) => ({
        key,
        testID: `hidden-events-name-${title}`,
        title,
        shows: { subjects: [key] },
      })),
    },
    { id: "uid", title: t("hiddenEvents.uidSection"), rows: classRows },
    { id: "lost", title: t("hiddenEvents.lostSection"), rows: lostRows },
  ]
  const allRows = sections.flatMap(({ rows }) => rows)

  const isEmpty = allRows.length === 0
  // With nothing hidden the SearchBar unmounts, and its field comes back empty
  // and closed when a row reappears (an Undo after "Un-hide all"): drop the
  // query with it, or the list would still be filtered by text no one sees.
  if (isEmpty && query !== "") setQuery("")
  const visibleSections = sections
    .map((section) => ({
      ...section,
      rows: section.rows.filter(({ title, when }) =>
        matchesHiddenQuery(when === undefined ? [title] : [title, when], query),
      ),
    }))
    .filter(({ rows }) => rows.length > 0)
  const noResults = !isEmpty && visibleSections.length === 0

  const restore = (rows: readonly Row[]) => {
    const what = everything(rows)
    const edits = showAgain(what)
    if (edits === undefined) {
      haptics.error()
      return
    }
    haptics.success()
    setRestored({ count: Object.values(what).flat().length, edits })
  }

  const undo = () => {
    if (restored === null) return
    haptics.selection()
    takeBack(restored.edits)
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
          onPress: () => restore(allRows),
        },
      ],
      Platform.OS === "android" ? { cancelable: true } : undefined,
    )
  }

  return (
    <>
      <Stack.Screen options={{ title: t("hiddenEvents.title") }} />
      {isEmpty ? null : (
        <>
          <HeaderToolbar
            besideSearch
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
                  {visibleSections.map(({ id, title, rows }) => (
                    <ListSection
                      key={id}
                      title={title}
                      testID={`hidden-events-${id}-section`}
                    >
                      {rows.map((row) => (
                        <HiddenRow
                          key={row.key}
                          testID={row.testID}
                          title={row.title}
                          subtitle={row.when}
                          onUnhide={() => restore([row])}
                        />
                      ))}
                    </ListSection>
                  ))}
                  <ListSectionFooter
                    text={t("hiddenEvents.alertsNote")}
                    testID="hidden-events-alerts-note"
                  />
                </>
              )}
            </ScrollView>
            {restored === null ? null : (
              <UndoBanner
                // A new restore re-mounts the banner so it is announced again.
                key={JSON.stringify(restored.edits)}
                message={t("hiddenEvents.undo.message", {
                  count: restored.count,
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
