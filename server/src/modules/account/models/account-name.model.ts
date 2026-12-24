import { ApiProperty } from "@nestjs/swagger"
import { IsUUID } from "class-validator"

/** A request names the account it is about, next to the token of the person. */
export class AccountName {
  @ApiProperty({
    type: String,
    format: "uuid",
    description:
      "The account this device holds. When it is not the one of the token, the answer is `OTHER_ACCOUNT` and nothing is read.",
  })
  @IsUUID()
  account: string
}
