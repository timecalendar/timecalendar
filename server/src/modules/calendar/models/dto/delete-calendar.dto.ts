import { IsNotEmpty, IsString } from "class-validator"

export class DeleteCalendarDto {
  /** The secret calendar token identifying the calendar to delete. */
  @IsString()
  @IsNotEmpty()
  token: string
}
