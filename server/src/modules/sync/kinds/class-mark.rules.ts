import {
  type ClassMarkFields,
  classMarkKind,
} from "modules/sync/kinds/class-mark.model"
import {
  classCopy,
  orNull,
  trueOrFalse,
  yesOrNo,
} from "modules/sync/kinds/field-checks"
import type { KindRules } from "modules/sync/kinds/kind-rules"

export const classMarkRules: KindRules<ClassMarkFields> = {
  kind: classMarkKind,
  fields: {
    class: classCopy,
    hidden: orNull(trueOrFalse),
    exam: orNull(yesOrNo),
  },
  writtenOnce: ["class"],
}
