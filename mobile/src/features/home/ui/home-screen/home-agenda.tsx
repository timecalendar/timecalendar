import { Fragment, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  EVENT_ACCENT_BAR_WIDTH,
  ListPlainContext,
  ListRow,
  Separator,
  ThemedText,
} from "@/design"
import { type CalendarEvent, formatClockTime } from "@/features/calendar/data"
import type { ChecklistProgressMap } from "@/features/event-checklists"
import {
  type AgendaFocus,
  formatGapDuration,
  freeGaps,
} from "@/features/home/data"
import { ListGeometry, Spacing } from "@/theme"

import {
  AGENDA_COLUMN_GAP,
  ALL_DAY,
  type AgendaColumns,
  timedRowTime,
} from "./agenda-columns"
import { HomeAgendaRow } from "./home-agenda-row"
import type { HomeEventCommands } from "./home-event-menu"
import { homeCanvasBleed, HomeSectionHeader } from "./home-section"

// Progressive disclosure: show up to 2 upcoming events after the Focal Stage
// so even a 6-class day stays calm and scannable; remaining events expand
// inline on tap or open in full Calendar.
const LATER_PREVIEW_MAX = 2

export type HomeLaterTodayProps = {
  finished: readonly CalendarEvent[]
  /** Remaining events EXCLUDING the event currently on the Focal Stage. */
  later: readonly CalendarEvent[]
  /** The event on the Focal Stage, used to compute gaps and last-class copy. */
  focus: AgendaFocus | undefined
  dayEnd: Date | undefined
  examIds: ReadonlySet<string>
  now: Date
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenToday: () => void
}

// Progressive-disclosure "Later today" strip on the open canvas. Refuses to
// turn Home into a full chronological wall: caps at 2 upcoming rows with an
// inline toggle for the rest, and keeps finished classes tucked quietly below.
export function HomeLaterToday({
  finished,
  later,
  focus,
  dayEnd,
  examIds,
  now,
  checklistProgress,
  commands,
  columns,
  locale,
  displayZone,
  uses24HourClock,
  onOpenToday,
}: HomeLaterTodayProps) {
  const { t } = useTranslation()
  const [showAllLater, setShowAllLater] = useState(false)
  const [showEarlier, setShowEarlier] = useState(false)

  const timed = timedRowTime(locale, displayZone, uses24HourClock)
  const clock = (date: Date) =>
    formatClockTime(date, locale, displayZone, uses24HourClock)

  // Light day: the focal class is the last one today and nothing came before.
  if (later.length === 0 && finished.length === 0) {
    if (focus === undefined) return null
    return (
      <ThemedText
        testID="home-last-class"
        type="footnote"
        tone="secondary"
        style={styles.lastClass}
      >
        {t("home.stage.lastClass", { time: clock(focus.event.endsAt) })}
      </ThemedText>
    )
  }

  const hasOverflow = later.length > LATER_PREVIEW_MAX
  const visibleLater =
    hasOverflow && !showAllLater ? later.slice(0, LATER_PREVIEW_MAX) : later
  const hiddenCount = later.length - visibleLater.length
  const gapSource =
    focus === undefined ? visibleLater : [focus.event, ...visibleLater]
  const gaps = freeGaps(gapSource, now)

  const expandLabel =
    dayEnd === undefined
      ? t("home.later.showMore", { count: hiddenCount })
      : t("home.later.showMoreEnds", {
          count: hiddenCount,
          time: clock(dayEnd),
        })

  return (
    <View testID="home-later-today" style={homeCanvasBleed}>
      {later.length > 0 ? (
        <>
          <HomeSectionHeader
            testID="home-later-title"
            title={t("home.later.title")}
            action={{
              label: t("home.later.fullDay"),
              accessibilityLabel: t("home.later.fullDayLabel"),
              hint: t("home.comingUp.dayHint"),
              onPress: onOpenToday,
              testID: "home-later-full-day",
            }}
          />
          {visibleLater.map((event, index) => {
            const gap = gaps.get(event.id)
            return (
              <Fragment key={event.id}>
                {index > 0 ? <Separator inset="leading" /> : null}
                {gap === undefined ? null : (
                  <FreeGapCaption
                    eventId={event.id}
                    minutes={gap}
                    columns={columns}
                  />
                )}
                <HomeAgendaRow
                  event={event}
                  time={timed}
                  columns={columns}
                  exam={examIds.has(event.id)}
                  progress={checklistProgress.get(event.id)}
                  commands={commands}
                />
              </Fragment>
            )
          })}
          {hasOverflow ? (
            <ListPlainContext.Provider value>
              <Separator inset="leading" />
              <ListRow
                testID="home-later-toggle"
                label={showAllLater ? t("home.later.hideMore") : expandLabel}
                expanded={showAllLater}
                onPress={() => setShowAllLater((shown) => !shown)}
              />
            </ListPlainContext.Provider>
          ) : null}
        </>
      ) : null}

      {finished.length > 0 ? (
        <HomeEarlierDisclosure
          finished={finished}
          expanded={showEarlier}
          onToggle={() => setShowEarlier((shown) => !shown)}
          examIds={examIds}
          checklistProgress={checklistProgress}
          commands={commands}
          columns={columns}
          locale={locale}
          displayZone={displayZone}
          uses24HourClock={uses24HourClock}
          withTopSeparator={later.length > 0}
        />
      ) : null}
    </View>
  )
}

