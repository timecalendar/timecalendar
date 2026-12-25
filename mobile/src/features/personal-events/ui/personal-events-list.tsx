import { router, Stack } from "expo-router"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, SectionList, StyleSheet, View } from "react-native"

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
  listRowPosition,
  ListRowPositionContext,
  ListSectionHeader,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
  SwipeableRow,
  type SwipeAction,
} from "@/design"
import {
  eventKey,
  formatEventDateRange,
  formatFullDay,
  formatShortDateTime,
  eventRoute,
  formatTimeRange,
  personalEventFormRoute,
  repeatText,
  resolveLocale,
} from "@/features/calendar/data"
import {
  isReadOnly,
  type PersonalEvent,
  usePersonalEvents,
} from "@/features/personal-events/data"
import { useDeleteEvent } from "@/features/personal-events/form"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { ColorDotSize, Layout, PageRhythm } from "@/theme"

import {
  matchesPersonalEventQuery,
  splitPersonalEvents,
} from "./personal-events-query"

const addIcon = { ios: "plus", android: "add" } as const

/** What the first image draws of the list: more than a phone shows. The title and
 * the end of a section count too. */
const FIRST_CELLS = 24

type EventSection = {
  key: "upcoming" | "past"
  title: string
  data: PersonalEvent[]
}

// The personal-events manager (Wave 3B): the events split into Upcoming and
// Past inset-grouped sections, a native search field, and per-row Edit /
// Delete reachable three ways — a trailing swipe, the iOS long-press context
// menu, and custom accessibility actions (SwipeableRow hands its actions to
// the row for VoiceOver / TalkBack).

export function PersonalEventsList() {
  const { t } = useTranslation()
  // The Upcoming / Past split point, read once per visit.
  const [now] = useState(() => new Date())
  const events = usePersonalEvents(now)
  const [query, setQuery] = useState("")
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
  const sections: EventSection[] = []
  if (upcoming.length > 0)
    sections.push({
      key: "upcoming",
      title: t("personalEvents.list.upcoming"),
      data: upcoming,
    })
  if (past.length > 0)
    sections.push({
      key: "past",
      title: t("personalEvents.list.past"),
      data: past,
    })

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
            const removed = await deletion.remove(event)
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
            <SectionList<PersonalEvent, EventSection>
              {...headerScrollProps(hasEvents)}
              testID="personal-events-list"
              sections={sections}
              // The stored id: a day added to it could make the key of another
              // event. The prefix is there because an old id can be any text, and
              // the list keeps "header" and "footer" for the ends of a section.
              keyExtractor={(event) => `event:${event.uid}`}
              stickySectionHeadersEnabled={false}
              initialNumToRender={FIRST_CELLS}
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
                hasEvents ? (
                  <StatusView
                    kind="empty"
                    presentation="section"
                    symbol={{ ios: "magnifyingglass", android: "search" }}
                    title={t("personalEvents.list.noResults")}
                    announcementKey="noResults"
                    testID="personal-events-no-results"
                  />
                ) : (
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
                )
              }
              renderSectionHeader={({ section }) => (
                <ListSectionHeader
                  title={section.title}
                  testID={`personal-events-${section.key}-title`}
                />
              )}
              renderSectionFooter={({ section }) => (
                <View
                  style={styles.sectionEnd}
                  testID={`personal-events-${section.key}-end`}
                />
              )}
              renderItem={({ item, index, section }) => (
                <ListRowPositionContext.Provider
                  value={listRowPosition(index, section.data.length)}
                >
                  <EventRow
                    event={item}
                    uses24HourClock={uses24HourClock}
                    onDelete={() => requestDelete(item)}
                  />
                </ListRowPositionContext.Provider>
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
  const range = formatEventDateRange(
    event.startsAt,
    event.endsAt,
    locale,
    false,
    zone,
  )
  // formatEventDateRange is 24-hour only; on a 12-hour device rebuild the
  // same shape from the clock-aware formatters.
  if (uses24HourClock !== false) return range
  const sameDay =
    formatFullDay(event.startsAt, locale, zone) ===
    formatFullDay(event.endsAt, locale, zone)
  return sameDay
    ? `${formatFullDay(event.startsAt, locale, zone)}, ${formatTimeRange(event.startsAt, event.endsAt, locale, zone, uses24HourClock)}`
    : `${formatShortDateTime(event.startsAt, locale, zone, uses24HourClock)} – ${formatShortDateTime(event.endsAt, locale, zone, uses24HourClock)}`
}

function EventRow({
  event,
  uses24HourClock,
  onDelete,
}: {
  event: PersonalEvent
  uses24HourClock: boolean | null
  onDelete: () => void
}) {
  const { t, i18n } = useTranslation()
  const range = useEventRange(event, uses24HourClock)
  const rule =
    event.series &&
    repeatText(t, resolveLocale(i18n.language), event.series.rule, {
      hasShortDays: true,
    })
  const details = [rule, event.location].filter((line) => line !== undefined)
  const row = (
    <ListRow
      testID={`personal-event-row-${eventKey(event)}`}
      label={event.title}
      subtitle={range}
      details={details}
      leading={{
        element: (
          <ColorDot
            color={event.color}
            size="large"
            testID={`personal-event-row-${eventKey(event)}-color`}
          />
        ),
        width: ColorDotSize.large,
      }}
      trailing="chevron"
      href={
        isReadOnly(event) ? eventRoute(event) : personalEventFormRoute(event)
      }
      // The label is exactly the title: the shared Maestro flow matches the
      // row by its title cross-platform, and the edit affordance is the hint.
      accessibilityLabel={
        event.series
          ? `${event.title}, ${t("calendar.event.repeats")}`
          : event.title
      }
      hint={t(
        isReadOnly(event)
          ? "calendar.event.hint"
          : "personalEvents.list.rowHint",
      )}
    />
  )
  if (isReadOnly(event)) return row

  const edit = () => router.push(personalEventFormRoute(event))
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
    <SwipeableRow
      testID={`personal-event-swipe-${eventKey(event)}`}
      trailingActions={actions}
      resetKey={event.uid}
    >
      <RowContextMenu
        testID={`personal-event-menu-${eventKey(event)}`}
        actions={actions}
      >
        {row}
      </RowContextMenu>
    </SwipeableRow>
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
  // The gap that ListSection leaves after its card.
  sectionEnd: { height: PageRhythm.sectionGap },
  fabClearance: { paddingBottom: Layout.fabClearance },
  menu: { width: "100%" },
})
