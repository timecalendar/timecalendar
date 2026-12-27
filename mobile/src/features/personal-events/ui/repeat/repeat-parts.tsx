import { offeredLastClass } from "@timecalendar/client-core/events"
import { Platform } from "react-native"

import { formatShortDay } from "@/features/calendar/data"
import type { PersonalEventLayoutProps } from "@/features/personal-events/ui/personal-event-layout"

import { IosEndValue } from "./ios-end-value"
import { IosLastClassRow } from "./ios-last-class-row"
import { RepeatEndLine } from "./repeat-end-line"
import {
  endNote,
  plainEndNote,
  type Reader,
  repeatNotes,
} from "./repeat-form-words"
import { RepeatLine } from "./repeat-line"
import { RepeatEndNote, RepeatNotes } from "./repeat-notes"
import type { FormRepeat } from "./use-form-repeat"

/** What the form shows of the repetition, for the layout of each system to place. */
export function repeatParts(
  repeat: FormRepeat,
  reader: Reader,
  isSaving: boolean,
): NonNullable<PersonalEventLayoutProps["repeat"]> {
  const ios = Platform.OS === "ios"
  const { form } = repeat
  const notes = repeatNotes(form, reader)
  const note = endNote(form, reader, ios ? formatShortDay : undefined)
  // Android says what the end gives in its dialog.
  const isNoteShown = note !== null && (ios || note.isError)
  // Android has it in its dialog, under the date.
  const lastClass =
    ios && offeredLastClass(repeat.picked, form.start, repeat.lastClass)
  const spoken = [...notes.texts, ...(note ? [plainEndNote(note)] : [])]
  return {
    line: (
      <RepeatLine
        repeat={repeat}
        notes={spoken.join(" ")}
        reader={reader}
        isSaving={isSaving}
      />
    ),
    notes: notes.texts.length > 0 ? <RepeatNotes notes={notes} /> : null,
    end: form.choice && {
      line: <RepeatEndLine repeat={repeat} reader={reader} />,
      value:
        ios && form.end.by !== "never" ? (
          <IosEndValue
            repeat={repeat}
            reader={reader}
            testID="personal-event-repeat-end"
          />
        ) : null,
      lastClass: lastClass ? (
        <IosLastClassRow day={lastClass} repeat={repeat} reader={reader} />
      ) : null,
      note: isNoteShown ? <RepeatEndNote note={note} /> : null,
    },
  }
}
