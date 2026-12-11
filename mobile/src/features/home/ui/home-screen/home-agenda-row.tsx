import type { TFunction } from "i18next"
import { type ReactNode, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"

import {
  ColorDot,
  EventAccentBar,
  EventRowSurface,
  joinRowName,
  ThemedText,
  useEventSurfaceAppearance,
} from "@/design"
import {
  type CalendarEvent,
  displayEventTitle,
  formatClockTime,
  formatTimeRange,
} from "@/features/calendar/data"
import {
  type ChecklistProgress,
  ChecklistProgressIndicator,
} from "@/features/event-checklists"
import type { AgendaFocus } from "@/features/home/data"
import { homeEventOpenLabel } from "@/features/home/ui/event-accessibility"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import {
  ListGeometry,
  MinTouchTarget,
  Motion,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import {
  AGENDA_COLUMN_GAP,
  type AgendaColumns,
  durationLabel,
} from "./agenda-columns"
import {
  type HomeEventCommands,
  HomeEventMenu,
  useHomeEventMenuTrigger,
} from "./home-event-menu"

export type AgendaRowTime =
  | { kind: "allDay" }
  | {
      kind: "timed"
      locale: "fr" | "en"
      zone: string
      uses24Hour: boolean | null
    }

export type HomeAgendaRowProps = {
  event: CalendarEvent
  time: AgendaRowTime
  columns: AgendaColumns
  /** Set on the one row in focus: the event running now or the next one. */
  focus?: AgendaFocus | undefined
  /** A finished event, shown again from the "earlier" row. */
  past?: boolean
  progress: ChecklistProgress | undefined
  commands: HomeEventCommands
}

function timeLabels(
  event: CalendarEvent,
  time: AgendaRowTime,
  allDayLabel: string,
): { start: string; end: string | undefined; spoken: string } {
  if (time.kind === "allDay") {
    return { start: allDayLabel, end: undefined, spoken: allDayLabel }
  }
  const clock = (date: Date) =>
    formatClockTime(date, time.locale, time.zone, time.uses24Hour)
  const point = event.endsAt.getTime() <= event.startsAt.getTime()
  return {
    start: clock(event.startsAt),
    end: point ? undefined : clock(event.endsAt),
    spoken: point
      ? clock(event.startsAt)
      : formatTimeRange(
          event.startsAt,
          event.endsAt,
          time.locale,
          time.zone,
          time.uses24Hour,
        ),
  }
}

function focusLabel(
  t: TFunction,
  focus: AgendaFocus | undefined,
): string | undefined {
  if (focus === undefined) return undefined
  return focus.kind === "live"
    ? t("home.focus.now", { duration: durationLabel(t, focus.minutesLeft) })
    : t("home.focus.next", { duration: durationLabel(t, focus.minutesUntil) })
}

// Everything a row says, worked out once: its time labels, the room (or
// "Personal" for a personal event without one), the focus pill and the label
// VoiceOver and TalkBack read.
function rowCopy(
  t: TFunction,
  event: CalendarEvent,
  time: AgendaRowTime,
  focus: AgendaFocus | undefined,
  progress: ChecklistProgress | undefined,
) {
  const times = timeLabels(event, time, t("home.agenda.allDay"))
  const focusText = focusLabel(t, focus)
  const status = event.canceled ? t("home.agenda.canceled") : undefined
  const place =
    event.location !== undefined && event.location.length > 0
      ? event.location
      : event.identity.source === "personal"
        ? t("home.agenda.personal")
        : undefined
  return {
    times,
    title: displayEventTitle(event.title, t("calendar.event.noTitle")),
    status,
    // A canceled event leads its detail line with the status, in red.
    place: status !== undefined && place !== undefined ? ` · ${place}` : place,
    focusText,
    accessibilityLabel: joinRowName([
      focusText,
      status,
      homeEventOpenLabel(t, event, times.spoken, progress),
    ]),
  }
}

type RowCopy = ReturnType<typeof rowCopy>

// One event of today's agenda. The whole row opens Event Details; a long press
// opens the same actions menu as before (native context menu on iOS, the M3
// dropdown on Android).
export function HomeAgendaRow({
  event,
  time,
  columns,
  focus,
  past = false,
  progress,
  commands,
}: HomeAgendaRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { menuRef, onLongPress } = useHomeEventMenuTrigger()
  const copy = rowCopy(t, event, time, focus, progress)
  const allDay = time.kind === "allDay"
  const ios = Platform.OS === "ios"

  return (
    <HomeEventMenu
      event={event}
      commands={commands}
      menuRef={menuRef}
      style={styles.menu}
    >
      <EventRowSurface
        eventColor={event.color}
        tinted={focus !== undefined}
        testID={`home-row-${event.id}`}
      >
        <Pressable
          testID={`home-event-${event.id}`}
          accessibilityRole="button"
          accessibilityLabel={copy.accessibilityLabel}
          // Every Home event opens Event Details, personal ones included
          // (Edit lives there), so one hint fits both kinds (G3-Mi5).
          accessibilityHint={t("home.event.hint.details")}
          onPress={() => commands.open(event)}
          onLongPress={onLongPress}
          android_ripple={ios ? undefined : { color: theme.ripple }}
          style={({ pressed }) => [
            styles.row,
            allDay ? styles.allDayRow : styles.timedRow,
            focus === undefined ? null : styles.focusRow,
            ios && pressed ? styles.pressed : null,
          ]}
        >
          {columns.stacked ? null : (
            <TimeColumn
              start={copy.times.start}
              end={copy.times.end}
              allDay={allDay}
              muted={event.canceled || past}
              width={columns.timeWidth}
            />
          )}
          <EventAccentBar
            testID={`home-row-${event.id}-bar`}
            muted={event.canceled}
            progress={focus?.kind === "live" ? focus.elapsed : undefined}
          />
          <RowBody
            copy={copy}
            stacked={columns.stacked}
            singleLine={allDay && !columns.stacked}
            canceled={event.canceled}
            past={past}
            live={focus?.kind === "live"}
          />
          {progress === undefined ? null : (
            <View style={styles.trailing}>
              <ChecklistProgressIndicator
                progress={progress}
                variant="inline"
              />
            </View>
          )}
        </Pressable>
      </EventRowSurface>
    </HomeEventMenu>
  )
}

function RowBody({
  copy,
  stacked,
  singleLine,
  canceled,
  past,
  live,
}: {
  copy: RowCopy
  stacked: boolean
  singleLine: boolean
  canceled: boolean
  past: boolean
  live: boolean
}) {
  return (
    <View style={styles.body}>
      {stacked ? (
        <RowSecondaryText numberOfLines={2}>
          {copy.times.spoken}
        </RowSecondaryText>
      ) : null}
      <RowTitle
        title={copy.title}
        singleLine={singleLine}
        canceled={canceled}
        muted={past}
      />
      {copy.status === undefined && copy.place === undefined ? null : (
        <RowSecondaryText numberOfLines={1}>
          {copy.status === undefined ? null : (
            <ThemedText type="callout" tone="destructive">
              {copy.status}
            </ThemedText>
          )}
          {copy.place}
        </RowSecondaryText>
      )}
      {copy.focusText === undefined ? null : (
        <FocusPill text={copy.focusText} live={live} />
      )}
    </View>
  )
}

function TimeColumn({
  start,
  end,
  allDay,
  muted,
  width,
}: {
  start: string
  end: string | undefined
  allDay: boolean
  muted: boolean
  width: number
}) {
  const tint = useEventSurfaceAppearance()
  const theme = useTheme()
  const primary = tint?.foreground ?? (muted ? theme.textSecondary : theme.text)
  const secondary = tint?.secondaryForeground ?? theme.textSecondary
  // The row's label already speaks the time range.
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.time, { width }]}
    >
      {allDay ? (
        <ThemedText
          type="footnote"
          numberOfLines={1}
          style={{ color: secondary }}
        >
          {start}
        </ThemedText>
      ) : (
        <>
          <ThemedText
            type="label"
            numberOfLines={1}
            style={[styles.tabular, { color: primary }]}
          >
            {start}
          </ThemedText>
          {end === undefined ? null : (
            <ThemedText
              type="footnote"
              numberOfLines={1}
              style={[styles.tabular, { color: secondary }]}
            >
              {end}
            </ThemedText>
          )}
        </>
      )}
    </View>
  )
}