export type HomeAllDayStripProps = {
  events: readonly CalendarEvent[]
  examIds: ReadonlySet<string>
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
}

// Unboxed all-day event rows directly above the Focal Stage.
export function HomeAllDayStrip({
  events,
  examIds,
  checklistProgress,
  commands,
  columns,
}: HomeAllDayStripProps) {
  if (events.length === 0) return null
  return (
    <View testID="home-all-day" style={[homeCanvasBleed, styles.allDayStrip]}>
      {events.map((event) => (
        <HomeAgendaRow
          key={event.id}
          event={event}
          time={ALL_DAY}
          columns={columns}
          exam={examIds.has(event.id)}
          progress={checklistProgress.get(event.id)}
          commands={commands}
        />
      ))}
    </View>
  )
}

export type HomeStillTodayStripProps = {
  events: readonly CalendarEvent[]
  examIds: ReadonlySet<string>
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
}

// Evening personal events remaining tonight: rendered cleanly above the
// next-day Focal Stage so they are never mistaken for tomorrow's schedule.
export function HomeStillTodayStrip({
  events,
  examIds,
  checklistProgress,
  commands,
  columns,
  locale,
  displayZone,
  uses24HourClock,
}: HomeStillTodayStripProps) {
  const { t } = useTranslation()
  if (events.length === 0) return null
  const timed = timedRowTime(locale, displayZone, uses24HourClock)
  return (
    <View
      testID="home-still-today"
      style={[homeCanvasBleed, styles.stillToday]}
    >
      <HomeSectionHeader
        testID="home-still-today-title"
        title={t("home.stage.stillToday")}
        flush
      />
      {events.map((event, index) => (
        <Fragment key={event.id}>
          {index > 0 ? <Separator inset="leading" /> : null}
          <HomeAgendaRow
            event={event}
            time={timed}
            columns={columns}
            exam={examIds.has(event.id)}
            progress={checklistProgress.get(event.id)}
            commands={commands}
          />
        </Fragment>
      ))}
    </View>
  )
}

export type HomeEarlierDisclosureProps = {
  finished: readonly CalendarEvent[]
  expanded: boolean
  onToggle: () => void
  examIds: ReadonlySet<string>
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  withTopSeparator?: boolean
}

// Quiet collapsible access to classes that already finished today.
export function HomeEarlierDisclosure({
  finished,
  expanded,
  onToggle,
  examIds,
  checklistProgress,
  commands,
  columns,
  locale,
  displayZone,
  uses24HourClock,
  withTopSeparator = false,
}: HomeEarlierDisclosureProps) {
  const { t } = useTranslation()
  if (finished.length === 0) return null
  const timed = timedRowTime(locale, displayZone, uses24HourClock)
  return (
    <ListPlainContext.Provider value>
      {withTopSeparator ? <Separator inset="leading" /> : null}
      <ListRow
        testID="home-earlier"
        label={t("home.agenda.earlier", { count: finished.length })}
        accessibilityLabel={t("home.agenda.earlierLabel", {
          count: finished.length,
        })}
        expanded={expanded}
        onPress={onToggle}
      />
      {expanded
        ? finished.map((event) => (
            <HomeAgendaRow
              key={event.id}
              event={event}
              time={timed}
              columns={columns}
              past
              exam={examIds.has(event.id)}
              progress={checklistProgress.get(event.id)}
              commands={commands}
            />
          ))
        : null}
    </ListPlainContext.Provider>
  )
}

function FreeGapCaption({
  eventId,
  minutes,
  columns,
}: {
  eventId: string
  minutes: number
  columns: AgendaColumns
}) {
  const { t } = useTranslation()
  const leading =
    ListGeometry.rowPaddingHorizontal +
    EVENT_ACCENT_BAR_WIDTH +
    AGENDA_COLUMN_GAP +
    (columns.stacked ? 0 : columns.timeWidth + AGENDA_COLUMN_GAP)
  return (
    <ThemedText
      testID={`home-gap-${eventId}`}
      type="footnote"
      tone="secondary"
      style={[styles.gap, { paddingStart: leading }]}
    >
      {t("home.agenda.free", { duration: formatGapDuration(minutes) })}
    </ThemedText>
  )
}

const styles = StyleSheet.create({
  lastClass: {
    marginTop: Spacing.twoHalf,
  },
  allDayStrip: {
    marginBottom: Spacing.two,
  },
  stillToday: {
    marginBottom: Spacing.three,
  },
  gap: {
    paddingEnd: ListGeometry.rowPaddingHorizontal,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.half,
  },
})
