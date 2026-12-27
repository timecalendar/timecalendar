import {
  offeredLastClass,
  REPEAT_LIMITS,
  type RepeatEnd,
  type RepeatValues,
  withEndOfKind,
} from "@timecalendar/client-core/events"
import { useRef, useState } from "react"
import { useWindowDimensions } from "react-native"

import {
  AndroidDateButtonContent,
  AndroidIconTextButtonContent,
  AndroidNumberFieldContent,
  DateTimePicker,
  NativeListRadioDialog,
} from "@/components/chrome"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIsAccessibilityTextSize } from "@/theme"

import { dayOfPicker, pickerDateOf } from "./end-day-picker"
import {
  END_KINDS,
  endNote,
  lastClassText,
  plainEndNote,
  type Reader,
  shortEndDay,
} from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"
import { useSpokenChange } from "./use-spoken-change"

// Under this width, the largest text has no room for "365 fois" between the two buttons.
const ROOM_FOR_UNIT = 360

/**
 * Android: the end of the repetition, with its field inside the picked answer. Nothing
 * counts before "Appliquer". It is mounted for as long as it is open.
 */
export function RepeatEndDialog({
  repeat: { form: applied, picked, onPick, read, onOpenList, lastClass },
  title,
  reader,
  testID,
}: {
  repeat: FormRepeat
  title: string
  reader: Reader
  testID: string
}) {
  const { t } = reader
  const [draft, setDraft] = useState<RepeatValues | null>(null)
  // "Appliquer" can come before the dialog is drawn again: it takes the last thing done.
  const latest = useRef<RepeatValues | null>(null)
  const change = (next: RepeatValues) => {
    latest.current = next
    setDraft(next)
  }
  const changeEnd = (end: RepeatEnd) =>
    change({ ...(latest.current ?? picked), end })
  const [isCalendarOpen, setCalendarOpen] = useState(false)
  const themeVariant = useColorScheme() === "dark" ? "dark" : "light"
  const { width } = useWindowDimensions()
  const isLarge = useIsAccessibilityTextSize()
  const hasRoomForUnit = !isLarge || width >= ROOM_FOR_UNIT

  const formOf = (values: RepeatValues | null) =>
    values ? read(values) : applied
  const form = formOf(draft)
  const { end, start } = form
  const note = endNote(form, reader)
  useSpokenChange(note ? plainEndNote(note) : undefined, { native: true })

  const offered = offeredLastClass(draft ?? picked, start, lastClass)

  const close = () => onOpenList(null)
  const contents = {
    never: undefined,
    date: end.by === "date" && (
      <>
        <AndroidDateButtonContent
          testID={`${testID}-day`}
          label={t("personalEvents.repeat.end.until")}
          value={end.day === null ? "" : shortEndDay(end.day, reader)}
          onPress={() => setCalendarOpen(true)}
        />
        {offered === null ? null : (
          <AndroidIconTextButtonContent
            testID={`${testID}-last-class`}
            icon="today"
            label={lastClassText(offered, reader)}
            onPress={() => changeEnd({ by: "date", day: offered })}
          />
        )}
      </>
    ),
    times: end.by === "times" && (
      <AndroidNumberFieldContent
        testID={`${testID}-count`}
        label={t("personalEvents.repeat.end.times")}
        value={end.times}
        onChange={(times) => changeEnd({ by: "times", times })}
        min={1}
        max={REPEAT_LIMITS.times}
        format={
          hasRoomForUnit
            ? (count) => t("personalEvents.repeat.end.count", { count })
            : undefined
        }
        decreaseLabel={t("personalEvents.repeat.end.decrease")}
        increaseLabel={t("personalEvents.repeat.end.increase")}
      />
    ),
  }

  return (
    <>
      <NativeListRadioDialog
        visible
        title={title}
        cancelLabel={t("personalEvents.form.cancel")}
        confirmLabel={t("personalEvents.repeat.end.apply")}
        isConfirmDisabled={note?.isError === true}
        value={end.by}
        options={END_KINDS.map((value) => ({
          value,
          label: t(`personalEvents.repeat.end.${value}`),
          content: contents[value],
          hint: value === end.by && note ? [note] : undefined,
        }))}
        testID={testID}
        onPick={(kind) => {
          const { current } = latest
          change(withEndOfKind(current ?? picked, kind, formOf(current)))
        }}
        onSelect={() => {
          const { current } = latest
          // Not drawn yet, so the button did not know: the dialog stays, and says it.
          if (endNote(formOf(current), reader)?.isError) return
          close()
          if (current) onPick(current)
        }}
        onDismiss={close}
      />
      {isCalendarOpen && end.by === "date" ? (
        <DateTimePicker
          testID={`${testID}-calendar`}
          mode="date"
          presentation="dialog"
          themeVariant={themeVariant}
          // An end before the start cannot be picked, also when the start moved after it.
          value={pickerDateOf(
            end.day === null || end.day < start ? start : end.day,
          )}
          minimumDate={pickerDateOf(start)}
          onValueChange={(_event, date) => {
            setCalendarOpen(false)
            const next = dayOfPicker(date)
            if (next !== null) changeEnd({ by: "date", day: next })
          }}
          onDismiss={() => setCalendarOpen(false)}
        />
      ) : null}
    </>
  )
}
