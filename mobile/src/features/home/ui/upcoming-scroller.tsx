import { useTranslation } from "react-i18next"
import { FlatList, StyleSheet } from "react-native"

import { EventSurface, EventSurfaceText } from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  displayEventTitle,
  formatTimeRange,
} from "@/features/calendar/data"
import {
  type ChecklistProgress,
  ChecklistProgressIndicator,
  type ChecklistProgressMap,
} from "@/features/event-checklists"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Spacing } from "@/theme"

import { homeEventOpenLabel } from "./event-accessibility"
import {
  type HomeEventCommands,
  HomeEventMenu,
  useHomeEventMenuTrigger,
} from "./home-screen/home-event-menu"

// A few events per day, so a core horizontal FlatList suffices (no FlashList —
// R-2, same reasoning as the agenda's SectionList).

const CARD_WIDTH = 200
const CARD_GAP = Spacing.two
// One card per snap stop: each settles with its leading edge on the lane inset,
// the App Store shelf feel, instead of a free-scrolling strip.
const SNAP_INTERVAL = CARD_WIDTH + CARD_GAP

export function UpcomingScroller({
  contentInset = 0,
  events,
  checklistProgress,
  locale,
  displayZone,
  commands,
}: {
  contentInset?: number
  events: CalendarEvent[]
  checklistProgress: ChecklistProgressMap
  locale: AppLocale
  displayZone: string
  commands: HomeEventCommands
}) {
  const uses24HourClock = useUses24HourClock()
  if (events.length === 0) return null

  return (
    <FlatList
      testID="upcoming-scroller"
      horizontal
      data={events}
      keyExtractor={(event) => `${event.identity.source}:${event.identity.uid}`}
      showsHorizontalScrollIndicator={false}
      snapToInterval={SNAP_INTERVAL}
      snapToAlignment="start"
      decelerationRate="fast"
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: contentInset },
      ]}
      renderItem={({ item: event }) => (
        <UpcomingCard
          event={event}
          progress={checklistProgress.get(event.id)}
          locale={locale}
          zone={displayZone}
          uses24HourClock={uses24HourClock}
          commands={commands}
        />
      )}
    />
  )
}

function UpcomingCard({
  event,
  progress,
  locale,
  zone,
  uses24HourClock,
  commands,
}: {
  event: CalendarEvent
  progress: ChecklistProgress | undefined
  locale: AppLocale
  zone: string
  uses24HourClock: boolean | null
  commands: HomeEventCommands
}) {
  const { t } = useTranslation()
  const { menuRef, onLongPress } = useHomeEventMenuTrigger()
  const time = event.allDay
    ? t("home.today.allDay")
    : formatTimeRange(
        event.startsAt,
        event.endsAt,
        locale,
        zone,
        uses24HourClock,
      )
  const location = event.location ?? ""

  return (
    <HomeEventMenu
      event={event}
      commands={commands}
      menuRef={menuRef}
      style={styles.card}
    >
      <EventSurface
        eventColor={event.color}
        testID={`upcoming-card-${event.id}`}
        accessibilityLabel={homeEventOpenLabel(t, event, time, progress)}
        // Every Home event opens Event Details, personal ones included
        // (Edit lives there), so one hint fits both kinds (G3-Mi5).
        accessibilityHint={t("home.event.hint.details")}
        onPress={() => commands.open(event)}
        onLongPress={onLongPress}
        style={styles.card}
      >
        <EventSurfaceText type="label" numberOfLines={2}>
          {displayEventTitle(event.title, t("calendar.event.noTitle"))}
        </EventSurfaceText>
        <EventSurfaceText type="callout" numberOfLines={2}>
          {time}
        </EventSurfaceText>
        {location.length > 0 && (
          <EventSurfaceText type="callout" numberOfLines={1}>
            {location}
          </EventSurfaceText>
        )}
        <ChecklistProgressIndicator progress={progress} />
      </EventSurface>
    </HomeEventMenu>
  )
}

const styles = StyleSheet.create({
  content: {
    alignItems: "flex-start",
    gap: CARD_GAP,
    paddingVertical: Spacing.one,
  },
  card: { width: CARD_WIDTH },
})
