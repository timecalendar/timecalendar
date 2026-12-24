import { ApiProperty } from "@nestjs/swagger"
import { AccountName } from "modules/account/models/account-name.model"

export class SignOutOthersRequest extends AccountName {}

export class SignOutOthersAnswer {
  @ApiProperty({
    type: Boolean,
    description: "Always true: the device that asks stays signed in.",
  })
  currentSessionKept: boolean
}
