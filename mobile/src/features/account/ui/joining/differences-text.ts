import type { FieldDifference } from "@timecalendar/client-core/sync"
import type { TFunction } from "i18next"

/** The fields that the sentence about subjects names. */
const NAMED_FIELDS: readonly string[] = ["title", "color", "note"]

const isAboutSubjects = (differences: readonly FieldDifference[]) =>
  differences.every(
    ({ kind, field }) => kind === "subject" && NAMED_FIELDS.includes(field),
  )

/** Items, not fields: a subject with another name and another note is one. */
const countItems = (differences: readonly FieldDifference[]) =>
  new Set(differences.map(({ kind, record }) => `${kind}:${record}`)).size

/** After the joining: how many items had another value here, and whose stayed. */
export function getDifferencesText(
  differences: readonly FieldDifference[],
  t: TFunction,
): string {
  const count = countItems(differences)
  return isAboutSubjects(differences)
    ? t("account.joining.differentSubjects", { count })
    : t("account.joining.differentItems", { count })
}

/** Before the answer, for the values that no copy will hold. */
export function getNotKeptText(
  notKept: readonly FieldDifference[],
  t: TFunction,
): string {
  const count = countItems(notKept)
  return isAboutSubjects(notKept)
    ? t("account.joining.notKeptSubjects", { count })
    : t("account.joining.notKeptItems", { count })
}
