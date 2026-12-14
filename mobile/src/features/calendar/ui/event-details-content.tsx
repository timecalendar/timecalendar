import type { SFSymbol } from "expo-symbols"
import * as WebBrowser from "expo-web-browser"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, View } from "react-native"

import {
  Badge,
  Icon,
  ListCell,
  type MaterialGlyph,
  ListSection,
  ThemedText,
} from "@/design"
import {
  effectiveCalendarName,
  useUserCalendars,
} from "@/features/calendar-sources"
import {
  type AppLocale,
  displayEventTitle,
  type EventDetails,
  type EventDetailsTag,
  formatEventDateRange,
  formatFullDateTime,
  formatFullDay,
  formatTimeRange,
} from "@/features/calendar/data"
import { EventChecklist } from "@/features/event-checklists"
import {
  type EffectiveSubject,
  EventSubjectNoteSection,
} from "@/features/subject-customization"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import {
  IconSize,
  ListGeometry,
  Radii,
  resolveEventAppearance,
  Spacing,
  TypeRamp,
  useTheme,
} from "@/theme"

import { resolveTagIcon } from "./event-tag-icon"

// The event-details canvas on the inset-grouped surface, Apple Calendar style:
// an unboxed hero (accent bar, title, when, tags), then grouped cards for the
// details (location, calendar, teachers), the subject note when one is saved,
// the description, and the checklist, closed by a quiet "Updated …" footnote
// for a synced event.
export function EventDetailsContent({
  event,
  subject,
  isExam = false,
  locale,
  displayZone,
  onChecklistReorderActiveChange,
}: {
  event: EventDetails
  /** A synced event's course (subject customization); absent otherwise. */
  subject?: EffectiveSubject | undefined
  /** The event counts as an exam: the hero shows a plain "Exam" badge. */
  isExam?: boolean | undefined
  locale: AppLocale
  displayZone: string
  /** A checklist row was lifted (true) or let go (false). */
  onChecklistReorderActiveChange?: ((active: boolean) => void) | undefined
}) {
  const { t } = useTranslation()
  const uses24HourClock = useUses24HourClock()
  const description =
    event.description !== undefined && event.description.length > 0
      ? event.description
      : undefined

  return (
    <>
      <Hero event={event} isExam={isExam} locale={locale} zone={displayZone} />
      <EventInfo event={event} />
      {subject !== undefined && <EventSubjectNoteSection subject={subject} />}
      {description !== undefined && (
        <ListSection
          title={t("eventDetails.description")}
          testID="event-details-notes"
        >
          <ListCell testID="event-details-notes-cell">
            <LinkedText text={description} />
          </ListCell>
        </ListSection>
      )}
      <EventChecklist
        eventUid={event.id}
        eventColor={event.color}
        onReorderActiveChange={onChecklistReorderActiveChange}
      />
      {event.kind !== "personal" && (
        <ThemedText
          type="footnote"
          tone="secondary"
          style={styles.footer}
          testID="event-details-updated"
        >
          {t("eventDetails.updated", {
            date: formatFullDateTime(
              event.exportedAt,
              locale,
              displayZone,
              uses24HourClock,
            ),
          })}
        </ThemedText>
      )}
    </>
  )
}

// The details card — location, the source calendar (named only when the
// student holds several), the teachers — or nothing when none applies.
function EventInfo({ event }: { event: EventDetails }) {
  const { t } = useTranslation()
  const calendars = useUserCalendars()
  const heldCalendar =
    calendars.length < 2
      ? undefined
      : calendars.find((calendar) => calendar.id === event.userCalendarId)
  const calendarName =
    heldCalendar === undefined
      ? undefined
      : effectiveCalendarName(
          heldCalendar.name,
          t("userCalendars.namePlaceholder"),
        )
  const location =
    event.location !== undefined && event.location.length > 0
      ? event.location
      : undefined

  if (
    location === undefined &&
    calendarName === undefined &&
    event.teachers.length === 0
  )
    return null

  return (
    <ListSection testID="event-details-info">
      {location !== undefined && (
        <DetailCell
          key="location"
          testID="event-details-location"
          icon={{ ios: "mappin.and.ellipse", android: "location_on" }}
          label={t("eventDetails.location")}
          value={location}
        />
      )}
      {calendarName !== undefined && (
        <DetailCell
          key="calendar"
          testID="event-details-calendar"
          icon={{ ios: "calendar", android: "calendar_today" }}
          label={t("eventDetails.calendarName")}
          value={calendarName}
        />
      )}
      {event.teachers.length > 0 && (
        <DetailCell
          key="teachers"
          testID="event-details-teachers"
          icon={{ ios: "person.2", android: "group" }}
          label={t("eventDetails.teachers")}
          value={event.teachers.join("\n")}
        />
      )}
    </ListSection>
  )
}

