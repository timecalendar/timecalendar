import type { FieldDifference } from "@timecalendar/client-core/sync"
import type { TFunction } from "i18next"

/** The fields that the sentence about subjects names. */
const NAMED_FIELDS: readonly string[] = ["title", "color", "note"]

/** How many items had another value here, and whose stayed. */
export function getDifferencesText(
  differences: readonly FieldDifference[],
  t: TFunction,
): string {
  const count = new Set(
    differences.map(({ kind, record }) => `${kind}:${record}`),
  ).size
  const isAboutSubjects = differences.every(
    ({ kind, field }) => kind === "subject" && NAMED_FIELDS.includes(field),
  )
  return isAboutSubjects
    ? t("account.joining.differentSubjects", { count })
    : t("account.joining.differentItems", { count })
}
