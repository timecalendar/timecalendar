import type {
  EventFormErrors,
  EventFormValues,
} from "@timecalendar/client-core/events"
import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"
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
  formatShortDateTime,
} from "@/features/calendar/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

import { SWATCH_NAME_KEYS, SWATCH_PRESETS } from "./color-swatch-presets"
import { PersonalEventLayoutAndroid } from "./personal-event-layout-android"
import { PersonalEventLayoutIos } from "./personal-event-layout-ios"
import { repeatNotes } from "./repeat/repeat-form-words"
import { RepeatLine } from "./repeat/repeat-line"
import { RepeatNotes } from "./repeat/repeat-notes"
import type { FormRepeat } from "./repeat/use-form-repeat"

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
  /** Null when the event cannot repeat. */
  repeat: FormRepeat | null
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
      formatInTimeZone(date, displayZone, "EEE d MMM", {
        locale: DATE_LOCALES[locale],
      }),
    formatTime: (date: Date) =>
      formatClockTime(date, locale, displayZone, uses24HourClock),
  }

  const reader = { t, locale, zone: displayZone }
  const repeatNote = repeat && repeatNotes(repeat.form, reader)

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
        />
      }
      timeNote={
        isOnlyThisDate ? t("personalEvents.scope.onlyThisDate") : undefined
      }
      repeat={
        repeat &&
        repeatNote && {
          line: (
            <RepeatLine
              repeat={repeat}
              notes={repeatNote.texts.join(" ")}
              reader={reader}
            />
          ),
          notes:
            repeatNote.texts.length > 0 ? (
              <RepeatNotes notes={repeatNote} />
            ) : null,
        }
      }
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
