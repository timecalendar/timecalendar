import { router, useIsFocused, useLocalSearchParams } from "expo-router"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AccessibilityInfo,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  FloatingAction,
  type HeaderToolbarAction,
  useHeaderOverlapInset,
} from "@/components/chrome"
import { isDevVariant } from "@/config/variant"
import { ThemedView, useIsPane } from "@/design"
import {
  type CalendarWindowReader,
  dayKey,
  DEFAULT_PIXELS_PER_HOUR,
  formatCompactMonthYear,
  formatFullDay,
  formatMonthYear,
  MAX_PIXELS_PER_HOUR,
  MIN_PIXELS_PER_HOUR,
  pageAnchor,
  pageIndexOfInstant,
  pageKey,
  resolveLocale,
  useCalendarWindow,
  usePagePresenter,
  useSyncCalendars,
} from "@/features/calendar/data"
import {
  OwnedCalendarShell,
  type OwnedCalendarShellHandle,
} from "@/features/calendar/renderer"
import { useShowWeekendsPreference } from "@/features/settings/prefs"
import { checkAccount } from "@/features/sync/data/pull"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import {
  ACCESSIBILITY_PROBE_INITIAL_VERTICAL_OFFSET,
  accessibilityProbeReader,
  denseTimetableProbeReader,
  recordAccessibilityProbeDiagnostic,
} from "@/test-support/owned-calendar/accessibility-probe"
import { shouldForceCompactCalendar, Spacing, useTheme } from "@/theme"
import { useWorkspaceLayout, useWorkspaceNavigation } from "@/workspace"

import {
  CalendarAgendaPane,
  type CalendarAgendaPaneHandle,
} from "./calendar-agenda-pane"
import { CalendarImportPrompt } from "./calendar-screen/calendar-import-prompt"
import {
  CalendarRefreshBar,
  CalendarRefreshUpdatedPill,
} from "./calendar-screen/calendar-refresh-feedback"
import { CalendarScreenHeader } from "./calendar-screen/calendar-screen-header"
import {
  CalendarScreenStatus,
  useCalendarScreenStatus,
} from "./calendar-screen/calendar-screen-status"
import { useCalendarScreenController } from "./calendar-screen/use-calendar-screen-controller"
import { useCalendarTitleFocus } from "./calendar-screen/use-calendar-title-focus"
import { useManualCalendarRefresh } from "./calendar-screen/use-manual-calendar-refresh"
import { usePassingPage } from "./calendar-screen/use-passing-page"

export type CalendarScreenProps = {
  paneLeading?: ReactNode
  paneTrailingActions?: readonly HeaderToolbarAction[] | undefined
}

// Only force compact Day mode when Calendar is embedded in a narrow
// multi-pane workspace (iPad Split View / foldable companion), never on the
// standalone phone tab where 5-day Week view is a primary surface.
function isCompactPaneCalendar(
  isPane: boolean,
  measuredWidth: number,
  mainWidth: number,
): boolean {
  if (!isPane) return false
  const canvasWidth = measuredWidth > 0 ? measuredWidth : mainWidth
  return shouldForceCompactCalendar(canvasWidth)
}

