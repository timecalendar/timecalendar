import { ApiPropertyOptional } from "@nestjs/swagger"
import { ClassCopy } from "modules/sync/kinds/class-copy.model"
import { EXAM, type Exam } from "modules/sync/kinds/field-options"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

export class ClassMarkFields {
  @ApiPropertyOptional({
    type: ClassCopy,
    description: "Set once. Absent for an old mark known by its id only.",
  })
  class?: ClassCopy

  @ApiPropertyOptional({ type: Boolean, nullable: true })
  hidden?: boolean | null

  @ApiPropertyOptional(EXAM)
  exam?: Exam | null
}

export const classMarkKind: SyncKind<ClassMarkFields> = {
  kind: "classMark",
  deletable: false,
  // Nothing: a mark from before the copies of classes is known by its id only,
  // and comes without `class`.
  requiredAtCreation: [],
}
