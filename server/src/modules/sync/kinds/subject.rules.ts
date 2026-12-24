import {
  color,
  orNull,
  text,
  trueOrFalse,
  yesOrNo,
} from "modules/sync/kinds/field-checks"
import type { KindRules } from "modules/sync/kinds/kind-rules"
import {
  type SubjectFields,
  subjectKind,
} from "modules/sync/kinds/subject.model"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"

const { rawTitle, title, emoji, note } = SYNC_LIMITS.texts.subject

export const subjectRules: KindRules<SubjectFields> = {
  kind: subjectKind,
  fields: {
    rawTitle: text(rawTitle),
    title: orNull(text(title)),
    color: orNull(color),
    emoji: orNull(text(emoji)),
    note: orNull(text(note)),
    exam: orNull(yesOrNo),
    hidden: orNull(trueOrFalse),
  },
}