function RowTitle({
  title,
  singleLine,
  canceled,
  muted,
}: {
  title: string
  singleLine: boolean
  canceled: boolean
  muted: boolean
}) {
  const tint = useEventSurfaceAppearance()
  const theme = useTheme()
  const color =
    tint?.foreground ?? (canceled || muted ? theme.textSecondary : theme.text)
  return (
    <ThemedText
      type="headline"
      numberOfLines={singleLine ? 1 : 2}
      style={[{ color }, canceled ? styles.struck : null]}
    >
      {title}
    </ThemedText>
  )
}

function RowSecondaryText({
  numberOfLines,
  children,
}: {
  numberOfLines: number
  children: ReactNode
}) {
  const tint = useEventSurfaceAppearance()
  const theme = useTheme()
  return (
    <ThemedText
      type="callout"
      numberOfLines={numberOfLines}
      style={{ color: tint?.secondaryForeground ?? theme.textSecondary }}
    >
      {children}
    </ThemedText>
  )
}

// The focus pill ("Now · 18 min left" / "Starts in 12 min") on the canvas
// color the event's accent and foreground are tuned against.
function FocusPill({ text, live }: { text: string; live: boolean }) {
  const tint = useEventSurfaceAppearance()
  const theme = useTheme()
  return (
    <View
      testID="home-focus-pill"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.pill, { backgroundColor: theme.calendarCanvas }]}
    >
      {tint === undefined ? null : (
        <PulsingDot color={tint.accent} pulsing={live} />
      )}
      <ThemedText
        type="label"
        numberOfLines={1}
        style={{ color: tint?.foreground ?? theme.text }}
      >
        {text}
      </ThemedText>
    </View>
  )
}

