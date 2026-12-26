import * as WebBrowser from "expo-web-browser"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import { StyleSheet, type TextStyle, View } from "react-native"

import { Badge, Icon, ThemedText, type ThemedTextType } from "@/design"
import {
  effectiveCalendarName,
  useUserCalendars,
} from "@/features/calendar-sources"
import {
  type AppLocale,
  capitalized,
  displayEventTitle,
  type EventDetails,
  type EventDetailsTag,
  formatEventDateRange,
  formatFullDateTime,
  formatFullDay,
  formatTimeRange,
  repeatText,
} from "@/features/calendar/data"
import type { EffectiveSubject } from "@/features/subject-customization"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import {
  IconSize,
  Radii,
  resolveEventAppearance,
  Spacing,
  TypeRamp,
  useTheme,
} from "@/theme"

import { resolveTagIcon } from "./event-tag-icon"

// What the two pages of the details say with the same words: the cards of iPhone
// (event-details-content.tsx) and the plain page of Android
// (event-details-content-android.tsx).

export type EventDetailsContentProps = {
  event: EventDetails
  /** A synced event's course (subject customization); absent otherwise. */
  subject?: EffectiveSubject | undefined
  /** The event counts as an exam: the title carries a plain "Exam" badge. */
  isExam?: boolean | undefined
  locale: AppLocale
  displayZone: string
  /** The date is missing: nothing can be done with its tasks. */
  isAway?: boolean | undefined
  /** A checklist row was lifted (true) or let go (false). */
  onChecklistReorderActiveChange?: ((active: boolean) => void) | undefined
  /** Whether a text that the student typed goes away with the details. */
  onUnsavedText?: ((isUnsaved: boolean) => void) | undefined
}

/** The calendar of the event, named only when the student holds several. */
export function useNameOfSeveralCalendars({
  userCalendarId,
}: EventDetails): string | undefined {
  const { t } = useTranslation()
  const calendars = useUserCalendars()
  const held =
    calendars.length < 2
      ? undefined
      : calendars.find((calendar) => calendar.id === userCalendarId)
  return (
    held && effectiveCalendarName(held.name, t("userCalendars.namePlaceholder"))
  )
}

/** The color of the event, dark or light enough for a swatch on the page. */
export function useEventAccentColor(event: EventDetails): string {
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  return resolveEventAppearance({
    color: event.color,
    scheme,
    increasedContrast,
  }).accent
}

/** The name of the class, crossed out when the class is cancelled. */
export function EventName({ event }: { event: EventDetails }) {
  const { t } = useTranslation()
  return (
    <ThemedText
      type="detailTitle"
      selectable
      tone={event.canceled ? "secondary" : "primary"}
      style={event.canceled && styles.canceledName}
    >
      {displayEventTitle(event.title, t("calendar.event.noTitle"))}
    </ThemedText>
  )
}

/** The day, then the time, as strong as it or stronger, then its quieter length. */
export function EventWhen({
  event,
  locale,
  zone,
  startsWithCapital = false,
  timeType = "body",
}: {
  event: EventDetails
  locale: AppLocale
  zone: string
  startsWithCapital?: boolean
  timeType?: ThemedTextType
}) {
  const { t } = useTranslation()
  const uses24HourClock = useUses24HourClock()
  const { day, time, duration } = eventWhenLines(
    event,
    locale,
    zone,
    uses24HourClock,
    t,
  )
  return (
    <View style={styles.when}>
      <ThemedText>
        {startsWithCapital ? capitalized(day, locale) : day}
      </ThemedText>
      <ThemedText
        type={time ? timeType : "body"}
        tone={time ? "primary" : "secondary"}
      >
        {time}
        {time && duration ? " " : null}
        {duration ? <ThemedText tone="secondary">{duration}</ThemedText> : null}
      </ThemedText>
    </View>
  )
}

