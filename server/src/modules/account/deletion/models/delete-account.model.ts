import { ApiProperty } from "@nestjs/swagger"
import { IsNotEmpty, IsString, ValidateIf } from "class-validator"
import { AccountName } from "modules/account/models/account-name.model"

export class DeleteAccountRequest extends AccountName {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The access token of a second sign-in with Apple, made just before. It lets the server withdraw the access given at Apple. Null when the person never used Apple.",
  })
  @ValidateIf(
    (request: DeleteAccountRequest) => request.appleConfirmation !== null,
  )
  @IsString()
  @IsNotEmpty()
  appleConfirmation: string | null
}

export class DeleteAccountAnswer {
  @ApiProperty({
    enum: ["withdrawn", "failed", "skipped"],
    description:
      "What happened at Apple. The account is deleted in every case. After `failed`, the student removes the access in their Apple settings.",
  })
  apple: "withdrawn" | "failed" | "skipped"
}
