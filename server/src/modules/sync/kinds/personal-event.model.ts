import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger"
import {
  COLOR,
  EXAM,
  INSTANT,
  type Exam,
} from "modules/sync/kinds/field-options"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

/** One field, so that an event never ends before it starts. */
export class PersonalEventTime {
  @ApiProperty(INSTANT)
  startsAt: string

  @ApiProperty(INSTANT)
  endsAt: string
}

export class PersonalEventFields {
  @ApiPropertyOptional({ type: String })
  title?: string

  @ApiPropertyOptional(COLOR)
  color?: string

  @ApiPropertyOptional({ type: PersonalEventTime })
  time?: PersonalEventTime

  @ApiPropertyOptional({ type: String, nullable: true })
  location?: string | null

  @ApiPropertyOptional({ type: String, nullable: true })
  description?: string | null

  @ApiPropertyOptional(EXAM)
  exam?: Exam | null
}

export const personalEventKind: SyncKind<PersonalEventFields> = {
  kind: "personalEvent",
  deletable: true,
  requiredAtCreation: ["title", "color", "time"],
}
