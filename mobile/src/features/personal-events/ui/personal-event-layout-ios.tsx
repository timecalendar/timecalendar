import { StyleSheet, View } from "react-native"

import {
  ErrorNotice,
  EventAccentBar,
  EventRowSurface,
  ListCell,
  ListRow,
  ListSection,
} from "@/design"
import { PageRhythm, Spacing } from "@/theme"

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

      <View style={styles.event}>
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

const styles = StyleSheet.create({
  failure: { marginBottom: Spacing.three },
  event: {
    flexDirection: "row",
    gap: Spacing.two + Spacing.half,
    marginBottom: PageRhythm.sectionGap,
  },
  bar: { flexDirection: "row" },
  cards: { flex: 1, gap: Spacing.twoHalf },
  card: { marginBottom: 0 },
})
