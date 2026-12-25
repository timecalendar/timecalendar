import { type ReactElement, type Ref, useState } from "react"
import { type RefreshControlProps, StyleSheet, View } from "react-native"

import { useAdaptiveLayout } from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  dayKey,
  epochDayKey,
  epochDayOfInstant,
  epochDayStart,
  eventKey,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import { Spacing } from "@/theme"

import { AgendaList, type AgendaListHandle } from "./agenda-list"
import { type AgendaRead, shownAgendaRead } from "./agenda-read"
import { CalendarScreenStatus } from "./calendar-screen/calendar-screen-status"

/** Days read before the focus day when the Agenda opens. */
export const AGENDA_PAST_DAYS = 7
/** Days read from the focus day on when the Agenda opens. */
export const AGENDA_FUTURE_DAYS = 45
const AGENDA_EARLIER_STEP = 14
const AGENDA_LATER_STEP = 30

/** Lets the screen scroll a kept Agenda back to today (Today) or its focus day (a repeated deep link). */
export type CalendarAgendaPaneHandle = AgendaListHandle

/**
 * The Agenda's own read, mounted only while the Agenda is shown: a window of
 * `[focus − 7 days, focus + 45 days)` that grows on "Show earlier days" /
 * "Show more" or a scroll to either end. The screen keys this pane by its focus
 * day, so a new focus (Today, a deep link) starts from the default window again.
 */
export function CalendarAgendaPane({
  ref,
  focusDay,
  now,
  uses24HourClock,
  onAwayFromTodayChange,
  displayZone,
  locale,
  showEmpty,
  isSyncing,
  onSync,
  refreshControl,
  onPressEvent,
}: {
  ref?: Ref<CalendarAgendaPaneHandle>
  focusDay: Date
  now: Date
  /** The device clock preference; `false` formats times on a 12-hour clock. */
  uses24HourClock: boolean | null
  /** Whether today's section has scrolled out of view (Today becomes reachable). */
  onAwayFromTodayChange: (away: boolean) => void
  displayZone: string
  locale: AppLocale
  showEmpty: boolean
  isSyncing: boolean
  onSync: () => void
  refreshControl: ReactElement<RefreshControlProps>
  onPressEvent: (event: CalendarEvent) => void
}) {
  const [extent, setExtent] = useState<{
    past: number
    future: number
    held: AgendaRead | null
  }>({
    past: AGENDA_PAST_DAYS,
    future: AGENDA_FUTURE_DAYS,
    held: null,
  })
  const focus = epochDayOfInstant(focusDay, displayZone)
  const first = focus - extent.past
  const end = focus + extent.future
  const window = { fromDay: epochDayKey(first), toDay: epochDayKey(end) }
  const { events, ready } = useCalendarEventsSnapshot(
    {
      from: epochDayStart(first, displayZone),
      to: epochDayStart(end, displayZone),
      civilFromDay: window.fromDay,
      civilToDay: window.toDay,
    },
    { withCanceled: true },
  )
  const live: AgendaRead = { events, window }
  const shown = shownAgendaRead(live, ready, extent.held)
  // Grows the window, holding the days on screen until its read settles (a
  // second step before then keeps the days already held).
  const grow = (step: { past: number; future: number }) =>
    setExtent((current) => ({
      past: current.past + step.past,
      future: current.future + step.future,
      held: ready ? live : (current.held ?? live),
    }))
  const checklistProgress = useChecklistProgress(
    shown.events.map(({ identity }) => eventKey(identity)),
  )
  const layout = useAdaptiveLayout("standard")
  return (
    <View
      testID="calendar-agenda-responsive-owner"
      style={styles.owner}
      onLayout={layout.onLayout}
    >
      <View testID="calendar-agenda-responsive-lane" style={styles.lane}>
        {ready && showEmpty && events.length === 0 && (
          <View style={layout.laneStyle}>
            <CalendarScreenStatus
              inset={false}
              status="empty"
              isSyncing={isSyncing}
              onRetry={onSync}
            />
          </View>
        )}
        <AgendaList
          ref={ref}
          events={shown.events}
          ready={ready}
          uses24HourClock={uses24HourClock}
          onAwayFromTodayChange={onAwayFromTodayChange}
          window={shown.window}
          focusKey={epochDayKey(focus)}
          todayKey={dayKey(now, displayZone)}
          now={now}
          laneStyle={layout.laneStyle}
          checklistProgress={checklistProgress}
          locale={locale}
          displayZone={displayZone}
          refreshControl={refreshControl}
          onPressEvent={onPressEvent}
          onShowEarlier={() => grow({ past: AGENDA_EARLIER_STEP, future: 0 })}
          onShowLater={() => grow({ past: 0, future: AGENDA_LATER_STEP })}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  owner: { flex: 1, minHeight: 0 },
  lane: { flex: 1, minHeight: 0, gap: Spacing.two },
})
