import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
} from "@nestjs/swagger"
import { nullableRef, type OrNull } from "modules/shared/helpers/nullable-ref"
import {
  COLOR,
  EXAM,
  INSTANT,
  type Exam,
} from "modules/sync/kinds/field-options"
import { DateOfSeries, Repeat } from "modules/sync/kinds/repeat.model"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

/** One field, so that an event never ends before it starts. */
export class PersonalEventTime {
  @ApiProperty(INSTANT)
  startsAt: string

  @ApiProperty(INSTANT)
  endsAt: string
}

@ApiExtraModels(Repeat, DateOfSeries)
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

  @ApiPropertyOptional({
    ...nullableRef(Repeat),
    description:
      "How the event repeats. `time` is then its first date. Null: it happens once.",
  })
  repeat?: OrNull<Repeat>

  @ApiPropertyOptional({
    ...nullableRef(DateOfSeries),
    description:
      "With `repeat`, the date of a series from which this one goes on. Without it, the date that this event replaces.",
  })
  partOf?: OrNull<DateOfSeries>
}

export const personalEventKind: SyncKind<PersonalEventFields> = {
  kind: "personalEvent",
  deletable: true,
  requiredAtCreation: ["title", "color", "time"],
}
