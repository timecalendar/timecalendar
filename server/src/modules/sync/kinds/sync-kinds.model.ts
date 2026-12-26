import { ApiPropertyOptional } from "@nestjs/swagger"
import { CalendarFields, calendarKind } from "modules/sync/kinds/calendar.model"
import {
  ClassMarkFields,
  classMarkKind,
} from "modules/sync/kinds/class-mark.model"
import {
  DateMarkFields,
  dateMarkKind,
} from "modules/sync/kinds/date-mark.model"
import {
  PersonalEventFields,
  personalEventKind,
} from "modules/sync/kinds/personal-event.model"
import { SubjectFields, subjectKind } from "modules/sync/kinds/subject.model"
import { TaskFields, taskKind } from "modules/sync/kinds/task.model"

export const SYNC_KINDS = [
  calendarKind,
  subjectKind,
  classMarkKind,
  personalEventKind,
  taskKind,
  dateMarkKind,
]

/**
 * The fields of each kind known today, for the types of the apps and for the
 * tests. A message never contains it: `set` and `fields` stay open, because a
 * newer app may add a field or a kind.
 */
export class SyncFieldsByKind {
  @ApiPropertyOptional({ type: CalendarFields })
  calendar?: CalendarFields

  @ApiPropertyOptional({ type: SubjectFields })
  subject?: SubjectFields

  @ApiPropertyOptional({ type: ClassMarkFields })
  classMark?: ClassMarkFields

  @ApiPropertyOptional({ type: PersonalEventFields })
  personalEvent?: PersonalEventFields

  @ApiPropertyOptional({ type: TaskFields })
  task?: TaskFields

  @ApiPropertyOptional({ type: DateMarkFields })
  dateMark?: DateMarkFields
}
