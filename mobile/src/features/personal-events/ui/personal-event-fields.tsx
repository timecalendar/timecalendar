import type {
  EventFormErrors,
  EventFormValues,
} from "@timecalendar/client-core/events"
import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"
import type { TFunction } from "i18next"
import { type ReactNode, useRef } from "react"
import { StyleSheet } from "react-native"

import {
  ColorSwatchField,
  DateTimeField,
  ErrorNotice,
  ListCell,
  ListRow,
  ListSection,
  TextField,
  type TextFieldRef,
} from "@/design"
import {
  type AppLocale,
  formatClockTime,
  formatShortDateTime,
} from "@/features/calendar/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Spacing } from "@/theme"

import { SWATCH_NAME_KEYS, SWATCH_PRESETS } from "./color-swatch-presets"

export type UpdateEventFormValue = <K extends keyof EventFormValues>(
  key: K,
  value: EventFormValues[K],
) => void

type PersonalEventFieldsProps = {
  values: EventFormValues
  errors: EventFormErrors
  /** A save or delete failure, shown above the form. */
  failure: string | undefined
  /** What the account says of this event, shown above the form. */
  notice?: ReactNode
  /** The other dates of its series cannot follow these hours. */
  isOnlyThisDate: boolean
  autoFocusTitle: boolean
  locale: AppLocale
  displayZone: string
  update: UpdateEventFormValue
  /** Present for an existing event: the form ends with its Delete row. */
  onDelete: (() => void) | undefined
  busy: boolean
  t: TFunction
}

const DATE_LOCALES = { en: enUS, fr } as const

// Apple Calendar's inset-grouped editor: title and location, the time range,
// the color, the notes, then (when editing) a lone destructive Delete row.
// The text rows drop their visible labels for placeholders, as there; each
// input keeps the label as its accessible name.
export function PersonalEventFields({
  values,
  errors,
  failure,
  notice,
  isOnlyThisDate,
  autoFocusTitle,
  locale,
  displayZone,
  update,
  onDelete,
  busy,
  t,
}: PersonalEventFieldsProps) {
  const uses24HourClock = useUses24HourClock()
  const locationRef = useRef<TextFieldRef>(null)
  const notesRef = useRef<TextFieldRef>(null)
  const formats = {
    formatValue: (date: Date) =>
      formatShortDateTime(date, locale, displayZone, uses24HourClock),
    formatDate: (date: Date) =>
      formatInTimeZone(date, displayZone, "EEE d MMM", {
        locale: DATE_LOCALES[locale],
      }),
    formatTime: (date: Date) =>
      formatClockTime(date, locale, displayZone, uses24HourClock),
  }

  return (
    <>
      {failure ? (
        <ErrorNotice
          testID="personal-event-form-error"
          message={failure}
          compact
          style={styles.notice}
        />
      ) : null}
      {notice}

      <ListSection testID="personal-event-section-details">
        <ListCell testID="personal-event-title-cell">
          <TextField
            testID="personal-event-title-input"
            variant="grouped"
            label=""
            accessibilityLabel={t("personalEvents.form.titleLabel")}
            error={
              errors.title && t(`personalEvents.form.error.${errors.title}`)
            }
            placeholder={t("personalEvents.form.titlePlaceholder")}
            value={values.title}
            onChangeText={(text) => update("title", text)}
            autoFocus={autoFocusTitle}
            autoCapitalize="sentences"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => locationRef.current?.focus()}
          />
        </ListCell>
        <ListCell testID="personal-event-location-cell">
          <TextField
            ref={locationRef}
            testID="personal-event-location-input"
            variant="grouped"
            label=""
            accessibilityLabel={t("personalEvents.form.locationLabel")}
            placeholder={t("personalEvents.form.locationPlaceholder")}
            value={values.location}
            onChangeText={(text) => update("location", text)}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => notesRef.current?.focus()}
          />
        </ListCell>
      </ListSection>

      <ListSection
        testID="personal-event-section-time"
        footer={
          isOnlyThisDate ? t("personalEvents.scope.onlyThisDate") : undefined
        }
      >
        <ListCell testID="personal-event-start-cell">
          <DateTimeField
            testID="personal-event-start-picker"
            variant="grouped"
            label={t("personalEvents.form.startLabel")}
            value={values.startsAt}
            zone={displayZone}
            {...formats}
            onChange={(date) => update("startsAt", date)}
          />
        </ListCell>
        <ListCell testID="personal-event-end-cell">
          <DateTimeField
            testID="personal-event-end-picker"
            variant="grouped"
            label={t("personalEvents.form.endLabel")}
            value={values.endsAt}
            zone={displayZone}
            {...formats}
            error={
              errors.range && t(`personalEvents.form.error.${errors.range}`)
            }
            onChange={(date) => update("endsAt", date)}
          />
        </ListCell>
      </ListSection>

      <ListSection testID="personal-event-section-color">
        <ListCell testID="personal-event-color-cell">
          <ColorSwatchField
            testID="color-swatch"
            variant="grouped"
            label={t("personalEvents.form.colorLabel")}
            options={SWATCH_PRESETS.map((hex) => ({
              color: hex,
              label: t(SWATCH_NAME_KEYS[hex]),
            }))}
            value={values.color}
            onChange={(color) => update("color", color)}
          />
        </ListCell>
      </ListSection>

      <ListSection testID="personal-event-section-notes">
        <ListCell testID="personal-event-notes-cell">
          <TextField
            ref={notesRef}
            testID="personal-event-description-input"
            variant="grouped"
            label=""
            accessibilityLabel={t("personalEvents.form.descriptionLabel")}
            placeholder={t("personalEvents.form.descriptionPlaceholder")}
            value={values.description}
            onChangeText={(text) => update("description", text)}
            multiline
          />
        </ListCell>
      </ListSection>

      {onDelete ? (
        <ListSection testID="personal-event-section-delete">
          <ListRow
            testID="personal-event-delete"
            label={t("personalEvents.form.delete")}
            destructive
            disabled={busy}
            onPress={onDelete}
          />
        </ListSection>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  notice: { marginBottom: Spacing.two },
})
