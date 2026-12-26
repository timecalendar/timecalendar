import type { SFSymbol } from "expo-symbols"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Icon, ListCell, ListSection, ThemedText } from "@/design"
import {
  type AppLocale,
  type EventDetails,
  toDateShown,
} from "@/features/calendar/data"
import { EventChecklist } from "@/features/event-checklists"
import { EventSubjectNoteSection } from "@/features/subject-customization"
import { IconSize, ListGeometry, Radii, Spacing, useTheme } from "@/theme"

import {
  type EventDetailsContentProps,
  EventLabels,
  EventName,
  EventRepeat,
  EventWhen,
  LinkedText,
  UpdatedLine,
  useEventAccentColor,
  useNameOfSeveralCalendars,
} from "./event-details-parts"

// The event-details canvas of the iPhone, on the inset-grouped surface, Apple Calendar
// style: an unboxed hero (accent bar, title, when, tags), then grouped cards for the
// details (location, calendar, teachers), the subject note when one is saved,
// the description, and the checklist, closed by a quiet "Updated …" footnote
// for a synced event. Android has its own: event-details-content-android.tsx.
export function EventDetailsContent({
  event,
  subject,
  isExam = false,
  locale,
  displayZone,
  isAway,
  onChecklistReorderActiveChange,
  onUnsavedText,
}: EventDetailsContentProps) {
  const { t } = useTranslation()

  return (
    <>
      <Hero event={event} isExam={isExam} locale={locale} zone={displayZone} />
      <EventInfo event={event} />
      {subject !== undefined && <EventSubjectNoteSection subject={subject} />}
      {event.description ? (
        <ListSection
          title={t("eventDetails.description")}
          testID="event-details-notes"
        >
          <ListCell testID="event-details-notes-cell">
            <LinkedText text={event.description} />
          </ListCell>
        </ListSection>
      ) : null}
      <EventChecklist
        eventUid={event.id}
        date={toDateShown(event, displayZone)}
        series={event.series}
        isAway={isAway}
        eventColor={event.color}
        onReorderActiveChange={onChecklistReorderActiveChange}
        onUnsavedText={onUnsavedText}
      />
      <UpdatedLine
        event={event}
        locale={locale}
        zone={displayZone}
        style={styles.footer}
      />
    </>
  )
}

// The details card — location, the source calendar (named only when the
// student holds several), the teachers — or nothing when none applies.
function EventInfo({ event }: { event: EventDetails }) {
  const { t } = useTranslation()
  const calendarName = useNameOfSeveralCalendars(event)

  if (!event.location && !calendarName && event.teachers.length === 0)
    return null

  return (
    <ListSection testID="event-details-info">
      {event.location ? (
        <DetailCell
          key="location"
          testID="event-details-location"
          icon="mappin.and.ellipse"
          label={t("eventDetails.location")}
          value={event.location}
        />
      ) : null}
      {calendarName ? (
        <DetailCell
          key="calendar"
          testID="event-details-calendar"
          icon="calendar"
          label={t("eventDetails.calendarName")}
          value={calendarName}
        />
      ) : null}
      {event.teachers.length > 0 && (
        <DetailCell
          key="teachers"
          testID="event-details-teachers"
          icon="person.2"
          label={t("eventDetails.teachers")}
          value={event.teachers.join("\n")}
        />
      )}
    </ListSection>
  )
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
  const accentColor = useEventAccentColor(event)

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
        <EventName event={event} />
        <EventWhen event={event} locale={locale} zone={zone} />
        <EventRepeat event={event} locale={locale} />
        <EventLabels
          isCanceled={event.canceled}
          isExam={isExam}
          tags={event.tags}
        />
      </View>
    </View>
  )
}

const DETAIL_ICON = IconSize.large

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
  icon: SFSymbol
  label: string
  value: string
}) {
  const theme = useTheme()
  return (
    <ListCell testID={testID} leadingWidth={DETAIL_ICON}>
      <View style={styles.detail}>
        <View style={styles.detailIcon}>
          <Icon
            ios={icon}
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
  detail: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: ListGeometry.leadingGap,
  },
  detailIcon: { paddingTop: Spacing.half },
  detailText: { flex: 1, gap: Spacing.half },
  footer: {
    textAlign: "center",
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  },
})
