import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import {
  EventAccentDot,
  EventRowRadiusContext,
  EventRowSurface,
  Icon,
  joinRowName,
  Separator,
  ThemedText,
  useEventSurfaceAppearance,
} from "@/design"
import {
  displayEventTitle,
  formatClockTime,
  formatTimeRange,
} from "@/features/calendar/data"
import type { ChecklistProgress } from "@/features/event-checklists"
import type { AgendaFocus, NextActiveDay } from "@/features/home/data"
import { homeEventOpenLabel } from "@/features/home/ui/event-accessibility"
import { useColorScheme } from "@/hooks/use-color-scheme"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import { type AgendaColumns, durationLabel } from "./agenda-columns"
import {
  type HomeEventCommands,
  HomeEventMenu,
  useHomeEventMenuTrigger,
} from "./home-event-menu"
import { nextDayLabels } from "./next-day-labels"

export type HomeNowStageEventProps = {
  focus: AgendaFocus
  exam: boolean
  progress: ChecklistProgress | undefined
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  commands: HomeEventCommands
}

// The single architectural focal stage on Home when today is active: crisp
// medium corners, subtle course-tinted surface and hairline border — no left
// stripe, no pill badges, and no live-tracker progress bar.
export function HomeNowStageEvent({
  focus,
  exam,
  progress,
  columns,
  locale,
  displayZone,
  uses24HourClock,
  commands,
}: HomeNowStageEventProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { menuRef, onLongPress, androidMenuMounted, closeAndroidMenu } =
    useHomeEventMenuTrigger()
  const { event } = focus
  const ios = Platform.OS === "ios"
  const point = event.endsAt.getTime() <= event.startsAt.getTime()
  const timeText = point
    ? formatClockTime(event.startsAt, locale, displayZone, uses24HourClock)
    : formatTimeRange(
        event.startsAt,
        event.endsAt,
        locale,
        displayZone,
        uses24HourClock,
      )
  const title = displayEventTitle(event.title, t("calendar.event.noTitle"))
  const statusText =
    focus.kind === "live"
      ? t(exam ? "home.stage.examNow" : "home.stage.now")
      : t(exam ? "home.stage.nextExam" : "home.stage.upNext")
  const countdownText =
    focus.kind === "live"
      ? t("home.focus.now", { duration: durationLabel(t, focus.minutesLeft) })
      : t("home.focus.next", {
          duration: durationLabel(t, focus.minutesUntil),
        })
  const personalText =
    event.identity.source === "personal" ? t("home.agenda.personal") : undefined
  const metaText = [timeText, personalText]
    .filter((part): part is string => part !== undefined && part.length > 0)
    .join(", ")
  const location =
    event.location !== undefined && event.location.length > 0
      ? event.location
      : undefined
  const accessibilityLabel = joinRowName([
    statusText,
    countdownText,
    exam ? t("home.agenda.exam") : undefined,
    personalText,
    homeEventOpenLabel(t, event, timeText, progress),
  ])

  return (
    <HomeEventMenu
      event={event}
      commands={commands}
      menuRef={menuRef}
      androidMenuMounted={androidMenuMounted}
      onCloseAndroidMenu={closeAndroidMenu}
      testID={`home-menu-${event.id}`}
      style={styles.menu}
    >
      <EventRowRadiusContext.Provider value={Radii.medium}>
        <EventRowSurface
          eventColor={event.color}
          tinted
          bordered
          testID={`home-row-${event.id}`}
        >
          <Pressable
            testID={`home-event-${event.id}`}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={t("home.event.hint.details")}
            onPress={() => commands.open(event)}
            onLongPress={onLongPress}
            android_ripple={ios ? undefined : { color: theme.ripple }}
            style={({ pressed }) => [
              styles.pressable,
              ios && pressed ? styles.pressed : null,
            ]}
          >
            <NowStageEventContent
              statusText={statusText}
              countdownText={countdownText}
              title={title}
              location={location}
              metaText={metaText}
              progress={progress}
              stacked={columns.stacked}
            />
          </Pressable>
        </EventRowSurface>
      </EventRowRadiusContext.Provider>
    </HomeEventMenu>
  )
}

