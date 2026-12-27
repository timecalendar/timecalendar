import { ThemedText } from "@/design"

import type { EndNote, RepeatNotes as Notes } from "./repeat-form-words"

/** What to know about the repetition, under its line. */
export function RepeatNotes({ notes: { texts, isError } }: { notes: Notes }) {
  return (
    <>
      {texts.map((note) => (
        <ThemedText
          key={note}
          type="footnote"
          themeColor={isError ? "error" : "textSecondary"}
        >
          {note}
        </ThemedText>
      ))}
    </>
  )
}

/** What the end gives, or what is wrong with it. */
export function RepeatEndNote({ note }: { note: EndNote }) {
  return (
    <ThemedText
      testID="personal-event-repeat-end-note"
      type="footnote"
      themeColor={note.isError ? "error" : "textSecondary"}
    >
      {note.text}
      {note.strong === undefined ? null : (
        <ThemedText type="footnote" themeColor="text">
          {note.strong}
        </ThemedText>
      )}
    </ThemedText>
  )
}
