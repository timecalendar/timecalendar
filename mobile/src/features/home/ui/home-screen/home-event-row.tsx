import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { useListPalette } from "@/components/chrome"
import {
  EventAccentBar,
  EventRowRadiusContext,
  EventRowSurface,
  Icon,
  joinRowName,
  ListCell,
  ThemedText,
  useEventSurfaceAppearance,
} from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  displayEventTitle,
  eventKey,
  formatClockTime,
  formatTimeRange,
} from "@/features/calendar/data"
import {
  type ChecklistProgress,
  ChecklistProgressIndicator,
  type ChecklistProgressMap,
} from "@/features/event-checklists"
import {
  type AgendaFocus,
  formatFocusDuration,
  formatHomeShortDay,
  lastSpannedDay,
} from "@/features/home/data"
import { homeEventOpenLabel } from "@/features/home/ui/event-accessibility"
import {
  IconSize,
  ListGeometry,
  MinTouchTarget,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import { AGENDA_COLUMN_GAP, type AgendaColumns } from "./agenda-columns"
import {
  type HomeEventCommands,
  HomeEventMenu,
  useHomeEventMenuTrigger,
} from "./home-event-menu"

/** What every event row of Home needs, whichever section lists it. */
export type HomeAgendaContext = {
  now: Date
  examIds: ReadonlySet<string>
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
}

export type HomeEventRowProps = {
  event: CalendarEvent
  agenda: HomeAgendaContext
  /** The event running now or next to start, with its countdown. */
  focus?: AgendaFocus | undefined
  /** A finished event, one step quieter. */
  past?: boolean
  /**
   * `allDay` writes "All day" in place of the hours. `spanning` is for today's
   * own all-day events: no hours, it says until when the event lasts.
   */
  lane?: "timed" | "allDay" | "spanning"
}

/**
 * One event of Home, a row of a grouped card like the exams and tasks below it:
 * its hours, the bar of its course, then its title and place. The class running
 * now takes the color of its course and its bar fills up. Tap opens the event,
 * a long press its menu.
 */
export function HomeEventRow({
  event,
  agenda,
  focus,
  past = false,
  lane = "timed",
}: HomeEventRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { menuRef, androidMenuMounted, onLongPress } = useHomeEventMenuTrigger()
  const { commands, locale, displayZone, uses24HourClock } = agenda
  const layout = rowLayout(agenda.columns, lane === "spanning")
  const id = eventKey(event.identity)
  const exam = agenda.examIds.has(event.id)
  const progress = agenda.checklistProgress.get(id)
  const live = focus?.kind === "live" ? focus : undefined
  const spanning = lane === "spanning"
  const allDay = event.allDay || lane !== "timed"
  const note = useRowNote({ event, agenda, focus, spanning })
  const ios = Platform.OS === "ios"

  const time = allDay
    ? t("home.agenda.allDay")
    : formatTimeRange(
        event.startsAt,
        event.endsAt,
        locale,
        displayZone,
        uses24HourClock,
      )
  const openLabel = homeEventOpenLabel(t, event, time, progress)
  const label = joinRowName([
    exam ? `${t("home.agenda.exam")}, ${openLabel}` : openLabel,
    note === time ? undefined : note,
  ])

  return (
    <ListCell
      testID={`home-event-cell-${id}`}
      leadingWidth={layout.leadingWidth}
      padded={false}
    >
      <HomeEventMenu
        event={event}
        commands={commands}
        menuRef={menuRef}
        androidMenuMounted={androidMenuMounted}
      >
        <Pressable
          testID={`home-event-${id}`}
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t("home.event.hint.details")}
          onPress={() => commands.open(event)}
          onLongPress={onLongPress}
          android_ripple={
            ios ? undefined : { color: theme.ripple, foreground: true }
          }
          style={({ pressed }) => (pressed && ios ? styles.pressed : null)}
        >
          {/* The card clips its own corners: the tint fills the row. */}
          <EventRowRadiusContext.Provider value={0}>
            <EventRowSurface
              testID={`home-event-surface-${id}`}
              eventColor={event.color}
              tinted={live !== undefined}
              style={spanning ? [styles.row, styles.oneLine] : styles.row}
            >
              {layout.hours === "column" ? (
                <RowHours event={event} agenda={agenda} allDay={allDay} />
              ) : null}
              <EventAccentBar
                progress={live?.elapsed}
                muted={event.canceled || past}
                testID={`home-event-bar-${id}`}
              />
              <RowText
                event={event}
                exam={exam}
                past={past}
                progress={progress}
                note={note}
                countdown={focus !== undefined}
                hours={
                  layout.hours === "above" ? (
                    <RowHours event={event} agenda={agenda} allDay={allDay} />
                  ) : null
                }
                noteFits={layout.noteFits}
              />
            </EventRowSurface>
          </EventRowRadiusContext.Provider>
        </Pressable>
      </HomeEventMenu>
    </ListCell>
  )
}

