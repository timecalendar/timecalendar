import type { TFunction } from "i18next"
import { Fragment, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import {
  EventAccentBar,
  EventRowSurface,
  joinRowName,
  ThemedText,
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
import { homeEventOpenLabel } from "@/features/home/ui/event-accessibility"
import {
  ListGeometry,
  MinTouchTarget,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import {
  AGENDA_COLUMN_GAP,
  type AgendaColumns,
  type AgendaRowTime,
} from "./agenda-columns"
import {
  type HomeEventCommands,
  HomeEventMenu,
  useHomeEventMenuTrigger,
} from "./home-event-menu"

export type HomeAgendaRowProps = {
  event: CalendarEvent
  time: AgendaRowTime
  columns: AgendaColumns
  /** A finished event, shown muted when earlier events are expanded. */
  past?: boolean
  /** The canonical exam detector's verdict: the detail line says "Exam". */
  exam?: boolean
  /** Prefix for testIDs when an event could appear in more than one list. */
  testIDPrefix?: string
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

type DetailPart = {
  key: "status" | "exam" | "place" | "personal"
  text: string
}

function rowCopy(
  t: TFunction,
  event: CalendarEvent,
  time: AgendaRowTime,
  exam: boolean,
  progress: ChecklistProgress | undefined,
) {
  const times = timeLabels(event, time, t("home.agenda.allDay"))
  const status = event.canceled ? t("home.agenda.canceled") : undefined
  const examText = exam ? t("home.agenda.exam") : undefined
  const personal =
    event.identity.source === "personal" ? t("home.agenda.personal") : undefined
  const place =
    event.location !== undefined && event.location.length > 0
      ? event.location
      : undefined
  const parts: { key: DetailPart["key"]; text: string | undefined }[] = [
    { key: "status", text: status },
    { key: "exam", text: examText },
    { key: "place", text: place },
    { key: "personal", text: personal },
  ]
  const detail = parts.filter(
    (part): part is DetailPart => part.text !== undefined,
  )
  return {
    times,
    title: displayEventTitle(event.title, t("calendar.event.noTitle")),
    detail,
    accessibilityLabel: joinRowName([
      status,
      examText,
      personal,
      homeEventOpenLabel(t, event, times.spoken, progress),
    ]),
  }
}

type RowCopy = ReturnType<typeof rowCopy>

// One calm open-canvas agenda row (used for Later today, Still today, all-day
// events, and expanded earlier classes). Tapping opens Event Details; a long
// press opens the native actions menu.
export function HomeAgendaRow({
  event,
  time,
  columns,
  past = false,
  exam = false,
  testIDPrefix = "home",
  progress,
  commands,
}: HomeAgendaRowProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { menuRef, onLongPress, androidMenuMounted, closeAndroidMenu } =
    useHomeEventMenuTrigger()
  const copy = rowCopy(t, event, time, exam, progress)
  const allDay = time.kind === "allDay"
  const ios = Platform.OS === "ios"

  return (
    <HomeEventMenu
      event={event}
      commands={commands}
      menuRef={menuRef}
      androidMenuMounted={androidMenuMounted}
      onCloseAndroidMenu={closeAndroidMenu}
      testID={`${testIDPrefix}-menu-${event.id}`}
      style={styles.menu}
    >
      <EventRowSurface
        eventColor={event.color}
        testID={`${testIDPrefix}-row-${event.id}`}
      >
        <Pressable
          testID={`${testIDPrefix}-event-${event.id}`}
          accessibilityRole="button"
          accessibilityLabel={copy.accessibilityLabel}
          accessibilityHint={t("home.event.hint.details")}
          onPress={() => commands.open(event)}
          onLongPress={onLongPress}
          android_ripple={ios ? undefined : { color: theme.ripple }}
          style={({ pressed }) => [
            styles.row,
            allDay ? styles.allDayRow : styles.timedRow,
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
            testID={`${testIDPrefix}-row-${event.id}-bar`}
            muted={event.canceled || past}
            variant={event.identity.source === "personal" ? "outline" : "solid"}
          />
          <RowBody
            copy={copy}
            stacked={columns.stacked}
            singleLine={allDay && !columns.stacked}
            canceled={event.canceled}
            past={past}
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
}: {
  copy: RowCopy
  stacked: boolean
  singleLine: boolean
  canceled: boolean
  past: boolean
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
      {copy.detail.length === 0 ? null : <DetailLine parts={copy.detail} />}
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
  const theme = useTheme()
  const primary = muted ? theme.textSecondary : theme.text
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
          style={{ color: theme.textSecondary }}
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
              style={[styles.tabular, { color: theme.textSecondary }]}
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
  const theme = useTheme()
  const color = canceled || muted ? theme.textSecondary : theme.text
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

function DetailLine({ parts }: { parts: readonly DetailPart[] }) {
  return (
    <RowSecondaryText numberOfLines={1}>
      {parts.map((part, index) => (
        <Fragment key={part.key}>
          {index === 0 ? null : DETAIL_SEPARATOR}
          {part.key === "status" ? (
            <ThemedText type="callout" tone="destructive">
              {part.text}
            </ThemedText>
          ) : (
            part.text
          )}
        </Fragment>
      ))}
    </RowSecondaryText>
  )
}

const DETAIL_SEPARATOR = ", "

function RowSecondaryText({
  numberOfLines,
  children,
}: {
  numberOfLines: number
  children: ReactNode
}) {
  const theme = useTheme()
  return (
    <ThemedText
      type="callout"
      numberOfLines={numberOfLines}
      style={{ color: theme.textSecondary }}
    >
      {children}
    </ThemedText>
  )
}

const styles = StyleSheet.create({
  menu: { alignSelf: "stretch" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: AGENDA_COLUMN_GAP,
    minHeight: MinTouchTarget,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  },
  timedRow: { paddingVertical: Spacing.twoHalf },
  allDayRow: { paddingVertical: Spacing.two, alignItems: "center" },
  pressed: { opacity: StateOpacity.pressed },
  time: { paddingTop: Spacing.half },
  tabular: { fontVariant: ["tabular-nums"] },
  body: { flex: 1, minWidth: 0, gap: Spacing.half },
  struck: { textDecorationLine: "line-through" },
  trailing: { paddingTop: Spacing.half },
})
