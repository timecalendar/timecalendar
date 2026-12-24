import type { Contents, Fields } from "../contract"
import { hasTyped, textOf } from "./values"

/** The names and counts of the sheet. */
export function countContents(
  items: Iterable<{ readonly kind: string; readonly fields: Fields }>,
): Contents {
  const calendars: string[] = []
  const counts = { personalEvents: 0, tasks: 0, subjects: 0, classMarks: 0 }
  for (const { kind, fields } of items) {
    if (kind === "calendar") calendars.push(textOf(fields["name"]))
    else if (kind === "personalEvent") counts.personalEvents += 1
    else if (kind === "task") counts.tasks += 1
    else if (kind === "subject" && hasTyped(fields)) counts.subjects += 1
    else if (kind === "classMark" && hasTyped(fields)) counts.classMarks += 1
  }
  return { calendars, ...counts }
}
