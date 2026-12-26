import {
  type DateMarkFields,
  dateMarkKind,
} from "modules/sync/kinds/date-mark.model"
import { trueOrFalse } from "modules/sync/kinds/field-checks"
import type { KindRules } from "modules/sync/kinds/kind-rules"
import { dateOfSeries } from "modules/sync/kinds/repeat-checks"

export const dateMarkRules: KindRules<DateMarkFields> = {
  kind: dateMarkKind,
  fields: { date: dateOfSeries, hidden: trueOrFalse },
  writtenOnce: ["date"],
}
