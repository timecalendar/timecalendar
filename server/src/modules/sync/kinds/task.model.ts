import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from "@nestjs/swagger"
import { ClassCopy } from "modules/sync/kinds/class-copy.model"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

export class TaskOfClass {
  @ApiProperty({ type: ClassCopy })
  class: ClassCopy
}

export class TaskOfPersonalEvent {
  @ApiProperty({ type: String, description: "The id of the event." })
  personalEvent: string
}

@ApiExtraModels(TaskOfClass, TaskOfPersonalEvent)
export class TaskFields {
  @ApiPropertyOptional({
    oneOf: [
      { $ref: getSchemaPath(TaskOfClass) },
      { $ref: getSchemaPath(TaskOfPersonalEvent) },
    ],
  })
  owner?: TaskOfClass | TaskOfPersonalEvent

  @ApiPropertyOptional({ type: String })
  text?: string

  @ApiPropertyOptional({ type: Boolean })
  done?: boolean

  @ApiPropertyOptional({
    type: String,
    pattern: "^[0-9A-Za-z]{1,128}$",
    description:
      "Its place among the tasks of the same owner, compared byte by byte, then by record id.",
  })
  position?: string
}

export const taskKind: SyncKind<TaskFields> = {
  kind: "task",
  deletable: true,
  requiredAtCreation: ["owner", "text"],
}