// The live dot breathes slowly while a class runs; Reduce Motion (or a
// setting not yet read) keeps it still.
function PulsingDot({ color, pulsing }: { color: string; pulsing: boolean }) {
  const reduceMotion = useReducedMotion()
  const opacity = useSharedValue(1)
  const animate = pulsing && reduceMotion === false
  useEffect(() => {
    if (!animate) {
      cancelAnimation(opacity)
      opacity.set(1)
      return undefined
    }
    opacity.set(
      withRepeat(
        withTiming(PULSE_MIN_OPACITY, { duration: PULSE_DURATION }),
        -1,
        true,
      ),
    )
    return () => cancelAnimation(opacity)
  }, [animate, opacity])
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }))
  return (
    <Animated.View testID="home-focus-dot" style={style}>
      <ColorDot color={color} size="small" />
    </Animated.View>
  )
}

const PULSE_MIN_OPACITY = 0.35
const PULSE_DURATION = Motion.slow * 3

const styles = StyleSheet.create({
  // A menu wrapper must not shrink-wrap the row: the row spans the lane.
  menu: { alignSelf: "stretch" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: AGENDA_COLUMN_GAP,
    minHeight: MinTouchTarget,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  },
  timedRow: { paddingVertical: Spacing.two + Spacing.half },
  allDayRow: { paddingVertical: Spacing.two, alignItems: "center" },
  focusRow: { paddingVertical: Spacing.twoHalf },
  pressed: { opacity: StateOpacity.pressed },
  time: { paddingTop: Spacing.half },
  tabular: { fontVariant: ["tabular-nums"] },
  body: { flex: 1, minWidth: 0, gap: Spacing.half },
  struck: { textDecorationLine: "line-through" },
  trailing: { paddingTop: Spacing.half },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    marginTop: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.twoHalf,
    paddingVertical: Spacing.one,
    borderRadius: Radii.pill,
  },
})
