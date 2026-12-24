import { Matches } from "class-validator"
import {
  ApiExtraModels,
  ApiProperty,
  type ApiPropertyOptions,
} from "@nestjs/swagger"
import { nullableRef, type OrNull } from "modules/shared/helpers/nullable-ref"

export class AccountSummary {
  @ApiProperty({
    type: String,
    format: "uuid",
    description:
      "Random. Every request about the account names it. Its first 8 characters are the support code.",
  })
  id: string

  @ApiProperty({ type: String, format: "date-time" })
  createdAt: string
}

/**
 * Says to a device whether two answers are about the same person, before an
 * account exists: the first 32 hexadecimal digits of SHA-256 over the issuer, a
 * line break and the subject. Never logged, never kept on a device after
 * joining.
 */
const PERSON: ApiPropertyOptions = {
  type: String,
  pattern: "^[0-9a-f]{32}$",
}

export class StartAccountRequest {
  @ApiProperty({
    ...PERSON,
    description:
      "The person of the last answer of `GET /v1/account`. When it is not the one of the token, the answer is `OTHER_ACCOUNT` and nothing is read or created.",
  })
  @Matches(/^[0-9a-f]{32}$/u)
  person: string
}

@ApiExtraModels(AccountSummary)
export class AccountState {
  @ApiProperty({
    enum: ["none", "open", "closed"],
    description:
      "`none`: this person never started an account. `closed`: it was deleted, and its login is about to be.",
  })
  status: "none" | "open" | "closed"

  @ApiProperty({
    ...nullableRef(AccountSummary),
    description: "Null unless `status` is `open`.",
  })
  account: OrNull<AccountSummary>

  @ApiProperty({
    ...PERSON,
    description:
      "The person of the token, as an opaque text. Not kept on a device after joining.",
  })
  person: string
}
