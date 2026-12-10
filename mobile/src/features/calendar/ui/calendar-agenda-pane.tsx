import { type ReactElement, useState } from "react"
import { type RefreshControlProps, StyleSheet, View } from "react-native"

import { useAdaptiveLayout } from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  dayKey,
  epochDayKey,
  epochDayOfInstant,
  epochDayStart,
  useCalendarEvents,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import { Spacing } from "@/theme"

import { AgendaList } from "./agenda-list"
import { CalendarScreenStatus } from "./calendar-screen/calendar-screen-status"

/** Days read before the focus day when the Agenda opens. */
export const AGENDA_PAST_DAYS = 7
/** Days read from the focus day on when the Agenda opens. */
export const AGENDA_FUTURE_DAYS = 45
const AGENDA_EARLIER_STEP = 14
const AGENDA_LATER_STEP = 30

/**
 * The Agenda's own read, mounted only while the Agenda is shown: a window of
 * `[focus − 7 days, focus + 45 days)` that grows on "Show earlier days" /
 * "Show more". The screen keys this pane by its focus day, so a new focus
 * (Today, a deep link) starts from the default window again.
 */
export function CalendarAgendaPane({
  focusDay,
  now,
  displayZone,
  locale,
  showEmpty,
  isSyncing,
  onSync,
  refreshControl,
  onPressEvent,
}: {
  focusDay: Date
  now: Date
  displayZone: string
  locale: AppLocale
  showEmpty: boolean
  isSyncing: boolean
  onSync: () => void
  refreshControl: ReactElement<RefreshControlProps>
  onPressEvent: (event: CalendarEvent) => void
}) {
  const [extent, setExtent] = useState({
    past: AGENDA_PAST_DAYS,
    future: AGENDA_FUTURE_DAYS,
  })
  const focus = epochDayOfInstant(focusDay, displayZone)
  const first = focus - extent.past
  const end = focus + extent.future
  const window = { fromDay: epochDayKey(first), toDay: epochDayKey(end) }
  const events = useCalendarEvents({
    from: epochDayStart(first, displayZone),
    to: epochDayStart(end, displayZone),
    civilFromDay: window.fromDay,
    civilToDay: window.toDay,
  })
  const checklistProgress = useChecklistProgress(
    events.map((event) => event.id),
  )
  const layout = useAdaptiveLayout("standard")
  return (
    <View
      testID="calendar-agenda-responsive-owner"
      style={styles.owner}
      onLayout={layout.onLayout}
    >
      <View testID="calendar-agenda-responsive-lane" style={styles.lane}>
        {showEmpty && events.length === 0 && (
          <View style={layout.laneStyle}>
            <CalendarScreenStatus
              status="empty"
              isSyncing={isSyncing}
              onRetry={onSync}
            />
          </View>
        )}
        <AgendaList
          events={events}
          window={window}
          focusKey={epochDayKey(focus)}
          todayKey={dayKey(now, displayZone)}
          now={now}
          laneStyle={layout.laneStyle}
          checklistProgress={checklistProgress}
          locale={locale}
          displayZone={displayZone}
          refreshControl={refreshControl}
          onPressEvent={onPressEvent}
          onShowEarlier={() =>
            setExtent((current) => ({
              ...current,
              past: current.past + AGENDA_EARLIER_STEP,
            }))
          }
          onShowLater={() =>
            setExtent((current) => ({
              ...current,
              future: current.future + AGENDA_LATER_STEP,
            }))
          }
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  owner: { flex: 1, minHeight: 0 },
  lane: { flex: 1, minHeight: 0, gap: Spacing.two },
})
