import {
  choiceOfDraft,
  draftOf,
  REPEAT_PRESETS,
  type RepeatChoice,
} from "@timecalendar/client-core/events"
import { router } from "expo-router"
import { Keyboard, Platform } from "react-native"

import {
  IosMenuRow,
  type IosMenuRowOption,
  NativeListRadioDialog,
} from "@/components/chrome"
import { FormChoiceRow } from "@/design"

import {
  type Reader,
  repeatLineText,
  type RepeatOption,
  repeatOptions,
  type RepeatOptionValue,
} from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"
import { useSpokenChange } from "./use-spoken-change"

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
  isSaving,
}: {
  repeat: FormRepeat
  /** What stands under the line. An iPhone says it when it changes, not at first. */
  notes: string
  reader: Reader
  isSaving: boolean
}) {
  const { t } = reader
  useSpokenChange(notes)
  const { form, picked: values, onPick, openList, onOpenList } = repeat
  const { options, picked } = repeatOptions(form, reader)
  const label = t("personalEvents.repeat.label")
  const valueLabel = repeatLineText(form, reader)
  const pick = (value: RepeatOptionValue) => {
    if (value !== "custom") onPick({ ...values, choice: choiceOf(value) })
  }
  const openPage = () => router.navigate("/personal-event-form/repeat")
  const custom = t("personalEvents.repeat.custom")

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
        groups={[
          lines.slice(0, 1),
          lines.slice(1),
          [{ value: "custom", label: custom }],
        ]}
        onPick={(value) => {
          // Not before: the form would move under its menu.
          Keyboard.dismiss()
          if (value !== "custom") return pick(value)
          // The end of a save closes the page on top, which must be the form.
          if (isSaving) return
          // On an iPhone all that the page shows is already picked.
          if (!form.choice)
            onPick({
              ...values,
              choice: choiceOfDraft(draftOf(null, form.day), form.day),
            })
          openPage()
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
          onOpenList("choice")
        }}
      />
      <NativeListRadioDialog<RepeatOptionValue>
        visible={openList === "choice"}
        title={label}
        cancelLabel={t("personalEvents.form.cancel")}
        value={picked}
        options={options.map(({ value, label: name, meaning }) => ({
          value,
          label: name,
          detail: meaning,
        }))}
        more={{
          label: custom,
          detail: picked === "custom" ? valueLabel : undefined,
          isSelected: picked === "custom",
          onPress: () => {
            onOpenList(null)
            if (!isSaving) openPage()
          },
        }}
        testID={`${TEST_ID}-choices`}
        onSelect={(value) => {
          onOpenList(null)
          pick(value)
        }}
        onDismiss={() => onOpenList(null)}
      />
    </>
  )
}
