import { ThemedText } from "@/design"

import type { RepeatNotes as Notes } from "./repeat-form-words"

/** What to know about the repetition, under its line. */
export function RepeatNotes({ notes: { texts, isError } }: { notes: Notes }) {
  return texts.map((note) => (
    <ThemedText
      key={note}
      type="footnote"
      themeColor={isError ? "error" : "textSecondary"}
    >
      {note}
    </ThemedText>
  ))
}
