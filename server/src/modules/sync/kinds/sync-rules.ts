import { classMarkRules } from "modules/sync/kinds/class-mark.rules"
import type { KindRules } from "modules/sync/kinds/kind-rules"
import { personalEventRules } from "modules/sync/kinds/personal-event.rules"
import { subjectRules } from "modules/sync/kinds/subject.rules"
import { taskRules } from "modules/sync/kinds/task.rules"

/**
 * The kinds the server accepts edits on, by name. A change on any other one is
 * refused as `unknown_kind`: nothing is applied, and the device keeps it.
 *
 * `calendar` is not here yet, so it is refused whole. Sync stays off until its
 * rules are written.
 */
export const SYNC_RULES: ReadonlyMap<string, KindRules> = new Map(
  [subjectRules, classMarkRules, personalEventRules, taskRules].map((rules) => [
    rules.kind.kind,
    rules as unknown as KindRules,
  ]),
)
