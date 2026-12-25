import { ApiPropertyOptional } from "@nestjs/swagger"
import { DateOfSeries } from "modules/sync/kinds/repeat.model"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

/** One date of a series that the student hid. */
export class DateMarkFields {
  @ApiPropertyOptional({ type: DateOfSeries, description: "Set once." })
  date?: DateOfSeries

  @ApiPropertyOptional({ type: Boolean })
  hidden?: boolean
}

export const dateMarkKind: SyncKind<DateMarkFields> = {
  kind: "dateMark",
  deletable: false,
  requiredAtCreation: ["date", "hidden"],
}
