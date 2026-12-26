import {
  REPEAT_PRESETS,
  type RepeatChoice,
} from "@timecalendar/client-core/events"
import { useState } from "react"
import { Keyboard, Platform } from "react-native"

import {
  IosMenuRow,
  type IosMenuRowOption,
  NativeListRadioDialog,
} from "@/components/chrome"
import { FormChoiceRow } from "@/design"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"

import {
  type Reader,
  repeatLineText,
  type RepeatOption,
  repeatOptions,
  type RepeatOptionValue,
} from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"

const TEST_ID = "personal-event-repeat"

const choiceOf = (
  value: Exclude<RepeatOptionValue, "custom">,
): RepeatChoice | null => (value === "never" ? null : REPEAT_PRESETS[value])

const toMenuOption = ({
  value,
  label,
  meaning,
}: RepeatOption): IosMenuRowOption<RepeatOptionValue> => ({
  value,
  label,
  subtitle: meaning,
})

/** "Répéter", with what is picked: a menu on iPhone, a dialog on Android. */
export function RepeatLine({
  repeat,
  notes,
  reader,
}: {
  repeat: FormRepeat
  /** What stands under the line. An iPhone says it when it changes, not at first. */
  notes: string
  reader: Reader
}) {
  const { t } = reader
  const [firstNotes] = useState(notes)
  useErrorAnnouncement(notes === firstNotes ? undefined : notes)
  const { form, picked: values, onPick, isListOpen, onOpenList } = repeat
  const { options, picked } = repeatOptions(form, reader)
  const label = t("personalEvents.repeat.label")
  const valueLabel = repeatLineText(form, reader)
  const pick = (value: RepeatOptionValue) => {
    if (value !== "custom") onPick({ ...values, choice: choiceOf(value) })
  }

  if (Platform.OS === "ios") {
    const lines = options.map(toMenuOption)
    return (
      <IosMenuRow<RepeatOptionValue>
        key={repeat.openKey}
        testID={TEST_ID}
        icon="repeat"
        label={label}
        valueLabel={valueLabel}
        value={picked}
        groups={[lines.slice(0, 1), lines.slice(1)]}
        onPick={(value) => {
          // Not before: the form would move under its menu.
          Keyboard.dismiss()
          pick(value)
        }}
      />
    )
  }
  return (
    <>
      <FormChoiceRow
        testID={TEST_ID}
        icon="repeat"
        label={label}
        value={valueLabel}
        onPress={() => {
          Keyboard.dismiss()
          onOpenList(true)
        }}
      />
      <NativeListRadioDialog<RepeatOptionValue>
        visible={isListOpen}
        title={label}
        cancelLabel={t("personalEvents.form.cancel")}
        value={picked}
        options={options.map(({ value, label: name, meaning }) => ({
          value,
          label: name,
          detail: meaning,
        }))}
        testID={`${TEST_ID}-choices`}
        onSelect={(value) => {
          onOpenList(false)
          pick(value)
        }}
        onDismiss={() => onOpenList(false)}
      />
    </>
  )
}
