import type { FieldDifference } from "@timecalendar/client-core/sync"

/** How many items differ, however many fields of each one do. */
export const countItems = (differences: readonly FieldDifference[]) =>
  new Set(differences.map(({ kind, record }) => `${kind} ${record}`)).size

export const areSubjects = (differences: readonly FieldDifference[]) =>
  differences.every(({ kind }) => kind === "subject")

/** Whether one is about an event that repeats: its rule, its place in it or a date. */
export const isOfSeries = (differences: readonly FieldDifference[]) =>
  differences.some(
    ({ kind, field }) =>
      kind === "dateMark" || field === "repeat" || field === "partOf",
  )
