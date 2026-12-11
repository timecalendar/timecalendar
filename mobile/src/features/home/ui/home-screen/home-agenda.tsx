import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { ListRow, ListSectionHeader } from "@/design"
import type { CalendarEvent } from "@/features/calendar/data"
import type { ChecklistProgressMap } from "@/features/event-checklists"
import type { AgendaFocus } from "@/features/home/data"
import { Spacing } from "@/theme"

import type { AgendaColumns } from "./agenda-columns"
import { type AgendaRowTime, HomeAgendaRow } from "./home-agenda-row"
import type { HomeEventCommands } from "./home-event-menu"

export type HomeAgendaProps = {
  /** Shown when the agenda sits below Coming up (a free or finished day). */
  title?: string | undefined
  allDay: readonly CalendarEvent[]
  finished: readonly CalendarEvent[]
  remaining: readonly CalendarEvent[]
  focus: AgendaFocus | undefined
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
}

// Today as one typographic list on the page canvas: all-day items, then the
// finished events folded into one "N earlier" row, then what is still ahead.
export function HomeAgenda({
  title,
  allDay,
  finished,
  remaining,
  focus,
  checklistProgress,
  commands,
  columns,
  locale,
  displayZone,
  uses24HourClock,
}: HomeAgendaProps) {
  const [showEarlier, setShowEarlier] = useState(false)
  if (allDay.length + finished.length + remaining.length === 0) return null
  const timed: AgendaRowTime = {
    kind: "timed",
    locale,
    zone: displayZone,
    uses24Hour: uses24HourClock,
  }
  const row = (
    event: CalendarEvent,
    time: AgendaRowTime,
    past: boolean = false,
  ) => (
    <HomeAgendaRow
      key={event.id}
      event={event}
      time={time}
      columns={columns}
      focus={focus?.event.id === event.id ? focus : undefined}
      past={past}
      progress={checklistProgress.get(event.id)}
      commands={commands}
    />
  )

  return (
    <View testID="home-agenda" style={styles.agenda}>
      {title === undefined ? null : <ListSectionHeader title={title} />}
      {allDay.map((event) => row(event, ALL_DAY))}
      {finished.length === 0 ? null : (
        <EarlierToggle
          count={finished.length}
          expanded={showEarlier}
          columns={columns}
          onPress={() => setShowEarlier((shown) => !shown)}
        />
      )}
      {showEarlier ? finished.map((event) => row(event, timed, true)) : null}
      {remaining.map((event) => row(event, timed))}
    </View>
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

const ALL_DAY: AgendaRowTime = { kind: "allDay" }

const styles = StyleSheet.create({
  agenda: { gap: Spacing.half },
})