/** How the event repeats, under its time. Nothing for an event that shows once. */
export function EventRepeat({
  event: { series },
  locale,
}: {
  event: EventDetails
  locale: AppLocale
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  if (!series) return null
  return (
    <View style={styles.repeat} testID="event-details-repeat">
      <View style={styles.repeatIcon}>
        <Icon
          ios="repeat"
          android="repeat"
          size={IconSize.small}
          color={theme.textSecondary}
          scaling="text"
        />
      </View>
      <View style={styles.repeatText}>
        <ThemedText tone="secondary">
          {repeatText(t, locale, series.rule)}
        </ThemedText>
        {series.isChanged ? (
          <ThemedText type="footnote" tone="secondary">
            {t("personalEvents.repeat.changed")}
          </ThemedText>
        ) : null}
      </View>
    </View>
  )
}

// Two "when" lines, as Apple Calendar draws them: the day on the first line,
// the time range then its length on the second. An all-day event reads "All day"; a
// timed event crossing midnight keeps its full range on line one.
function eventWhenLines(
  event: Pick<EventDetails, "startsAt" | "endsAt" | "allDay">,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
  t: TFunction,
): { day: string; time?: string; duration?: string } {
  const { startsAt, endsAt, allDay } = event
  if (allDay) {
    return {
      day: formatEventDateRange(startsAt, endsAt, locale, true, zone),
      time: t("eventDetails.allDay"),
    }
  }
  const duration = formatDuration(endsAt.getTime() - startsAt.getTime(), t)
  const sameDay =
    formatFullDay(startsAt, locale, zone) ===
    formatFullDay(endsAt, locale, zone)
  if (!sameDay) {
    return {
      day: formatEventDateRange(
        startsAt,
        endsAt,
        locale,
        false,
        zone,
        uses24HourClock,
      ),
      duration,
    }
  }
  return {
    day: formatFullDay(startsAt, locale, zone),
    time: formatTimeRange(startsAt, endsAt, locale, zone, uses24HourClock),
    // One piece: large text would otherwise break it into "(1 h" and "30)".
    ...(duration.length > 0 && {
      duration: `(${duration.replaceAll(" ", "\u00A0")})`,
    }),
  }
}

function formatDuration(milliseconds: number, t: TFunction): string {
  const totalMinutes = Math.round(milliseconds / 60_000)
  if (totalMinutes <= 0) return ""
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return t("eventDetails.duration.minutes", { minutes })
  if (minutes === 0) return t("eventDetails.duration.hours", { hours })
  return t("eventDetails.duration.hoursMinutes", { hours, minutes })
}

/** The badges and the tags of the calendar, on as many lines as they need. */
export function EventLabels({
  isCanceled,
  isExam,
  tags,
}: {
  isCanceled: boolean
  isExam: boolean
  tags: EventDetailsTag[]
}) {
  const { t } = useTranslation()
  if (!isCanceled && !isExam && tags.length === 0) return null
  return (
    <View style={styles.tagRow}>
      {isCanceled ? (
        <Badge
          testID="event-details-canceled-badge"
          label={t("home.agenda.canceled")}
          tone="neutral"
          size="small"
          accessibilityLabel={t("home.agenda.canceled")}
        />
      ) : null}
      {isExam ? (
        <Badge
          testID="event-details-exam-badge"
          label={t("eventDetails.exam.badge")}
          tone="brand"
          size="small"
          icon={{ ios: "graduationcap.fill", android: "school" }}
          accessibilityLabel={t("eventDetails.exam.badge")}
        />
      ) : null}
      <EventTags tags={tags} />
    </View>
  )
}

function EventTags({ tags }: { tags: EventDetailsTag[] }) {
  if (tags.length === 0) return null

  const occurrences = new Map<string, number>()

  return (
    <>
      {tags.map((tag) => {
        const valueKey = `${tag.name}\u0000${tag.color}\u0000${tag.icon}`
        const occurrence = occurrences.get(valueKey) ?? 0
        occurrences.set(valueKey, occurrence + 1)

        return <TagPill key={`${valueKey}\u0000${occurrence}`} tag={tag} />
      })}
    </>
  )
}

// The tag's own colour is arbitrary (feed-supplied), so the pill takes the same
// contrast-resolved surface/foreground pair as an event tile: a soft tint,
// legible in both schemes and at 7:1 under increased contrast. No outline.
function TagPill({ tag }: { tag: EventDetailsTag }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  const appearance = resolveEventAppearance({
    color: tag.color,
    scheme,
    increasedContrast,
  })
  const icon = resolveTagIcon(tag.icon)
  return (
    <View
      testID="event-details-tag"
      style={[styles.tag, { backgroundColor: appearance.surface }]}
    >
      {icon !== undefined && (
        <Icon
          ios={icon.ios}
          android={icon.android}
          size={TypeRamp.footnote.style.fontSize ?? IconSize.small}
          color={appearance.foreground}
          scaling="text"
          testID="event-details-tag-icon"
        />
      )}
      <ThemedText type="footnote" style={{ color: appearance.foreground }}>
        {tag.name}
      </ThemedText>
    </View>
  )
}

// http(s) links in a description (Zoom, Teams, Moodle) open in the in-app
// browser tinted with the brand; the rest of the text stays selectable.
const URL_PATTERN = /https?:\/\/[^\s<>"]+/g
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/

function splitLinks(
  text: string,
): { text: string; url: boolean; start: number }[] {
  const parts: { text: string; url: boolean; start: number }[] = []
  let cursor = 0
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = match[0].replace(TRAILING_PUNCTUATION, "")
    const start = match.index
    if (start > cursor)
      parts.push({ text: text.slice(cursor, start), url: false, start: cursor })
    parts.push({ text: url, url: true, start })
    cursor = start + url.length
  }
  if (cursor < text.length)
    parts.push({ text: text.slice(cursor), url: false, start: cursor })
  return parts
}

export function LinkedText({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <ThemedText selectable testID="event-details-description">
      {splitLinks(text).map((part) =>
        part.url ? (
          <ThemedText
            key={part.start}
            accessibilityRole="link"
            tone="action"
            style={styles.link}
            onPress={() =>
              void WebBrowser.openBrowserAsync(part.text, {
                controlsColor: theme.primary,
              }).catch(() => undefined)
            }
          >
            {part.text}
          </ThemedText>
        ) : (
          part.text
        ),
      )}
    </ThemedText>
  )
}

/** When a synced event was last read. A personal event has no such line. */
export function UpdatedLine({
  event,
  locale,
  zone,
  style,
}: {
  event: EventDetails
  locale: AppLocale
  zone: string
  style: TextStyle
}) {
  const { t } = useTranslation()
  const uses24HourClock = useUses24HourClock()
  if (event.kind === "personal") return null
  return (
    <ThemedText
      type="footnote"
      tone="secondary"
      style={style}
      testID="event-details-updated"
    >
      {t("eventDetails.updated", {
        date: formatFullDateTime(
          event.exportedAt,
          locale,
          zone,
          uses24HourClock,
        ),
      })}
    </ThemedText>
  )
}

const styles = StyleSheet.create({
  canceledName: { textDecorationLine: "line-through" },
  when: { gap: Spacing.half },
  repeat: { flexDirection: "row", gap: Spacing.two },
  // In the middle of the first line.
  repeatIcon: {
    height: TypeRamp.body.style.lineHeight,
    justifyContent: "center",
  },
  repeatText: { flex: 1, gap: Spacing.half },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.half,
    borderRadius: Radii.pill,
    borderCurve: "continuous",
  },
  link: { textDecorationLine: "underline" },
})
