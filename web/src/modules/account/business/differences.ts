import type { FieldDifference } from "@timecalendar/client-core/sync"

/** How many items differ, however many fields of each one do. */
export const countItems = (differences: readonly FieldDifference[]) =>
  new Set(differences.map(({ kind, record }) => `${kind} ${record}`)).size

/** What the sentence about subjects names. */
const NAMED_FIELDS: readonly string[] = ["title", "color", "note"]

/** Whether "a different name, colour or note" says all that differs. */
export const haveNamedFields = (differences: readonly FieldDifference[]) =>
  differences.every(
    ({ kind, field }) => kind === "subject" && NAMED_FIELDS.includes(field),
  )