function NowStageEventContent({
  statusText,
  countdownText,
  title,
  location,
  metaText,
  progress,
  stacked,
}: {
  statusText: string
  countdownText: string
  title: string
  location: string | undefined
  metaText: string
  progress: ChecklistProgress | undefined
  stacked: boolean
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const appearance = useEventSurfaceAppearance()
  const primary = appearance?.foreground ?? theme.text
  const secondary = appearance?.secondaryForeground ?? theme.textSecondary
  const border = appearance?.border ?? theme.separator

  return (
    <>
      <View style={styles.body}>
        <View
          testID="home-stage-status"
          style={[styles.statusRow, stacked ? styles.statusStacked : null]}
        >
          <View style={styles.statusLeft}>
            <EventAccentDot />
            <ThemedText type="label" style={{ color: secondary }}>
              {statusText}
            </ThemedText>
          </View>
          <ThemedText
            testID="home-stage-countdown"
            type="label"
            style={[styles.tabular, { color: primary }]}
          >
            {countdownText}
          </ThemedText>
        </View>

        <ThemedText type="title2" numberOfLines={3} style={{ color: primary }}>
          {title}
        </ThemedText>

        <View style={styles.details}>
          {location === undefined ? null : (
            <View style={styles.detailRow}>
              <Icon
                ios="mappin.and.ellipse"
                android="location_on"
                size={IconSize.small}
                color={secondary}
                scaling="fixed"
              />
              <ThemedText
                type="callout"
                numberOfLines={2}
                style={[styles.detailText, { color: primary }]}
              >
                {location}
              </ThemedText>
            </View>
          )}

          <View style={styles.detailRow}>
            <Icon
              ios="clock"
              android="alarm"
              size={IconSize.small}
              color={secondary}
              scaling="fixed"
            />
            <ThemedText
              type="callout"
              numberOfLines={2}
              style={[styles.detailText, styles.tabular, { color: secondary }]}
            >
              {metaText}
            </ThemedText>
          </View>
        </View>
      </View>

      {progress === undefined ? null : (
        <>
          <Separator color={border} />
          <View testID="home-stage-checklist" style={styles.footer}>
            <View style={styles.footerLeft}>
              <Icon
                ios="checkmark.square"
                android="check_box"
                size={IconSize.small}
                color={secondary}
                scaling="fixed"
              />
              <ThemedText type="footnote" style={{ color: secondary }}>
                {t("home.stage.checklist", {
                  completed: progress.completed,
                  total: progress.total,
                })}
              </ThemedText>
            </View>
            <Icon
              ios="chevron.right"
              android="arrow_forward"
              size={IconSize.small}
              color={secondary}
              scaling="fixed"
            />
          </View>
        </>
      )}
    </>
  )
}

export type HomeNowStageNextDayProps = {
  nextDay: NextActiveDay
  /** True when today had finished classes; false on a free day / weekend. */
  hadClassesToday: boolean
  now: Date
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
}

// Once today's classes finish (or on a free day / weekend), the next active
// school day calmly steps onto the Focal Stage: crisp neutral surface, clear
// day anchor, first class preview, and one-tap jump into Calendar.
export function HomeNowStageNextDay({
  nextDay,
  hadClassesToday,
  now,
  locale,
  displayZone,
  uses24HourClock,
  onOpenDay,
}: HomeNowStageNextDayProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const ios = Platform.OS === "ios"
  const labels = nextDayLabels(
    t,
    nextDay,
    now,
    locale,
    displayZone,
    uses24HourClock,
  )
  const eyebrow = t(
    hadClassesToday ? "home.stage.doneForToday" : "home.summary.noClasses",
  )
  const first = nextDay.firstTimed
  const firstStart =
    nextDay.firstTimedStart === undefined
      ? undefined
      : formatClockTime(
          nextDay.firstTimedStart,
          locale,
          displayZone,
          uses24HourClock,
        )
  const firstTitle =
    first === undefined
      ? undefined
      : displayEventTitle(first.title, t("calendar.event.noTitle"))
  const firstLocation =
    first?.location !== undefined && first.location.length > 0
      ? first.location
      : undefined
  const openLabel = t("home.stage.openCalendar", { day: labels.dayName })

  const stageSurface =
    scheme === "dark" ? theme.surfaceGrouped : theme.calendarChrome
  const stageBorder =
    scheme === "dark" ? theme.separator : theme.calendarGridLine

  return (
    <View
      testID="home-next-day-stage"
      style={[
        styles.stage,
        { backgroundColor: stageSurface, borderColor: stageBorder },
      ]}
    >
      <Pressable
        testID="home-next-day-open"
        accessibilityRole="link"
        accessibilityLabel={joinRowName([
          eyebrow,
          labels.title,
          labels.tag,
          labels.detail,
          openLabel,
        ])}
        accessibilityHint={t("home.comingUp.dayHint")}
        onPress={() => onOpenDay(nextDay.day)}
        android_ripple={ios ? undefined : { color: theme.ripple }}
        style={({ pressed }) => [
          styles.pressable,
          ios && pressed ? styles.pressed : null,
        ]}
      >
        <View style={styles.body}>
          <View style={styles.statusRow}>
            <ThemedText type="label" tone="secondary">
              {eyebrow}
            </ThemedText>
            {labels.tag === undefined ? null : (
              <ThemedText
                testID="home-next-day-tag"
                type="footnote"
                tone="secondary"
              >
                {labels.tag}
              </ThemedText>
            )}
          </View>

          <ThemedText testID="home-next-day-title" type="title2">
            {labels.title}
          </ThemedText>

          <ThemedText
            testID="home-next-day-detail"
            type="callout"
            tone="secondary"
            style={styles.tabular}
          >
            {labels.detail}
          </ThemedText>

          {first !== undefined &&
          firstTitle !== undefined &&
          firstStart !== undefined ? (
            <EventRowSurface eventColor={first.color}>
              <View style={styles.firstPreview}>
                <View style={styles.detailRow}>
                  <EventAccentDot />
                  <ThemedText
                    type="callout"
                    numberOfLines={2}
                    style={[styles.detailText, styles.tabular]}
                  >
                    {`${firstStart}  ${firstTitle}`}
                  </ThemedText>
                </View>
                {firstLocation === undefined ? null : (
                  <ThemedText
                    type="footnote"
                    tone="secondary"
                    numberOfLines={1}
                    style={styles.firstLocation}
                  >
                    {firstLocation}
                  </ThemedText>
                )}
              </View>
            </EventRowSurface>
          ) : null}
        </View>

        <Separator color={stageBorder} />
        <View style={styles.footer}>
          <ThemedText type="label" tone="action">
            {openLabel}
          </ThemedText>
          <Icon
            ios="chevron.right"
            android="arrow_forward"
            size={IconSize.small}
            color={theme.actionText}
            scaling="fixed"
          />
        </View>
      </Pressable>
    </View>
  )
}

export type HomeNowStageHolidayProps = {
  message: string
  updatedText: string | undefined
}

// Extended holiday / 14+ days empty: one serene neutral stage confirming the
// timetable is synced and fresh so a break-time import feels complete.
export function HomeNowStageHoliday({
  message,
  updatedText,
}: HomeNowStageHolidayProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const stageSurface =
    scheme === "dark" ? theme.surfaceGrouped : theme.calendarChrome
  const stageBorder =
    scheme === "dark" ? theme.separator : theme.calendarGridLine

  return (
    <View
      testID="home-holiday-stage"
      style={[
        styles.stage,
        styles.holidayBody,
        { backgroundColor: stageSurface, borderColor: stageBorder },
      ]}
    >
      <ThemedText type="headline">{message}</ThemedText>
      {updatedText === undefined ? null : (
        <ThemedText testID="home-updated" type="footnote" tone="secondary">
          {`${t("home.stage.holidaySynced")} (${updatedText})`}
        </ThemedText>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  menu: { alignSelf: "stretch" },
  stage: {
    borderRadius: Radii.medium,
    borderWidth: 1,
    overflow: "hidden",
    ...(Platform.OS === "ios" ? { borderCurve: "continuous" as const } : {}),
  },
  pressable: { alignSelf: "stretch" },
  pressed: { opacity: StateOpacity.pressed },
  body: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  holidayBody: {
    padding: Spacing.three,
    gap: Spacing.one,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  statusStacked: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: Spacing.half,
  },
  statusLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    flexShrink: 1,
  },
  details: {
    gap: Spacing.one + Spacing.half,
    marginTop: Spacing.half,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  detailText: { flex: 1, minWidth: 0 },
  firstPreview: {
    gap: Spacing.half,
    marginTop: Spacing.one,
  },
  firstLocation: {
    paddingStart: Spacing.three,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: Spacing.two,
  },
  footerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    flex: 1,
  },
  tabular: { fontVariant: ["tabular-nums"] },
})
