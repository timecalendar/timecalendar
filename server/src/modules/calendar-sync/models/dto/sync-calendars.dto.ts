import { IsArray, IsString } from "class-validator"

export class SyncCalendarsDto {
  @IsArray()
  @IsString({ each: true })
  tokens: string[]
}
