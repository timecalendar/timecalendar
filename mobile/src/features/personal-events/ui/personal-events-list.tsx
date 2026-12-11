import { router, Stack } from "expo-router"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, SectionList, StyleSheet } from "react-native"

import {
  FloatingAction,
  FullWidthMenuView,
  useHeaderActions,
} from "@/components/chrome"
import {
  ColorDot,
  ErrorNotice,
  haptics,
  headerScrollProps,
  ListRow,
  type ListRowPosition,
  ListRowPositionContext,
  listRowPosition,
  ListSectionHeader,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
  SwipeableRow,
  type SwipeAction,
} from "@/design"
import {
  dayKey,
  formatEventDateRange,
  formatFullDay,
  formatShortDateTime,
  formatTimeRange,
  personalEventFormRoute,
  resolveLocale,
} from "@/features/calendar/data"
import {
  type PersonalEvent,
  usePersonalEvents,
} from "@/features/personal-events/data"
import { useDeleteEvent } from "@/features/personal-events/form"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { ColorDotSize, Layout } from "@/theme"

import {
  matchesPersonalEventQuery,
  splitPersonalEvents,
} from "./personal-events-query"

const addIcon = { ios: "plus", android: "add" } as const

interface PersonalEventSection {
  key: "upcoming" | "past"
  title: string
  testID: string
  data: readonly PersonalEvent[]
}

// The personal-events manager (Wave 3B): the events split into Upcoming and
// Past inset-grouped sections, a native search field, and per-row Edit /
// Delete reachable three ways — a trailing swipe, the iOS long-press context
// menu, and custom accessibility actions (SwipeableRow hands its actions to
// the row for VoiceOver / TalkBack).

export function PersonalEventsList() {
  const { t } = useTranslation()
  const events = usePersonalEvents()
  const [query, setQuery] = useState("")
  // The Upcoming / Past split point, read once per visit.
  const [now] = useState(() => new Date())
  const deletion = useDeleteEvent()
  const hasEvents = events.length > 0
  const uses24HourClock = useUses24HourClock()
  const openCreate = () => router.push("/personal-event-form")
  const headerActions = useHeaderActions({
    right: [
      {
        icon: addIcon,
        accessibilityLabel: t("personalEvents.list.add"),
        testID: "personal-events-add",
        platform: "ios",
        onPress: openCreate,
      },
    ],
  })

  const { upcoming, past } = splitPersonalEvents(
    events.filter((event) => matchesPersonalEventQuery(event, query)),
    now,
  )
  const noResults = hasEvents && upcoming.length === 0 && past.length === 0

  const sections: PersonalEventSection[] = []
  if (upcoming.length > 0) {
    sections.push({
      key: "upcoming",
      title: t("personalEvents.list.upcoming"),
      testID: "personal-events-upcoming",
      data: upcoming,
    })
  }
  if (past.length > 0) {
    sections.push({
      key: "past",
      title: t("personalEvents.list.past"),
      testID: "personal-events-past",
      data: past,
    })
  }

  const requestDelete = (event: PersonalEvent) => {
    haptics.warning()
    Alert.alert(
      t("personalEvents.form.deleteConfirmation.title"),
      t("personalEvents.form.deleteConfirmation.message"),
      [
        {
          text: t("personalEvents.form.deleteConfirmation.cancel"),
          style: "cancel",
        },
        {
          text: t("personalEvents.form.deleteConfirmation.confirm"),
          style: "destructive",
          onPress: async () => {
            const removed = await deletion.remove(event.uid)
            if (removed) haptics.success()
            else haptics.error()
          },
        },
      ],
      Platform.OS === "android" ? { cancelable: true } : undefined,
    )
  }

  return (
    <>
      <Stack.Screen
        options={{ title: t("personalEvents.list.title"), ...headerActions }}
      />
      {hasEvents ? (
        <Stack.SearchBar
          autoCapitalize="none"
          hideWhenScrolling={false}
          onCancelButtonPress={() => setQuery("")}
          onChangeText={(event) => setQuery(event.nativeEvent.text)}
          onClose={() => setQuery("")}
          placeholder={t("personalEvents.list.searchPlaceholder")}
        />
      ) : null}
      <RootPage
        surface="grouped"
        scrollsUnderHeader={hasEvents}
        testID="personal-events-responsive-owner"
        lane="standard"
      >
        {(layout) => (
          <>
            <SectionList<PersonalEvent, PersonalEventSection>
              {...headerScrollProps(hasEvents)}
              testID="personal-events-list"
              sections={sections}
              keyExtractor={(event) => event.uid}
              stickySectionHeadersEnabled={false}
              initialNumToRender={15}
              windowSize={9}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                layout.laneStyle,
                pageContentInsets(),
                styles.grow,
                Platform.OS === "android" && styles.fabClearance,
              ]}
              ListHeaderComponent={
                deletion.failed ? (
                  <ErrorNotice
                    message={t("personalEvents.list.deleteFailed")}
                    style={pageBlockStyle}
                    testID="personal-events-delete-error"
                  />
                ) : undefined
              }
              ListEmptyComponent={
                !hasEvents ? (
                  <StatusView
                    kind="empty"
                    presentation="section"
                    symbol={{ ios: "calendar.badge.plus", android: "event" }}
                    title={t("personalEvents.list.empty")}
                    caption={t("personalEvents.list.emptyCaption")}
                    action={{
                      label: t("personalEvents.list.emptyAction"),
                      onPress: openCreate,
                      testID: "personal-events-empty-add",
                    }}
                    testID="personal-events-empty"
                  />
                ) : noResults ? (
                  <StatusView
                    kind="empty"
                    presentation="section"
                    symbol={{ ios: "magnifyingglass", android: "search" }}
                    title={t("personalEvents.list.noResults")}
                    announcementKey="noResults"
                    testID="personal-events-no-results"
                  />
                ) : undefined
              }
              renderSectionHeader={({ section }) => (
                <ListSectionHeader
                  separated={section !== sections[0]}
                  title={section.title}
                  testID={section.testID}
                />
              )}
              renderItem={({ item, index, section }) => (
                <EventRow
                  event={item}
                  position={listRowPosition(index, section.data.length)}
                  uses24HourClock={uses24HourClock}
                  onDelete={() => requestDelete(item)}
                />
              )}
            />
            <FloatingAction
              icon={addIcon}
              label={t("personalEvents.list.add")}
              testID="personal-events-add"
              onPress={openCreate}
            />
          </>
        )}
      </RootPage>
    </>
  )
}

