import { IsArray, IsBoolean, IsString, ValidateIf } from "class-validator"

export class SyncCalendarsDto {
  @IsArray()
  @IsString({ each: true })
  tokens: string[]

  /**
   * The app refreshes without the student. The answer is what the server has
   * saved: it asks no school and does not count the calendars as opened.
   */
  // Not IsOptional, which also lets null through.
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  background?: boolean
}
