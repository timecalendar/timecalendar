import type { FieldDifference } from "@timecalendar/client-core/sync"

/** How many items differ, however many fields of each one do. */
export const countItems = (differences: readonly FieldDifference[]) =>
  new Set(differences.map(({ kind, record }) => `${kind} ${record}`)).size

export const areSubjects = (differences: readonly FieldDifference[]) =>
  differences.every(({ kind }) => kind === "subject")
