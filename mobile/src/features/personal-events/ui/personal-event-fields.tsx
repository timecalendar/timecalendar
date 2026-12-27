import {
  type EventFormErrors,
  type EventFormValues,
  TIME_FIELDS,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"
import { type ReactNode, useRef } from "react"
import { Platform } from "react-native"

import {
  ColorSwatchField,
  DateTimeField,
  joinRowName,
  TextField,
  type TextFieldRef,
} from "@/design"
import {
  type AppLocale,
  formatClockTime,
  formatDayAs,
  formatShortDateTime,
} from "@/features/calendar/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

import { SWATCH_NAME_KEYS, SWATCH_PRESETS } from "./color-swatch-presets"
import { PersonalEventLayoutAndroid } from "./personal-event-layout-android"
import { PersonalEventLayoutIos } from "./personal-event-layout-ios"
import { repeatParts } from "./repeat/repeat-parts"
import type { FormRepeat } from "./repeat/use-form-repeat"

export type UpdateEventFormValue = <K extends keyof EventFormValues>(
  key: K,
  value: EventFormValues[K],
) => void

type Fields = readonly (keyof EventFormValues)[]

/** Hears that the student is in these fields, or left them. */
export type StudentOnField = {
  enter: (fields: Fields) => void
  leave: (fields: Fields) => void
}

type PersonalEventFieldsProps = {
  values: EventFormValues
  errors: EventFormErrors
  /** A save or delete failure, shown above the form. */
  failure: string | undefined
  /** What the account says of this event, shown above the form. */
  notice?: ReactNode
  /** The other dates of its series cannot follow these hours. */
  isOnlyThisDate: boolean
  /** Null when the event cannot repeat. */
  repeat: FormRepeat | null
  autoFocusTitle: boolean
  locale: AppLocale
  displayZone: string
  update: UpdateEventFormValue
  student: StudentOnField
  /** Present for an existing event: the form ends with its Delete row. */
  onDelete: (() => void) | undefined
  busy: boolean
  t: TFunction
}

// What the form of an event asks for, the same on both systems. Each system then places
// the fields as its own calendar does. The text fields have a placeholder and no visible
// label; each keeps its label as its accessible name.
export function PersonalEventFields({
  values,
  errors,
  failure,
  notice,
  isOnlyThisDate,
  repeat,
  autoFocusTitle,
  locale,
  displayZone,
  update,
  student,
  onDelete,
  busy,
  t,
}: PersonalEventFieldsProps) {
  const uses24HourClock = useUses24HourClock()
  const locationRef = useRef<TextFieldRef>(null)
  const notesRef = useRef<TextFieldRef>(null)
  const ios = Platform.OS === "ios"
  const colorLabel = t("personalEvents.form.colorLabel")
  const formats = {
    formatValue: (date: Date) =>
      formatShortDateTime(date, locale, displayZone, uses24HourClock),
    formatDate: (date: Date) =>
      formatDayAs(date, "EEE d MMM", locale, displayZone),
    formatTime: (date: Date) =>
      formatClockTime(date, locale, displayZone, uses24HourClock),
  }

  /** Another device changes nothing in a field where the student is. */
  const typedIn = (field: "title" | "location" | "description") => ({
    onFocus: () => student.enter([field]),
    onBlur: () => student.leave([field]),
  })
  const inTitle = typedIn("title")
  const inLocation = typedIn("location")
  const inNotes = typedIn("description")
  // The start moves the end: both wait.
  const whilePicking = {
    onOpen: () => student.enter(TIME_FIELDS),
    onClose: () => student.leave(TIME_FIELDS),
  }
  const reader = { t, locale, zone: displayZone }
  const Layout = ios ? PersonalEventLayoutIos : PersonalEventLayoutAndroid
  return (
    <Layout
      eventColor={values.color}
      failure={failure}
      notice={notice}
      title={
        <TextField
          testID="personal-event-title-input"
          variant="grouped"
          size="title"
          label=""
          accessibilityLabel={t("personalEvents.form.titleLabel")}
          error={errors.title && t(`personalEvents.form.error.${errors.title}`)}
          placeholder={t("personalEvents.form.titlePlaceholder")}
          value={values.title}
          onChangeText={(text) => update("title", text)}
          {...inTitle}
          autoFocus={autoFocusTitle}
          autoCapitalize="sentences"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => locationRef.current?.focus()}
        />
      }
      location={
        <TextField
          ref={locationRef}
          testID="personal-event-location-input"
          variant="grouped"
          label=""
          accessibilityLabel={t("personalEvents.form.locationLabel")}
          placeholder={t("personalEvents.form.locationPlaceholder")}
          value={values.location}
          onChangeText={(text) => update("location", text)}
          {...inLocation}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => notesRef.current?.focus()}
        />
      }
      start={
        <DateTimeField
          testID="personal-event-start-picker"
          variant="grouped"
          label={t("personalEvents.form.startLabel")}
          value={values.startsAt}
          zone={displayZone}
          {...formats}
          onChange={(date) => update("startsAt", date)}
          {...whilePicking}
        />
      }
      end={
        <DateTimeField
          testID="personal-event-end-picker"
          variant="grouped"
          label={t("personalEvents.form.endLabel")}
          value={values.endsAt}
          zone={displayZone}
          {...formats}
          error={errors.range && t(`personalEvents.form.error.${errors.range}`)}
          onChange={(date) => update("endsAt", date)}
          {...whilePicking}
        />
      }
      timeNote={
        isOnlyThisDate ? t("personalEvents.scope.onlyThisDate") : undefined
      }
      repeat={repeat && repeatParts(repeat, reader, busy)}
      color={
        <ColorSwatchField
          testID="color-swatch"
          variant="grouped"
          size={ios ? "small" : "regular"}
          // Android has an icon in place of the label, so each color says it.
          label={ios ? colorLabel : ""}
          options={SWATCH_PRESETS.map((hex) => {
            const name = t(SWATCH_NAME_KEYS[hex])
            return {
              color: hex,
              label: ios ? name : joinRowName([colorLabel, name]),
            }
          })}
          value={values.color}
          onChange={(color) => update("color", color)}
        />
      }
      notes={
        <TextField
          ref={notesRef}
          testID="personal-event-description-input"
          variant="grouped"
          label=""
          accessibilityLabel={t("personalEvents.form.descriptionLabel")}
          placeholder={t("personalEvents.form.descriptionPlaceholder")}
          value={values.description}
          onChangeText={(text) => update("description", text)}
          {...inNotes}
          multiline
        />
      }
      deletion={
        onDelete && {
          label: t("personalEvents.form.delete"),
          onPress: onDelete,
          disabled: busy,
        }
      }
    />
  )
}
