import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { Icon, ListSection, ThemedText } from "@/design"
import { type CalendarEvent, eventKey } from "@/features/calendar/data"
import {
  type AgendaFocus,
  NEXT_DAY_PREVIEW_MAX,
  type NextActiveDay,
  nextDayPreview,
} from "@/features/home/data"
import {
  IconSize,
  MinTouchTarget,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import { type HomeAgendaContext, HomeEventRow } from "./home-event-row"
import { HomeSectionHeader } from "./home-section"
import { nextDayLabels } from "./next-day-labels"

/** What spans the whole of today (a holiday, a trip): one slim card. */
export function HomeAllDay({
  events,
  agenda,
}: {
  events: readonly CalendarEvent[]
  agenda: HomeAgendaContext
}) {
  if (events.length === 0) return null
  return (
    <ListSection testID="home-all-day" style={styles.allDay}>
      {events.map((event) => (
        <HomeEventRow
          key={eventKey(event.identity)}
          event={event}
          agenda={agenda}
          lane="spanning"
        />
      ))}
    </ListSection>
  )
}

/** Today while classes remain: the one running or next, then all the others. */
export function HomeToday({
  remaining,
  finished,
  focus,
  agenda,
  onOpenDay,
}: {
  remaining: readonly CalendarEvent[]
  finished: readonly CalendarEvent[]
  focus: AgendaFocus | undefined
  agenda: HomeAgendaContext
  onOpenDay: (day: Date) => void
}) {
  const { t } = useTranslation()
  return (
    <View testID="home-today">
      <HomeSectionHeader
        testID="home-today-title"
        title={t("home.today.title")}
        action={{
          label: t("home.agenda.calendar"),
          accessibilityLabel: t("home.later.fullDayLabel"),
          hint: t("home.comingUp.dayHint"),
          onPress: () => onOpenDay(agenda.now),
          testID: "home-open-calendar",
        }}
      />
      <ListSection testID="home-today-list" style={styles.section}>
        {remaining.map((event) => (
          <HomeEventRow
            key={eventKey(event.identity)}
            event={event}
            agenda={agenda}
            focus={focus?.event === event ? focus : undefined}
          />
        ))}
      </ListSection>
      <HomeEarlier finished={finished} agenda={agenda} />
    </View>
  )
}

/**
 * Once the classes of today are done, or on a day without any: what is left of
 * the evening, then the next day that holds something.
 */
export function HomeAfterToday({
  remainingPersonal,
  finished,
  nextDay,
  agenda,
  onOpenDay,
}: {
  remainingPersonal: readonly CalendarEvent[]
  finished: readonly CalendarEvent[]
  nextDay: NextActiveDay | undefined
  agenda: HomeAgendaContext
  onOpenDay: (day: Date) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      {remainingPersonal.length === 0 ? null : (
        <View testID="home-still-today">
          <HomeSectionHeader
            testID="home-still-today-title"
            title={t("home.stage.stillToday")}
          />
          <ListSection testID="home-still-today-list" style={styles.section}>
            {remainingPersonal.map((event) => (
              <HomeEventRow
                key={eventKey(event.identity)}
                event={event}
                agenda={agenda}
              />
            ))}
          </ListSection>
        </View>
      )}
      <HomeEarlier finished={finished} agenda={agenda} />
      {nextDay === undefined ? null : (
        <HomeNextDayAgenda
          nextDay={nextDay}
          agenda={agenda}
          onOpenDay={onOpenDay}
        />
      )}
    </>
  )
}

function HomeNextDayAgenda({
  nextDay,
  agenda,
  onOpenDay,
}: {
  nextDay: NextActiveDay
  agenda: HomeAgendaContext
  onOpenDay: (day: Date) => void
}) {
  const { t } = useTranslation()
  const { now, locale, displayZone, uses24HourClock } = agenda
  const preview = nextDayPreview(nextDay, displayZone, NEXT_DAY_PREVIEW_MAX)
  const labels = nextDayLabels(
    t,
    nextDay,
    now,
    locale,
    displayZone,
    uses24HourClock,
  )
  return (
    <View testID="home-next-day-preview">
      <HomeSectionHeader
        testID="home-next-day-title"
        title={labels.title}
        action={{
          label: t("home.agenda.calendar"),
          accessibilityLabel: t("home.nextDay.openLabel", {
            day: labels.dayName,
          }),
          hint: t("home.comingUp.dayHint"),
          onPress: () => onOpenDay(nextDay.day),
          testID: "home-next-day-open",
        }}
      />
      <ListSection testID="home-next-day-list" style={styles.section}>
        {preview.allDay.map((event) => (
          <HomeEventRow
            key={eventKey(event.identity)}
            event={event}
            agenda={agenda}
            lane="allDay"
          />
        ))}
        {preview.timed.map((event) => (
          <HomeEventRow
            key={eventKey(event.identity)}
            event={event}
            agenda={agenda}
          />
        ))}
      </ListSection>
      {preview.hidden === 0 ? null : (
        <ThemedText
          testID="home-next-day-more"
          type="footnote"
          tone="secondary"
          style={styles.more}
        >
          {t("home.comingUp.more", { count: preview.hidden })}
        </ThemedText>
      )}
    </View>
  )
}

/** The finished events of today, folded behind their count. */
function HomeEarlier({
  finished,
  agenda,
}: {
  finished: readonly CalendarEvent[]
  agenda: HomeAgendaContext
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const [expanded, setExpanded] = useState(false)
  const count = finished.length
  if (count === 0) return null
  const ios = Platform.OS === "ios"
  return (
    <>
      <Pressable
        testID="home-earlier"
        accessibilityRole="button"
        accessibilityLabel={t("home.agenda.earlierLabel", { count })}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((shown) => !shown)}
        android_ripple={
          ios ? undefined : { color: theme.ripple, borderless: true }
        }
        style={({ pressed }) => (pressed && ios ? styles.pressed : null)}
      >
        <View style={styles.earlier}>
          <ThemedText type="footnote" tone="secondary">
            {expanded
              ? t("home.later.hideMore")
              : t("home.agenda.earlier", { count })}
          </ThemedText>
          <Icon
            ios={expanded ? "chevron.up" : "chevron.down"}
            android={expanded ? "expand_less" : "expand_more"}
            size={IconSize.small}
            color={theme.textSecondary}
            scaling="fixed"
          />
        </View>
      </Pressable>
      {expanded ? (
        <ListSection testID="home-earlier-list" style={styles.section}>
          {finished.map((event) => (
            <HomeEventRow
              key={eventKey(event.identity)}
              event={event}
              agenda={agenda}
              past
            />
          ))}
        </ListSection>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  section: { marginBottom: 0 },
  allDay: { marginTop: Spacing.three, marginBottom: 0 },
  more: { paddingHorizontal: Spacing.one, paddingTop: Spacing.two },
  earlier: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: MinTouchTarget,
    gap: Spacing.one,
    paddingHorizontal: Spacing.one,
  },
  pressed: { opacity: StateOpacity.pressed },
})
