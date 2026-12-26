import { useRouter } from "expo-router"
import { useTranslation } from "react-i18next"
import { Pressable, StyleSheet, View } from "react-native"

import {
  Icon,
  joinRowName,
  type MaterialGlyph,
  PlainRow,
  PlainRowTextStart,
  Separator,
  ThemedText,
} from "@/design"
import {
  type AppLocale,
  type EventDetails,
  toDateShown,
} from "@/features/calendar/data"
import { EventChecklist } from "@/features/event-checklists"
import {
  type EffectiveSubject,
  subjectEditorRoute,
} from "@/features/subject-customization"
import { ColorDotSize, ListGeometry, Radii, Spacing, useTheme } from "@/theme"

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

// The details of Android, for a class and for a personal event: one plain page. The title
// with the color of the event and its time, one row for each fact, a line, then the tasks.
// What the student does stands apart from what the page says. iPhone keeps its cards:
// event-details-content.tsx.
export function EventDetailsContentAndroid({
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
  const calendarName = useNameOfSeveralCalendars(event)
  return (
    <>
      <TitleBlock
        event={event}
        isExam={isExam}
        locale={locale}
        zone={displayZone}
      />
      {event.location ? (
        <ValueRow
          testID="event-details-location"
          glyph="location_on"
          label={t("eventDetails.location")}
          value={event.location}
        />
      ) : null}
      {event.teachers.length > 0 ? (
        <ValueRow
          testID="event-details-teachers"
          glyph="group"
          label={t("eventDetails.teachers")}
          value={event.teachers.join("\n")}
        />
      ) : null}
      {calendarName ? (
        <ValueRow
          testID="event-details-calendar"
          glyph="calendar_today"
          label={t("eventDetails.calendarName")}
          value={calendarName}
        />
      ) : null}
      {event.description ? (
        <PlainRow
          compact
          testID="event-details-notes"
          leading={
            // The heading of the text for a screen reader. It stands on the icon and not
            // around the text, whose links are then read one by one.
            <View
              accessible
              accessibilityRole="header"
              accessibilityLabel={t("eventDetails.description")}
              testID="event-details-notes-heading"
            >
              <RowIcon glyph="notes" />
            </View>
          }
        >
          <LinkedText text={event.description} />
        </PlainRow>
      ) : null}
      {subject ? <SubjectNoteRow subject={subject} /> : null}
      <EventChecklist
        eventUid={event.id}
        date={toDateShown(event, displayZone)}
        series={event.series}
        isAway={isAway}
        eventColor={event.color}
        before={
          <View style={styles.beforeTasks}>
            <Separator testID="event-details-tasks-separator" />
          </View>
        }
        onReorderActiveChange={onChecklistReorderActiveChange}
        onUnsavedText={onUnsavedText}
      />
      <UpdatedLine
        event={event}
        locale={locale}
        zone={displayZone}
        style={styles.updated}
      />
    </>
  )
}

function RowIcon({ glyph }: { glyph: MaterialGlyph }) {
  const theme = useTheme()
  return (
    <Icon
      android={glyph}
      size={ListGeometry.android.leadingIcon}
      color={theme.textSecondary}
      scaling="fixed"
    />
  )
}

/** The icon says what the value is; the screen reader says it in words. */
function ValueRow({
  glyph,
  label,
  value,
  testID,
}: {
  glyph: MaterialGlyph
  label: string
  value: string
  testID: string
}) {
  return (
    <PlainRow compact testID={testID} leading={<RowIcon glyph={glyph} />}>
      <ThemedText selectable accessibilityLabel={joinRowName([label, value])}>
        {value}
      </ThemedText>
    </PlainRow>
  )
}

function TitleBlock({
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
    <View style={styles.titleBlock}>
      <PlainRow
        compact
        testID="event-details-hero"
        firstLine="detailTitle"
        leading={
          <View
            testID="event-details-accent"
            style={[styles.swatch, { backgroundColor: accentColor }]}
          />
        }
      >
        <EventName event={event} />
        <View style={styles.when}>
          <EventWhen
            event={event}
            locale={locale}
            zone={zone}
            startsWithCapital
            timeType="headline"
          />
          <EventRepeat event={event} locale={locale} />
        </View>
        <EventLabels
          isCanceled={event.canceled}
          isExam={isExam}
          tags={event.tags}
        />
      </PlainRow>
    </View>
  )
}

/** The note of the course opens its editor. */
function SubjectNoteRow({ subject }: { subject: EffectiveSubject }) {
  const { t } = useTranslation()
  const theme = useTheme()
  const router = useRouter()
  const note = subject.note?.trim()
  if (!note) return null
  return (
    <Pressable
      testID="event-subject-note-row"
      accessibilityRole="button"
      accessibilityHint={t("subjects.row.hint")}
      android_ripple={{ color: theme.ripple, foreground: true }}
      onPress={() => router.push(subjectEditorRoute(subject.key))}
    >
      <PlainRow compact leading={<RowIcon glyph="sticky_note_2" />}>
        <ThemedText>{note}</ThemedText>
        <ThemedText type="callout" tone="secondary">
          {t("subjects.eventNote.title")}
        </ThemedText>
      </PlainRow>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  titleBlock: { paddingTop: Spacing.one },
  swatch: {
    width: ColorDotSize.large,
    height: ColorDotSize.large,
    borderRadius: Radii.small,
  },
  when: { paddingTop: Spacing.one, gap: Spacing.one },
  // As far below the last fact as the facts stand from each other.
  beforeTasks: {
    marginStart: PlainRowTextStart,
    marginEnd: ListGeometry.rowPaddingHorizontal,
    marginTop: Spacing.twoHalf,
    marginBottom: Spacing.two,
  },
  updated: {
    paddingStart: PlainRowTextStart,
    paddingEnd: ListGeometry.rowPaddingHorizontal,
    paddingTop: Spacing.three,
  },
})
