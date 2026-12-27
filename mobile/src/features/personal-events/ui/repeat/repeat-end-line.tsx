import { Keyboard, Platform } from "react-native"

import { IosMenuRow } from "@/components/chrome"
import { FormChoiceRow } from "@/design"

import { RepeatEndDialog } from "./repeat-end-dialog"
import {
  END_KINDS,
  endLineText,
  endOfKind,
  type Reader,
} from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"

const TEST_ID = "personal-event-repeat-end"

/** "Fin de la répétition": a menu on iPhone with its value under it, a dialog on Android. */
export function RepeatEndLine({
  repeat,
  reader,
}: {
  repeat: FormRepeat
  reader: Reader
}) {
  const { t } = reader
  const { form, picked, onPick, openList, onOpenList } = repeat
  const label = t("personalEvents.repeat.end.label")

  if (Platform.OS === "ios") {
    const options = END_KINDS.map((value) => ({
      value,
      label: t(`personalEvents.repeat.end.${value}`),
    }))
    return (
      <IosMenuRow
        key={repeat.openKey}
        testID={TEST_ID}
        icon="repeat.badge.xmark"
        label={label}
        valueLabel={t(`personalEvents.repeat.end.${form.end.by}`)}
        value={form.end.by}
        groups={[options]}
        onPick={(kind) => {
          Keyboard.dismiss()
          const end = endOfKind(kind, form)
          if (end !== form.end) onPick({ ...picked, end })
        }}
      />
    )
  }
  return (
    <>
      <FormChoiceRow
        testID={TEST_ID}
        label={label}
        value={endLineText(form.end, reader)}
        onPress={() => {
          Keyboard.dismiss()
          onOpenList("end")
        }}
      />
      {openList === "end" ? (
        <RepeatEndDialog
          repeat={repeat}
          title={label}
          reader={reader}
          testID={`${TEST_ID}-choices`}
        />
      ) : null}
    </>
  )
}
