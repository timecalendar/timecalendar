import { Type } from "class-transformer"
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from "class-validator"
import {
  CALENDAR_NAME_MAX_LENGTH,
  TrimCalendarName,
} from "modules/calendar/helpers/calendar-name"
import { CalendarCustomData } from "modules/calendar-sync/models/calendar-custom-data"

export class CreateCalendarDto {
  @IsString()
  url: string

  @IsUUID()
  @ValidateIf((o: CreateCalendarDto) => o.schoolName === undefined)
  schoolId?: string

  @IsString()
  @ValidateIf((o: CreateCalendarDto) => o.schoolId === undefined)
  schoolName?: string

  @TrimCalendarName()
  @IsString()
  @MaxLength(CALENDAR_NAME_MAX_LENGTH)
  @IsOptional()
  name?: string

  /**
   * The reason of the first failure of this import, when an earlier try failed.
   * Only counted, to know which explanations help. Never refused: a later app
   * can know more reasons than this server.
   */
  @IsString()
  @MaxLength(64)
  @IsOptional()
  firstFailure?: string

  @Type(() => CalendarCustomData)
  @ValidateNested()
  @IsOptional()
  customData: CalendarCustomData | null = null
}
