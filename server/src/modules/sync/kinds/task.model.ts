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

/** A task older than the copies of classes, whose class had already gone. */
export class TaskOfClassId {
  @ApiProperty({
    type: String,
    description:
      "The id the school gave to a class that is gone, 1 to 512 bytes.",
  })
  classId: string
}

@ApiExtraModels(TaskOfClass, TaskOfPersonalEvent, TaskOfClassId)
export class TaskFields {
  @ApiPropertyOptional({
    oneOf: [
      { $ref: getSchemaPath(TaskOfClass) },
      { $ref: getSchemaPath(TaskOfPersonalEvent) },
      { $ref: getSchemaPath(TaskOfClassId) },
    ],
  })
  owner?: TaskOfClass | TaskOfPersonalEvent | TaskOfClassId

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
