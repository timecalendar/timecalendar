import { ApiProperty } from "@nestjs/swagger"
import { INSTANT } from "modules/sync/kinds/field-options"

/**
 * A class as it was when the student wrote on it. The same shape as `ClassCopy`
 * of `client-core/src/classes/copy.ts`.
 */
export class ClassCopy {
  @ApiProperty({ type: String })
  uid: string

  @ApiProperty({ type: String, description: "Up to 2,000 characters." })
  title: string

  @ApiProperty({ type: String })
  titleKey: string

  @ApiProperty(INSTANT)
  start: string

  @ApiProperty({ ...INSTANT, nullable: true })
  end: string | null

  @ApiProperty({ type: String, nullable: true })
  location: string | null

  @ApiProperty({
    type: String,
    nullable: true,
    description: "A hint: the calendar may have been replaced since.",
  })
  calendarId: string | null

  @ApiProperty({
    type: Boolean,
    description: "Another class had the same title and start.",
  })
  hadTwin: boolean
}
