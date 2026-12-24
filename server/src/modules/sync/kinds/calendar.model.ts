import { ApiPropertyOptional } from "@nestjs/swagger"
import { COLOR } from "modules/sync/kinds/field-options"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

/** The student's own name, visibility and colour for a school calendar. */
export class CalendarFields {
  @ApiPropertyOptional({ type: String })
  name?: string

  @ApiPropertyOptional({ type: Boolean })
  visible?: boolean

  @ApiPropertyOptional({ ...COLOR, nullable: true })
  color?: string | null
}

/** Its creation also needs `link`, which is beside the fields. */
export const calendarKind: SyncKind<CalendarFields> = {
  kind: "calendar",
  deletable: true,
  requiredAtCreation: ["name", "visible"],
}
