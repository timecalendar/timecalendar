import { calendarRules } from "modules/sync/kinds/calendar.rules"
import { classMarkRules } from "modules/sync/kinds/class-mark.rules"
import { dateMarkRules } from "modules/sync/kinds/date-mark.rules"
import type { KindRules } from "modules/sync/kinds/kind-rules"
import { personalEventRules } from "modules/sync/kinds/personal-event.rules"
import { subjectRules } from "modules/sync/kinds/subject.rules"
import { taskRules } from "modules/sync/kinds/task.rules"

/**
 * The kinds the server accepts edits on, by name. A change on any other one is
 * refused as `unknown_kind`: nothing is applied, and the device keeps it.
 */
export const SYNC_RULES: ReadonlyMap<string, KindRules> = new Map(
  [
    calendarRules,
    subjectRules,
    classMarkRules,
    personalEventRules,
    taskRules,
    dateMarkRules,
  ].map((rules) => [rules.kind.kind, rules as unknown as KindRules]),
)
