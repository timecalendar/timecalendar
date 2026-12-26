import {
  type Day,
  presetOf,
  presetsOn,
  REPEAT_PRESETS,
  type RepeatChoice,
  type RepeatPreset,
} from "@timecalendar/client-core/events"
import { useTranslation } from "react-i18next"
import { meaningOf } from "../../../business/repeatFormWords"

export type RepeatOption = {
  /** "custom" opens a page of its own, and is picked for a rule that no other line has. */
  value: "never" | "custom" | RepeatPreset
  label: string
  /** What it means for this event: "jeudi", "le 15". */
  meaning: string | null
}

export const choiceOfOption = (
  value: Exclude<RepeatOption["value"], "custom">,
): RepeatChoice | null => (value === "never" ? null : REPEAT_PRESETS[value])

/** The lines of "Répéter", in a menu or on a page of a phone. */
export function useRepeatOptions(choice: RepeatChoice | null, day: Day) {
  const { t, i18n } = useTranslation("repeat")
  const picked: RepeatOption["value"] = choice
    ? (presetOf(choice, day) ?? "custom")
    : "never"
  const options: RepeatOption[] = [
    { value: "never", label: t("never"), meaning: null },
    ...presetsOn(day).map((value) => ({
      value,
      label: t(`choices.${value}`),
      meaning: meaningOf(t, i18n.language, value, day),
    })),
    { value: "custom", label: t("custom"), meaning: null },
  ]
  return { options, picked }
}
