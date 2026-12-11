import { Fragment, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  EVENT_ACCENT_BAR_WIDTH,
  ListRow,
  ListSectionHeader,
  ThemedText,
} from "@/design"
import type { CalendarEvent } from "@/features/calendar/data"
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
  type AgendaRowTime,
  timedRowTime,
} from "./agenda-columns"
import { HomeAgendaRow } from "./home-agenda-row"
import type { HomeEventCommands } from "./home-event-menu"

// Finished events fold into one "N earlier" row from this many on, at any time
// of day, so the class in focus stays near the top by mid-afternoon. A single
// finished event stays listed (muted): its own row costs no more than the
// fold's.
const EARLIER_FOLD_MIN = 2

export type HomeAgendaProps = {
  /** Shown when the agenda sits below Coming up (a free or finished day). */
  title?: string | undefined
  allDay: readonly CalendarEvent[]
  finished: readonly CalendarEvent[]
  remaining: readonly CalendarEvent[]
  focus: AgendaFocus | undefined
  /** The ids of the events the canonical detector reads as exams. */
  examIds: ReadonlySet<string>
  now: Date
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
}

// Today as one typographic list on the page canvas: all-day items, then the
// finished events (folded into one "N earlier" row once there are several),
// then what is still ahead, with a quiet caption naming each long free gap.
export function HomeAgenda({
  title,
  allDay,
  finished,
  remaining,
  focus,
  examIds,
  now,
  checklistProgress,
  commands,
  columns,
  locale,
  displayZone,
  uses24HourClock,
}: HomeAgendaProps) {
  const [showEarlier, setShowEarlier] = useState(false)
  if (allDay.length + finished.length + remaining.length === 0) return null
  const timed = timedRowTime(locale, displayZone, uses24HourClock)
  const folds = finished.length >= EARLIER_FOLD_MIN
  const listed = folds && !showEarlier ? remaining : [...finished, ...remaining]
  const gaps = freeGaps(listed, now)
  const finishedIds = new Set(finished.map((event) => event.id))
  const row = (event: CalendarEvent, time: AgendaRowTime) => (
    <HomeAgendaRow
      key={event.id}
      event={event}
      time={time}
      columns={columns}
      focus={focus?.event.id === event.id ? focus : undefined}
      past={finishedIds.has(event.id)}
      exam={examIds.has(event.id)}
      progress={checklistProgress.get(event.id)}
      commands={commands}
    />
  )

  return (
    <View testID="home-agenda" style={styles.agenda}>
      {title === undefined ? null : <ListSectionHeader title={title} />}
      {allDay.map((event) => row(event, ALL_DAY))}
      {folds ? (
        <EarlierToggle
          count={finished.length}
          expanded={showEarlier}
          columns={columns}
          onPress={() => setShowEarlier((shown) => !shown)}
        />
      ) : null}
      {listed.map((event) => {
        const gap = gaps.get(event.id)
        return (
          <Fragment key={event.id}>
            {gap === undefined ? null : (
              <FreeGapCaption
                eventId={event.id}
                minutes={gap}
                columns={columns}
              />
            )}
            {row(event, timed)}
          </Fragment>
        )
      })}
    </View>
  )
}

// A long free gap between two events, named in one quiet line on the titles'
// column: no box, no rule, only type.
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

// The finished events fold into one native disclosure row whose label sits
// on the titles' column.
function EarlierToggle({
  count,
  expanded,
  columns,
  onPress,
}: {
  count: number
  expanded: boolean
  columns: AgendaColumns
  onPress: () => void
}) {
  const { t } = useTranslation()
  return (
    <ListRow
      testID="home-earlier"
      label={t("home.agenda.earlier", { count })}
      accessibilityLabel={t("home.agenda.earlierLabel", { count })}
      leading={
        columns.stacked
          ? undefined
          : { element: <View />, width: columns.leadingWidth }
      }
      expanded={expanded}
      onPress={onPress}
    />
  )
}

const styles = StyleSheet.create({
  agenda: { gap: Spacing.half },
  gap: {
    paddingEnd: ListGeometry.rowPaddingHorizontal,
    paddingVertical: Spacing.one,
  },
})