/**
 * One date, then the time range ("Tuesday, January 1st, 2030, 14:00 – 15:00")
 * instead of repeating the day on both ends; a multi-day event keeps both
 * dates. The times follow the device's 12/24-hour preference.
 */
function useEventRange(event: PersonalEvent, uses24HourClock: boolean | null) {
  const { i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const zone = useDisplayZone()
  if (uses24HourClock !== false) {
    return formatEventDateRange(
      event.startsAt,
      event.endsAt,
      locale,
      false,
      zone,
    )
  }
  const sameDay = dayKey(event.startsAt, zone) === dayKey(event.endsAt, zone)
  return sameDay
    ? `${formatFullDay(event.startsAt, locale, zone)}, ${formatTimeRange(event.startsAt, event.endsAt, locale, zone, uses24HourClock)}`
    : `${formatShortDateTime(event.startsAt, locale, zone, uses24HourClock)} – ${formatShortDateTime(event.endsAt, locale, zone, uses24HourClock)}`
}

function EventRow({
  event,
  position,
  uses24HourClock,
  onDelete,
}: {
  event: PersonalEvent
  position: ListRowPosition
  uses24HourClock: boolean | null
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const range = useEventRange(event, uses24HourClock)
  const edit = () => router.push(personalEventFormRoute(event.uid))
  const actions: SwipeAction[] = [
    {
      id: "edit",
      label: t("personalEvents.list.edit"),
      icon: { ios: "pencil", android: "edit" },
      tone: "neutral",
      onPress: edit,
    },
    {
      id: "delete",
      label: t("personalEvents.list.delete"),
      icon: { ios: "trash", android: "delete" },
      tone: "destructive",
      onPress: onDelete,
    },
  ]

  return (
    <ListRowPositionContext.Provider value={position}>
      <SwipeableRow
        testID={`personal-event-swipe-${event.uid}`}
        trailingActions={actions}
        resetKey={event.uid}
      >
        <RowContextMenu
          testID={`personal-event-menu-${event.uid}`}
          actions={actions}
        >
          <ListRow
            testID={`personal-event-row-${event.uid}`}
            label={event.title}
            subtitle={range}
            details={
              event.location !== undefined ? [event.location] : undefined
            }
            leading={{
              element: (
                <ColorDot
                  color={event.color}
                  size="large"
                  testID={`personal-event-row-${event.uid}-color`}
                />
              ),
              width: ColorDotSize.large,
            }}
            trailing="chevron"
            href={personalEventFormRoute(event.uid)}
            // The label is exactly the title: the shared Maestro flow matches the
            // row by its title cross-platform, and the edit affordance is the hint.
            accessibilityLabel={event.title}
            hint={t("personalEvents.list.rowHint")}
          />
        </RowContextMenu>
      </SwipeableRow>
    </ListRowPositionContext.Provider>
  )
}

/**
 * The iOS long-press context menu over a row (UIContextMenu via SwiftUI). On
 * Android, a list row has no long-press menu in Material 3: the swipe actions
 * and the row's custom accessibility actions carry the same commands.
 */
function RowContextMenu({
  actions,
  testID,
  children,
}: {
  actions: readonly SwipeAction[]
  testID: string
  children: ReactNode
}) {
  if (Platform.OS !== "ios") return children
  return (
    <FullWidthMenuView
      shouldOpenOnLongPress
      style={styles.menu}
      testID={testID}
      actions={actions.map((action) => ({
        id: action.id,
        title: action.label,
        image: action.icon.ios,
        ...(action.tone === "destructive"
          ? { attributes: { destructive: true } }
          : {}),
      }))}
      onPressAction={({ nativeEvent }) =>
        actions.find((action) => action.id === nativeEvent.event)?.onPress()
      }
    >
      {children}
    </FullWidthMenuView>
  )
}

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  fabClearance: { paddingBottom: Layout.fabClearance },
  menu: { width: "100%" },
})
