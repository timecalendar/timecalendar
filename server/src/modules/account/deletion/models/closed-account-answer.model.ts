import { ApiProperty } from "@nestjs/swagger"

export class ClosedAccountAnswer {
  @ApiProperty({
    type: Boolean,
    description:
      "False for an open account and for an id that never existed alike.",
  })
  closed: boolean
}