// Two "when" lines, as Apple Calendar draws them: the day on the first line,
// the time range and its length muted on the second. An all-day event reads
// "All day"; a timed event crossing midnight keeps its full range on line one.
function eventWhenLines(
  event: Pick<EventDetails, "startsAt" | "endsAt" | "allDay">,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
  t: TFunction,
): [string, string] {
  const { startsAt, endsAt, allDay } = event
  if (allDay) {
    return [
      formatEventDateRange(startsAt, endsAt, locale, true, zone),
      t("eventDetails.allDay"),
    ]
  }
  const duration = formatDuration(endsAt.getTime() - startsAt.getTime(), t)
  const sameDay =
    formatFullDay(startsAt, locale, zone) ===
    formatFullDay(endsAt, locale, zone)
  if (!sameDay) {
    return [
      formatEventDateRange(
        startsAt,
        endsAt,
        locale,
        false,
        zone,
        uses24HourClock,
      ),
      duration,
    ]
  }
  const range = formatTimeRange(startsAt, endsAt, locale, zone, uses24HourClock)
  return [
    formatFullDay(startsAt, locale, zone),
    duration.length > 0 ? `${range} (${duration})` : range,
  ]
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

function Hero({
  event,
  isExam,
  locale,
  zone,
}: {
  event: EventDetails
  isExam: boolean
  locale: AppLocale
  zone: string
}) {
  const { t } = useTranslation()
  const uses24HourClock = useUses24HourClock()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  const accentColor = resolveEventAppearance({
    color: event.color,
    scheme,
    increasedContrast,
  }).accent
  const [day, time] = eventWhenLines(event, locale, zone, uses24HourClock, t)

  return (
    <View testID="event-details-hero" style={styles.hero}>
      <View
        testID="event-details-accent"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.accent, { backgroundColor: accentColor }]}
      />
      <View style={styles.heroText}>
        <ThemedText type="title2" selectable>
          {displayEventTitle(event.title, t("calendar.event.noTitle"))}
        </ThemedText>
        <View style={styles.when}>
          <ThemedText type="headline">{day}</ThemedText>
          <ThemedText tone="secondary">{time}</ThemedText>
        </View>
        {isExam || event.tags.length > 0 ? (
          <View style={styles.tagRow}>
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
            <EventTags tags={event.tags} />
          </View>
        ) : null}
      </View>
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

const DETAIL_ICON =
  Platform.OS === "ios" ? IconSize.large : ListGeometry.android.leadingIcon

// A details row: a leading glyph, the field name as a muted caption, and the
// value. Students copy room numbers and teacher names out of these rows, so the
// value opts into native text selection (G3-Mi4).
function DetailCell({
  testID,
  icon,
  label,
  value,
}: {
  testID: string
  icon: { ios: SFSymbol; android: MaterialGlyph }
  label: string
  value: string
}) {
  const theme = useTheme()
  return (
    <ListCell testID={testID} leadingWidth={DETAIL_ICON}>
      <View style={styles.detail}>
        <View style={styles.detailIcon}>
          <Icon
            ios={icon.ios}
            android={icon.android}
            size={DETAIL_ICON}
            color={theme.textSecondary}
            scaling="fixed"
          />
        </View>
        <View style={styles.detailText}>
          <ThemedText type="footnote" tone="secondary">
            {label}
          </ThemedText>
          <ThemedText selectable>{value}</ThemedText>
        </View>
      </View>
    </ListCell>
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

function LinkedText({ text }: { text: string }) {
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

const styles = StyleSheet.create({
  hero: {
    flexDirection: "row",
    gap: Spacing.three,
    marginBottom: Spacing.five,
    paddingHorizontal: Spacing.one,
  },
  accent: {
    width: Spacing.one,
    borderRadius: Radii.pill,
    borderCurve: "continuous",
  },
  heroText: {
    flex: 1,
    gap: Spacing.two,
  },
  when: { gap: Spacing.half },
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
  detail: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: ListGeometry.leadingGap,
  },
  detailIcon: { paddingTop: Spacing.half },
  detailText: { flex: 1, gap: Spacing.half },
  link: { textDecorationLine: "underline" },
  footer: {
    textAlign: "center",
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  },
})
