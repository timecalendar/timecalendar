import { ApiProperty } from "@nestjs/swagger"

// The same shapes as `Repeat` and `DateOf` of `client-core/src/events/repeat.ts`,
// which computes the dates. The server only stores them.

const UNITS = ["day", "week", "month", "year"] as const

/** How an event repeats. A change writes the whole rule. */
export class Repeat {
  @ApiProperty({
    type: String,
    format: "date",
    description: "The day of the first date.",
  })
  from: string

  @ApiProperty({
    type: "integer",
    description: "How many days the student moved the series. 0 at first.",
  })
  shift: number

  @ApiProperty({
    type: "integer",
    minimum: 1,
    maximum: 99,
    description: "1 for every week, 2 for every other week.",
  })
  every: number

  @ApiProperty({ type: String, enum: UNITS })
  unit: (typeof UNITS)[number]

  @ApiProperty({
    type: [Number],
    nullable: true,
    minItems: 2,
    description:
      "For weeks only, and with two days or more: sorted, 1 is Monday and 7 is Sunday.",
  })
  weekdays: number[] | null

  @ApiProperty({
    type: String,
    format: "date",
    nullable: true,
    description: "The last day it may happen on. Null: it never ends.",
  })
  until: string | null

  @ApiProperty({
    type: String,
    maxLength: 64,
    example: "Europe/Paris",
    description:
      "The place whose clock it follows. The server takes one that it does not know.",
  })
  zone: string
}

/** The name of one date of a series, which never changes. */
export class DateOfSeries {
  @ApiProperty({
    type: String,
    description: "The first series, also once it was cut in two or deleted.",
  })
  event: string

  @ApiProperty({
    type: String,
    format: "date",
    description: "The day that the rule gives, less `shift`.",
  })
  day: string
}