/** Where the hours go: a column, over the title, or nowhere on today's own row. */
function rowLayout(columns: AgendaColumns, spanning: boolean) {
  if (spanning) {
    return {
      hours: "none",
      leadingWidth: columns.barLeadingWidth,
      noteFits: columns.noteFitsWithoutTime,
    } as const
  }
  return columns.stacked
    ? ({
        hours: "above",
        leadingWidth: columns.barLeadingWidth,
        noteFits: columns.noteFits,
      } as const)
    : ({
        hours: "column",
        leadingWidth: columns.leadingWidth,
        noteFits: columns.noteFits,
      } as const)
}

/** The one thing the row adds: canceled, "19 min left", or "Until 4 Jan". */
function useRowNote({
  event,
  agenda,
  focus,
  spanning,
}: Pick<HomeEventRowProps, "event" | "agenda" | "focus"> & {
  spanning: boolean
}): string | undefined {
  const { t } = useTranslation()
  if (event.canceled) return t("home.agenda.canceled")
  if (spanning) {
    const last = lastSpannedDay(event, agenda.now, agenda.displayZone)
    return last === undefined
      ? t("home.agenda.allDay")
      : t("home.agenda.until", {
          day: formatHomeShortDay(last, agenda.locale, agenda.displayZone),
        })
  }
  if (focus === undefined) return undefined
  return focus.kind === "live"
    ? t("home.focus.now", { duration: formatFocusDuration(focus.minutesLeft) })
    : t("home.focus.next", {
        duration: formatFocusDuration(focus.minutesUntil),
      })
}

function useRowColors() {
  const palette = useListPalette()
  const tint = useEventSurfaceAppearance()
  return {
    text: tint?.foreground ?? palette.text,
    secondary: tint?.secondaryForeground ?? palette.textSecondary,
  }
}

/** The start over the end. With large text, the two on a line over the title. */
function RowHours({
  event,
  agenda: { columns, locale, displayZone, uses24HourClock },
  allDay,
}: {
  event: CalendarEvent
  agenda: HomeAgendaContext
  allDay: boolean
}) {
  const { t } = useTranslation()
  const colors = useRowColors()
  const clock = (date: Date) =>
    formatClockTime(date, locale, displayZone, uses24HourClock)
  return (
    <View
      style={columns.stacked ? styles.hoursLine : { width: columns.timeWidth }}
    >
      {allDay ? (
        <ThemedText
          type="footnote"
          numberOfLines={1}
          style={{ color: colors.secondary }}
        >
          {t("home.agenda.allDay")}
        </ThemedText>
      ) : (
        <>
          <ThemedText
            type="label"
            numberOfLines={1}
            style={[styles.tabular, { color: colors.text }]}
          >
            {clock(event.startsAt)}
          </ThemedText>
          <ThemedText
            type="footnote"
            numberOfLines={1}
            style={[styles.tabular, { color: colors.secondary }]}
          >
            {clock(event.endsAt)}
          </ThemedText>
        </>
      )}
    </View>
  )
}

function RowText({
  event,
  exam,
  past,
  progress,
  note,
  countdown,
  hours,
  noteFits,
}: {
  event: CalendarEvent
  exam: boolean
  past: boolean
  progress: ChecklistProgress | undefined
  note: string | undefined
  /** The note is the time left or to wait: it takes the color of the title. */
  countdown: boolean
  hours: ReactNode
  noteFits: boolean
}) {
  const { t } = useTranslation()
  const colors = useRowColors()
  const place =
    event.location !== undefined && event.location.length > 0
      ? event.location
      : undefined
  const id = eventKey(event.identity)
  const noteText =
    note === undefined ? null : (
      <ThemedText
        testID={`home-event-note-${id}`}
        type="footnote"
        style={[
          styles.tabular,
          { color: countdown ? colors.text : colors.secondary },
        ]}
      >
        {note}
      </ThemedText>
    )
  return (
    <>
      <View testID={`home-event-text-${id}`} style={styles.text}>
        {hours}
        <View style={styles.titleLine}>
          {exam ? (
            <Icon
              ios="graduationcap.fill"
              android="school"
              size={IconSize.small}
              color={colors.text}
              scaling="fixed"
              testID={`home-event-exam-icon-${id}`}
            />
          ) : null}
          <ThemedText
            type="label"
            style={[
              styles.title,
              { color: past ? colors.secondary : colors.text },
              event.canceled ? styles.canceled : null,
            ]}
          >
            {displayEventTitle(event.title, t("calendar.event.noTitle"))}
          </ThemedText>
        </View>
        {place === undefined ? null : (
          <ThemedText type="footnote" style={{ color: colors.secondary }}>
            {place}
          </ThemedText>
        )}
        {noteFits ? null : noteText}
      </View>
      {noteFits ? noteText : null}
      <ChecklistProgressIndicator progress={progress} variant="compact" />
    </>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    minHeight: MinTouchTarget,
    gap: AGENDA_COLUMN_GAP,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingVertical: Spacing.twoHalf,
  },
  oneLine: { alignItems: "center" },
  pressed: { opacity: StateOpacity.pressed },
  hoursLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: Spacing.two,
  },
  text: { flex: 1, gap: Spacing.half },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
  title: { flexShrink: 1 },
  canceled: { textDecorationLine: "line-through" },
  tabular: { fontVariant: ["tabular-nums"] },
})
