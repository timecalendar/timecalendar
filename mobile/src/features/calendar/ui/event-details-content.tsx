import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { ThemedText } from "@/design"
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
} from "@/features/calendar/data"
import { EventChecklist } from "@/features/event-checklists"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import { Radii, resolveEventAppearance, Spacing } from "@/theme"

export function EventDetailsContent({
  event,
  locale,
  displayZone,
}: {
  event: EventDetails
  locale: AppLocale
  displayZone: string
}) {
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

  return (
    <>
      <TitleBlock event={event} locale={locale} zone={displayZone} />
      <EventTags tags={event.tags} />
      <View style={styles.lines}>
        {event.location !== undefined && event.location.length > 0 && (
          <ContentLine
            label={t("eventDetails.location")}
            text={event.location}
            selectable
          />
        )}
        {calendarName !== undefined && (
          <ContentLine
            label={t("eventDetails.calendarName")}
            text={calendarName}
          />
        )}
        {event.teachers.length > 0 && (
          <ContentLine
            label={t("eventDetails.teachers")}
            text={event.teachers.join("\n")}
          />
        )}
        {event.description !== undefined && event.description.length > 0 && (
          <ContentLine
            label={t("eventDetails.description")}
            text={event.description}
            selectable
          />
        )}
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.footer}>
        {t("eventDetails.updated", {
          date: formatFullDateTime(event.exportedAt, locale, displayZone),
        })}
      </ThemedText>
      <EventChecklist eventUid={event.id} />
    </>
  )
}

const ZERO_WIDTH_SPACE = "\u200B"

function TitleBlock({
  event,
  locale,
  zone,
}: {
  event: EventDetails
  locale: AppLocale
  zone: string
}) {
  const { t } = useTranslation()

  return (
    <View style={styles.titleBlock}>
      <View testID="event-details-title-row" style={styles.titleRow}>
        {/* A hidden title-step line sizes the strut, so the dot centers on the
            first title line at every scale and Dynamic Type curve. */}
        <View
          testID="event-details-color-strut"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.strut}
        >
          <ThemedText type="title" style={styles.strutLine}>
            {ZERO_WIDTH_SPACE}
          </ThemedText>
          <View style={[styles.swatch, { backgroundColor: event.color }]} />
        </View>
        <ThemedText type="title" style={styles.title}>
          {displayEventTitle(event.title, t("calendar.event.noTitle"))}
        </ThemedText>
      </View>
      <ThemedText themeColor="textSecondary">
        {formatEventDateRange(
          event.startsAt,
          event.endsAt,
          locale,
          event.allDay,
          zone,
        )}
      </ThemedText>
    </View>
  )
}

function EventTags({ tags }: { tags: EventDetailsTag[] }) {
  if (tags.length === 0) return null

  const occurrences = new Map<string, number>()

  return (
    <View style={styles.tagRow}>
      {tags.map((tag) => {
        const valueKey = `${tag.name}\u0000${tag.color}\u0000${tag.icon}`
        const occurrence = occurrences.get(valueKey) ?? 0
        occurrences.set(valueKey, occurrence + 1)

        return <TagBubble key={`${valueKey}\u0000${occurrence}`} tag={tag} />
      })}
    </View>
  )
}

// The tag's own colour is arbitrary (feed-supplied), so the bubble takes the
// same contrast-resolved surface/foreground pair as an event tile: legible in
// both schemes and at 7:1 under increased contrast.
function TagBubble({ tag }: { tag: EventDetailsTag }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  const appearance = resolveEventAppearance({
    color: tag.color,
    scheme,
    increasedContrast,
  })
  return (
    <View
      testID="event-details-tag"
      style={[
        styles.tag,
        {
          backgroundColor: appearance.surface,
          borderColor: appearance.outline,
        },
      ]}
    >
      <ThemedText type="small" style={{ color: appearance.foreground }}>
        {tag.name}
      </ThemedText>
    </View>
  )
}

// Students copy room numbers and Zoom/Teams/Moodle links out of the location
// and description, so those lines opt into native text selection (G3-Mi4).
function ContentLine({
  label,
  text,
  selectable = false,
}: {
  label: string
  text: string
  selectable?: boolean
}) {
  return (
    <View style={styles.line}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText selectable={selectable}>{text}</ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  titleBlock: {
    gap: Spacing.two,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.two,
  },
  strut: {
    flexDirection: "row",
    alignItems: "center",
  },
  strutLine: { width: 0 },
  swatch: {
    width: Spacing.four,
    height: Spacing.four,
    borderRadius: Radii.small,
  },
  title: {
    flex: 1,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  tag: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lines: {
    gap: Spacing.three,
  },
  line: {
    gap: Spacing.half,
  },
  footer: {
    marginTop: Spacing.two,
  },
})
