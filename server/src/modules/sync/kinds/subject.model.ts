import { ApiPropertyOptional } from "@nestjs/swagger"
import { COLOR, EXAM, type Exam } from "modules/sync/kinds/field-options"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

export class SubjectFields {
  @ApiPropertyOptional({
    type: String,
    description: "The title the school gives. Up to 2,000 characters.",
  })
  rawTitle?: string

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: "The name the student chose.",
  })
  title?: string | null

  @ApiPropertyOptional({ ...COLOR, nullable: true })
  color?: string | null

  @ApiPropertyOptional({ type: String, nullable: true })
  emoji?: string | null

  @ApiPropertyOptional({ type: String, nullable: true })
  note?: string | null

  @ApiPropertyOptional(EXAM)
  exam?: Exam | null

  @ApiPropertyOptional({ type: Boolean, nullable: true })
  hidden?: boolean | null
}

export const subjectKind: SyncKind<SubjectFields> = {
  kind: "subject",
  deletable: false,
  requiredAtCreation: ["rawTitle"],
}
