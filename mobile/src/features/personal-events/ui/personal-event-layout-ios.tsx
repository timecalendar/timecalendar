import { StyleSheet, View } from "react-native"

import { useIosMenuRowIndent } from "@/components/chrome"
import {
  ErrorNotice,
  EventAccentBar,
  EventRowSurface,
  ListCell,
  ListRow,
  ListSection,
  ListSectionFooter,
} from "@/design"
import { ListGeometry, PageRhythm, Spacing } from "@/theme"

import type { PersonalEventLayoutProps } from "./personal-event-layout"

// The cards of the calendar of the system. The name and the hours are the event itself:
// its bar runs beside them, as in its details.
export function PersonalEventLayoutIos({
  eventColor,
  failure,
  notice,
  title,
  location,
  start,
  end,
  timeNote,
  repeat,
  color,
  notes,
  deletion,
}: PersonalEventLayoutProps) {
  return (
    <>
      {failure ? (
        <ErrorNotice
          testID="personal-event-form-error"
          message={failure}
          compact
          style={styles.failure}
        />
      ) : null}
      {notice}

      <View style={[styles.event, timeNote ? null : styles.eventEnd]}>
        <EventRowSurface eventColor={eventColor} style={styles.bar}>
          <EventAccentBar testID="personal-event-bar" size="large" />
        </EventRowSurface>
        <View style={styles.cards}>
          <ListSection
            testID="personal-event-section-details"
            style={styles.card}
          >
            <ListCell testID="personal-event-title-cell">{title}</ListCell>
            <ListCell testID="personal-event-location-cell">
              {location}
            </ListCell>
          </ListSection>
          <ListSection testID="personal-event-section-time" style={styles.card}>
            <ListCell testID="personal-event-start-cell">{start}</ListCell>
            <ListCell testID="personal-event-end-cell">{end}</ListCell>
          </ListSection>
        </View>
      </View>
      {timeNote ? (
        <View style={styles.timeNote}>
          <ListSectionFooter
            testID="personal-event-section-time-footer"
            text={timeNote}
          />
        </View>
      ) : null}

      {repeat ? <RepeatSection {...repeat} /> : null}

      <ListSection testID="personal-event-section-color">
        <ListCell testID="personal-event-color-cell">{color}</ListCell>
      </ListSection>

      <ListSection testID="personal-event-section-notes">
        <ListCell testID="personal-event-notes-cell">{notes}</ListCell>
      </ListSection>

      {deletion ? (
        <ListSection testID="personal-event-section-delete">
          <ListRow testID="personal-event-delete" destructive {...deletion} />
        </ListSection>
      ) : null}
    </>
  )
}

/** Its lines have an icon: all the rest stands under their names. */
function RepeatSection({
  line,
  notes,
  end,
}: NonNullable<PersonalEventLayoutProps["repeat"]>) {
  const indent = useIosMenuRowIndent()
  const leadingWidth = indent > 0 ? indent - ListGeometry.leadingGap : undefined
  const hasFooter = notes !== null || end?.note
  return (
    <ListSection
      testID="personal-event-section-repeat"
      footer={
        hasFooter ? (
          <View style={{ paddingStart: indent }}>
            {notes}
            {end?.note}
          </View>
        ) : undefined
      }
    >
      <ListCell
        testID="personal-event-repeat-cell"
        padded={false}
        leadingWidth={leadingWidth}
      >
        {line}
      </ListCell>
      {end ? (
        <ListCell
          testID="personal-event-repeat-end-cell"
          padded={false}
          leadingWidth={leadingWidth}
        >
          {end.line}
        </ListCell>
      ) : null}
      {end?.value ? (
        <ListCell
          testID="personal-event-repeat-end-value-cell"
          leadingWidth={leadingWidth}
        >
          <View style={{ paddingStart: indent }}>{end.value}</View>
        </ListCell>
      ) : null}
      {end?.lastClass}
    </ListSection>
  )
}

const styles = StyleSheet.create({
  failure: { marginBottom: Spacing.three },
  event: {
    flexDirection: "row",
    gap: Spacing.two + Spacing.half,
  },
  eventEnd: { marginBottom: PageRhythm.sectionGap },
  // Under the cards, not under their bar.
  timeNote: { marginStart: Spacing.three, marginBottom: PageRhythm.sectionGap },
  bar: { flexDirection: "row" },
  cards: { flex: 1, gap: Spacing.twoHalf },
  card: { marginBottom: 0 },
})
