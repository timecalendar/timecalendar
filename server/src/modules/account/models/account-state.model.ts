import { ApiExtraModels, ApiProperty, getSchemaPath } from "@nestjs/swagger"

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

@ApiExtraModels(AccountSummary)
export class AccountState {
  @ApiProperty({
    enum: ["none", "open", "closed"],
    description:
      "`none`: this person never started an account. `closed`: it was deleted, and its login is about to be.",
  })
  status: "none" | "open" | "closed"

  @ApiProperty({
    nullable: true,
    allOf: [{ $ref: getSchemaPath(AccountSummary) }],
    description: "Null unless `status` is `open`.",
  })
  account: AccountSummary | null
}