export function CalendarScreen({
  paneLeading,
  paneTrailingActions,
}: CalendarScreenProps = {}) {
  const { accessibilityProbe } = useLocalSearchParams<{
    accessibilityProbe?: string
  }>()
  const isAccessibilityProbe =
    isDevVariant() && accessibilityProbe === "timed-events"
  const isDenseProbe =
    isDevVariant() && accessibilityProbe === "dense-timetable"
  const { t, i18n } = useTranslation()
  const theme = useTheme()
  const isPane = useIsPane()
  const workspaceLayout = useWorkspaceLayout()
  const workspaceNav = useWorkspaceNavigation()
  const [measuredCanvasWidth, setMeasuredCanvasWidth] = useState(0)
  const forceCompactDay = isCompactPaneCalendar(
    isPane,
    measuredCanvasWidth,
    workspaceLayout.mainWidth,
  )
  const locale = resolveLocale(i18n.language)
  const uses24HourClock = useUses24HourClock()
  const headerInset = useHeaderOverlapInset()
  const {
    view,
    setView,
    now,
    timelineMode,
    selectedDate,
    agendaFocusDay,
    firstWeekday,
    displayZone,
    canGoToToday,
    goToToday,
    commitDate,
    verticalOffset,
    hasSettledVerticalOffset,
    pixelsPerHour,
    settleVerticalOffset,
    settleZoom,
    setTimelineAwayFromNow,
    setAgendaAwayFromToday,
    focusRequestVersion,
  } = useCalendarScreenController({ forceCompactDay })
  const { showWeekends } = useShowWeekendsPreference()
  const timelineHeading = formatFullDay(selectedDate, locale, displayZone)
  const calendarShellRef = useRef<OwnedCalendarShellHandle>(null)
  const agendaRef = useRef<CalendarAgendaPaneHandle>(null)
  const isFocused = useIsFocused()

  const space = { mode: timelineMode, firstWeekday }
  const { store, snapshot } = useCalendarWindow({
    displayZone,
    firstWeekday,
    reader: probeWindowReader({ isAccessibilityProbe, isDenseProbe }),
  })
  const presentPage = usePagePresenter({
    snapshot,
    space,
    locale,
    displayZone,
    showWeekends,
  })
  const selectedIndex = pageIndexOfInstant(space, selectedDate, displayZone)
  const { passingIndex, onPassingPage, onSettledPage } = usePassingPage(
    `${view}:${timelineMode}`,
    selectedIndex,
  )
  useEffect(() => {
    store.ensure({ mode: timelineMode, firstWeekday }, selectedIndex)
  }, [store, timelineMode, firstWeekday, selectedIndex])
  // An errored page is settled too: its error state is what the user reads, so
  // title focus and the page announcement must not wait for a "ready" that
  // never comes.
  const selectedStatus = presentPage(selectedIndex).status
  const {
    pageTitleTarget,
    setPageTitleTarget,
    titleTargetActive,
    onContextSettled,
  } = useCalendarTitleFocus({
    view,
    routeFocused: isFocused,
    presentationReady: selectedStatus === "ready" || selectedStatus === "error",
    pageKey: pageKey(space, selectedIndex),
    heading: timelineHeading,
  })
  const { sync, isSyncing, isError } = useSyncCalendars()
  const { isRefreshing, updatedNoticeKey, triggerRefresh } =
    useManualCalendarRefresh({ sync, isSyncing })
  const { status, hasNoCalendars } = useCalendarScreenStatus(isError)
  const onPressEvent = (uid: string) => {
    if (isAccessibilityProbe) {
      recordAccessibilityProbeDiagnostic({ kind: "route", uid })
    }
    workspaceNav.openEvent(uid)
  }
  // A deep link to the day the Agenda already shows keeps the pane's key, so
  // it is told to scroll back; a new day remounts the pane, which opens there.
  const agendaKey = dayKey(agendaFocusDay, displayZone)
  const handledFocusRequest = useRef({
    version: focusRequestVersion,
    key: agendaKey,
  })
  useEffect(() => {
    const previous = handledFocusRequest.current
    handledFocusRequest.current = {
      version: focusRequestVersion,
      key: agendaKey,
    }
    if (focusRequestVersion === previous.version || agendaKey !== previous.key)
      return
    agendaRef.current?.scrollToFocus()
  }, [focusRequestVersion, agendaKey])
  // The Agenda names the month of the day it opens on, not a week's Monday.
  const settledDate = view === "agenda" ? agendaFocusDay : selectedDate
  const headerDate =
    view === "agenda"
      ? settledDate
      : pageAnchor(space, passingIndex, displayZone)
  const onAdd = () => workspaceNav.openPersonalEventForm()
  const onSync = () => {
    triggerRefresh()
    checkAccount()
  }
  const onManageCalendars = () => router.push("/user-calendars")
  // Straight to the institution step, like Home's import callout and calendar
  // management's Add; the import result lands back on the Calendar.
  const onImportCalendar = () =>
    router.push({
      pathname: "/onboarding/school",
      params: { source: "calendar" },
    })
  const zoom =
    view === "agenda"
      ? null
      : {
          canZoomIn: pixelsPerHour < MAX_PIXELS_PER_HOUR,
          canZoomOut: pixelsPerHour > MIN_PIXELS_PER_HOUR,
          canResetZoom: pixelsPerHour !== DEFAULT_PIXELS_PER_HOUR,
          onZoomIn: () => calendarShellRef.current?.requestZoom("in"),
          onZoomOut: () => calendarShellRef.current?.requestZoom("out"),
          onResetZoom: () => calendarShellRef.current?.requestZoom("reset"),
        }
  const refreshControl = (
    <RefreshControl
      testID="calendar-refresh"
      refreshing={isRefreshing}
      onRefresh={onSync}
      tintColor={theme.primary}
      colors={[theme.primary]}
      accessibilityLabel={t("calendar.sync.refreshingLabel")}
    />
  )

  return (
    <ThemedView
      testID="calendar-screen-root"
      collapsable={false}
      style={[
        styles.container,
        !isPane && headerInset > 0 && { paddingTop: headerInset },
      ]}
    >
      <CalendarScreenHeader
        title={formatMonthYear(headerDate, locale, displayZone)}
        compactTitle={formatCompactMonthYear(headerDate, locale, displayZone)}
        settledTitle={formatMonthYear(settledDate, locale, displayZone)}
        contextHeading={timelineHeading}
        pageKey={pageKey(space, selectedIndex)}
        titleTargetActive={titleTargetActive}
        onTitleTargetChange={setPageTitleTarget}
        view={view}
        onViewChange={setView}
        onToday={
          canGoToToday
            ? () => {
                goToToday()
                calendarShellRef.current?.scrollToNow()
                // Already focused on today (only scrolled away): the pane keeps
                // its key, so it is told to scroll back.
                agendaRef.current?.scrollToToday()
              }
            : undefined
        }
        onAdd={onAdd}
        zoom={zoom}
        refresh={{ isSyncing: isRefreshing, onRefresh: onSync }}
        paneLeading={paneLeading}
        trailingActions={paneTrailingActions}
      />
      <SafeAreaView
        collapsable={false}
        style={styles.safeArea}
        edges={isPane ? [] : ["left", "right"]}
      >
        <View
          collapsable={false}
          style={styles.calendar}
          testID="calendar-full-bleed-owner"
          onLayout={(event) => {
            const nextWidth = Math.round(event.nativeEvent.layout.width)
            if (nextWidth > 0 && nextWidth !== measuredCanvasWidth) {
              setMeasuredCanvasWidth(nextWidth)
            }
          }}
        >
          <CalendarScreenStatus
            status={status}
            isSyncing={isRefreshing}
            onRetry={onSync}
            onManageCalendars={onManageCalendars}
          />
          {view === "agenda" ? (
            <CalendarAgendaPane
              ref={agendaRef}
              key={agendaKey}
              focusDay={agendaFocusDay}
              now={now}
              uses24HourClock={uses24HourClock}
              onAwayFromTodayChange={setAgendaAwayFromToday}
              displayZone={displayZone}
              locale={locale}
              showEmpty={status === null}
              isSyncing={isRefreshing}
              onSync={onSync}
              refreshControl={refreshControl}
              onPressEvent={(event) => onPressEvent(event.id)}
            />
          ) : (
            <OwnedCalendarShell
              ref={calendarShellRef}
              heading={timelineHeading}
              pageTitleTarget={pageTitleTarget}
              onContextSettled={onContextSettled}
              mode={timelineMode}
              anchor={selectedDate}
              displayZone={displayZone}
              locale={locale}
              firstWeekday={firstWeekday}
              showWeekends={showWeekends}
              currentDate={now}
              uses24HourClock={uses24HourClock}
              initialVerticalOffset={
                isAccessibilityProbe
                  ? ACCESSIBILITY_PROBE_INITIAL_VERTICAL_OFFSET
                  : verticalOffset
              }
              preserveInitialVerticalOffset={
                isAccessibilityProbe || hasSettledVerticalOffset
              }
              initialPixelsPerHour={pixelsPerHour}
              presentPage={presentPage}
              routeFocused={isFocused}
              onDateCommitted={(date) => {
                commitDate(date)
                onSettledPage(pageIndexOfInstant(space, date, displayZone))
              }}
              onPageWindowChange={(center) => {
                store.ensure(space, center)
                onPassingPage(center)
              }}
              onVerticalOffsetSettled={settleVerticalOffset}
              onTimelineAwayFromNowChange={setTimelineAwayFromNow}
              onZoomSettled={(settlement) => {
                settleZoom(settlement)
                if (settlement.source === "command") {
                  AccessibilityInfo.announceForAccessibility(
                    t("calendar.zoom.announcement", {
                      percent: Math.round(
                        (settlement.pixelsPerHour / DEFAULT_PIXELS_PER_HOUR) *
                          100,
                      ),
                    }),
                  )
                }
              }}
              onEventPress={onPressEvent}
              onProbeDiagnostic={
                isAccessibilityProbe
                  ? recordAccessibilityProbeDiagnostic
                  : undefined
              }
            />
          )}
          <CalendarRefreshBar active={view !== "agenda" && isRefreshing} />
          <CalendarRefreshUpdatedPill noticeKey={updatedNoticeKey} />
          <CalendarImportPrompt
            active={hasNoCalendars}
            onImport={onImportCalendar}
            floatingAction={
              <FloatingAction
                icon={{ ios: "plus", android: "add" }}
                label={t("calendar.addLabel")}
                testID="calendar-fab"
                onPress={onAdd}
              />
            }
          />
        </View>
      </SafeAreaView>
    </ThemedView>
  )
}

export const CalendarView = CalendarScreen

// The development-only fixture a probe route reads instead of the database.
function probeWindowReader({
  isAccessibilityProbe,
  isDenseProbe,
}: {
  isAccessibilityProbe: boolean
  isDenseProbe: boolean
}): CalendarWindowReader | undefined {
  if (isAccessibilityProbe) return accessibilityProbeReader
  if (isDenseProbe) return denseTimetableProbeReader
  return undefined
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  calendar: { flex: 1, gap: Spacing.two },
})
