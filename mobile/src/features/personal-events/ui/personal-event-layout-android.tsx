import { StyleSheet, View } from "react-native"

import {
  ErrorNotice,
  FormActionRow,
  FormGroup,
  FormRow,
  ThemedText,
} from "@/design"
import { Spacing } from "@/theme"

import type { PersonalEventLayoutProps } from "./personal-event-layout"

// Material's full-screen form: the title is the headline, then one line per field, each
// behind its icon on the plain page.
export function PersonalEventLayoutAndroid({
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

      <FormGroup first testID="personal-event-section-details">
        <FormRow testID="personal-event-title-cell">{title}</FormRow>
      </FormGroup>
      <FormGroup testID="personal-event-section-time">
        <FormRow icon="schedule" testID="personal-event-start-cell">
          {start}
        </FormRow>
        <FormRow testID="personal-event-end-cell">{end}</FormRow>
        {timeNote ? (
          <FormRow>
            <ThemedText
              testID="personal-event-section-time-footer"
              type="small"
              tone="secondary"
            >
              {timeNote}
            </ThemedText>
          </FormRow>
        ) : null}
        {repeat?.line}
        {repeat ? (
          <View accessibilityLiveRegion="polite">
            {repeat.notes ? <FormRow>{repeat.notes}</FormRow> : null}
          </View>
        ) : null}
        {repeat?.end?.line}
        {repeat ? (
          <View accessibilityLiveRegion="polite">
            {repeat.end?.note ? <FormRow>{repeat.end.note}</FormRow> : null}
          </View>
        ) : null}
      </FormGroup>
      <FormGroup testID="personal-event-section-place">
        <FormRow icon="location_on" testID="personal-event-location-cell">
          {location}
        </FormRow>
      </FormGroup>
      <FormGroup testID="personal-event-section-color">
        <FormRow icon="palette" testID="personal-event-color-cell">
          {color}
        </FormRow>
      </FormGroup>
      <FormGroup testID="personal-event-section-notes">
        <FormRow icon="notes" multiline testID="personal-event-notes-cell">
          {notes}
        </FormRow>
      </FormGroup>
      {deletion ? (
        <FormGroup testID="personal-event-section-delete">
          <FormActionRow
            testID="personal-event-delete"
            icon="delete"
            destructive
            {...deletion}
          />
        </FormGroup>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  failure: { margin: Spacing.three, marginTop: Spacing.two },
})
