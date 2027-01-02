import { ApiHideProperty, ApiProperty } from "@nestjs/swagger"
import { Type } from "class-transformer"
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator"
import {
  CalendarEventCustomFields,
  EventSource,
  EventTag,
  EventType,
} from "modules/fetch/models/event.model"

export class CalendarEvent {
  @IsString()
  uid: string

  @IsString()
  title: string

  @Type(() => Date)
  @IsDate()
  startsAt: Date

  @Type(() => Date)
  @IsDate()
  endsAt: Date

  @IsString()
  @IsOptional()
  location: string | null

  @IsBoolean()
  allDay: boolean

  @IsString()
  @IsOptional()
  description: string | null

  @IsArray()
  @IsString({ each: true })
  teachers: string[]

  @Type(() => EventTag)
  @ValidateNested()
  tags: EventTag[]

  @IsEnum(EventType)
  @ApiProperty({
    enum: EventType,
    enumName: "EventTypeEnum",
  })
  type: EventType

  @Type(() => CalendarEventCustomFields)
  fields: CalendarEventCustomFields | null

  @Type(() => Date)
  @IsDate()
  exportedAt: Date

  /** Only in the database: the public answers leave it out. */
  @ApiHideProperty()
  @IsOptional()
  source?: EventSource
}
