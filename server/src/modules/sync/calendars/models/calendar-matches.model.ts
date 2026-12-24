import { ApiProperty } from "@nestjs/swagger"
import { ArrayMaxSize, IsArray, IsString } from "class-validator"
import { AccountName } from "modules/account/models/account-name.model"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"

export class CalendarMatchesRequest extends AccountName {
  @ApiProperty({
    type: [String],
    maxItems: SYNC_LIMITS.calendarMatches,
    description: "The tokens of the calendars on this device. Not stored.",
  })
  @IsArray()
  @ArrayMaxSize(SYNC_LIMITS.calendarMatches)
  @IsString({ each: true })
  tokens: string[]
}

export class CalendarMatch {
  @ApiProperty({ type: String })
  token: string

  @ApiProperty({
    type: String,
    description: "The id of the `calendar` record of this account.",
  })
  subscription: string
}

export class CalendarMatchesAnswer {
  @ApiProperty({
    type: [CalendarMatch],
    description: "Only the tokens whose calendar is already in this account.",
  })
  matches: CalendarMatch[]
}
