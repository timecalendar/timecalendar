import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
  type ApiPropertyOptions,
} from "@nestjs/swagger"
import { CalendarOnServer } from "modules/sync/models/calendar-on-server.model"
import { nullableRef, type OrNull } from "modules/shared/helpers/nullable-ref"
import { SYNC_KINDS } from "modules/sync/kinds/sync-kinds.model"

/**
 * The messages of `POST /v1/sync`.
 *
 * They only describe: the route checks a request by itself, one change at a
 * time, and never refuses a field or a kind it does not know as a whole. So the
 * objects stay open, and `kind`, `reason` are texts whose known values are named
 * in the description. An absent field was never set, null was cleared.
 */
const KIND: ApiPropertyOptions = {
  type: String,
  description: `Known today: ${SYNC_KINDS.map(({ kind }) => kind).join(", ")}. A device keeps what it does not know.`,
  example: "personalEvent",
}

const RECORD: ApiPropertyOptions = {
  type: String,
  description: "The id of the item, 1 to 512 bytes.",
}

const POSITION: ApiPropertyOptions = { type: "integer", minimum: 0 }

const FIELDS_DESCRIPTION =
  "By field name, with the values of `SyncFieldsByKind`. An absent field was never set, null was cleared."

class SyncChangeBase {
  @ApiProperty({
    type: String,
    description: "Random, made when the student edits. Applied once.",
  })
  id: string

  @ApiProperty(KIND)
  kind: string

  @ApiProperty(RECORD)
  record: string

  @ApiProperty({
    type: String,
    format: "date-time",
    nullable: true,
    description:
      "The time shown by the device at the edit. Null for a repair, which nobody typed.",
  })
  at: string | null

  @ApiProperty({
    ...POSITION,
    description: "The counter the device had reached at the edit.",
  })
  seen: number

  @ApiPropertyOptional({
    type: [String],
    description:
      "Ids of earlier changes this one replaces, the oldest first. The server reads the last 500.",
  })
  replaces?: string[]
}

export class SyncSetChange extends SyncChangeBase {
  @ApiProperty({
    type: "object",
    additionalProperties: true,
    description: `One field, or all of them for a new item. ${FIELDS_DESCRIPTION}`,
    example: { title: "Dentiste" },
  })
  set: Record<string, unknown>

  @ApiPropertyOptional({
    type: String,
    description:
      "Creating a calendar, or adding again one that the server no longer has: the token of the school calendar. Checked, never stored.",
  })
  link?: string
}

export class SyncDeleteChange extends SyncChangeBase {
  @ApiProperty({ type: Boolean, enum: [true] })
  delete: true

  @ApiPropertyOptional({
    type: Boolean,
    enum: [true],
    description:
      "Only for a task whose event the student deleted, and not the task itself. `at` is the time of its move to that event. When the task was moved later elsewhere, it stays, and the result is `older`. Ignored on any other change.",
  })
  withEvent?: true

  @ApiPropertyOptional({
    type: [String],
    description:
      "Only for an event: the ids of the tasks that the device showed on it, also when there are none. The server reads the first 500. A task of the event that is not in the list counts as not seen, and is offered back with the event. Without the list, only `seen` decides. Never a reason to refuse the change. Ignored on any other change.",
  })
  tasks?: string[]
}

@ApiExtraModels(SyncSetChange, SyncDeleteChange)
export class SyncRequest {
  @ApiProperty({
    type: String,
    format: "uuid",
    description:
      "The account this device holds. When it is not the one of the token, the answer is `OTHER_ACCOUNT` and nothing is read.",
  })
  account: string

  @ApiProperty({
    type: String,
    format: "uuid",
    nullable: true,
    description: "Null only with position 0.",
  })
  epoch: string | null

  @ApiProperty({
    ...POSITION,
    description:
      "The position of the last page applied. 0 downloads everything.",
  })
  position: number

  @ApiProperty({
    type: String,
    format: "date-time",
    description: "The time shown by the device now.",
  })
  sentAt: string

  @ApiProperty({ type: "integer", minimum: 1, example: 1 })
  format: number

  @ApiProperty({
    type: "array",
    items: { $ref: "#/components/schemas/SyncChange" },
    description: "In the order of the edits. Empty to download only.",
  })
  changes: (SyncSetChange | SyncDeleteChange)[]
}

export class SyncRefusal {
  @ApiProperty({
    type: String,
    nullable: true,
    description: "Null when the whole item is refused.",
    example: "note",
  })
  field: string | null

  @ApiProperty({
    type: String,
    description:
      "Known today: too_long, invalid, unknown_field, unknown_kind, not_deletable, incomplete, calendar_not_found, too_many_calendars, account_full, record_too_large. A device treats another one like `invalid`.",
    example: "too_long",
  })
  reason: string
}

export class SyncResult {
  @ApiProperty({ type: String, description: "The id of the change." })
  id: string

  @ApiProperty({
    enum: ["ok", "older", "gone", "merged", "refused"],
    description:
      "`older`: every field was changed later elsewhere, and those values stay, or the task of a deletion with `withEvent` was moved later, and it stays. `gone`: the item is deleted. `merged`: this calendar is already in the account, under the id `into`.",
  })
  status: "ok" | "older" | "gone" | "merged" | "refused"

  @ApiPropertyOptional({
    ...POSITION,
    description:
      "With `ok`, `older` (the value that stays) and `gone` (the deletion).",
  })
  version?: number

  @ApiPropertyOptional({
    type: [String],
    description:
      "With `ok` and `merged`, for a change of several fields: the names of those where the value of the account stays.",
  })
  older?: string[]

  @ApiPropertyOptional({ type: String, description: "Only with `merged`." })
  into?: string

  @ApiPropertyOptional({
    type: [SyncRefusal],
    description:
      "With `refused`. Also with `ok`, `older` and `merged`, for the fields that were left out.",
  })
  refused?: SyncRefusal[]
}

@ApiExtraModels(CalendarOnServer)
export class SyncLiveRecord {
  @ApiProperty(KIND)
  kind: string

  @ApiProperty(RECORD)
  record: string

  @ApiProperty(POSITION)
  version: number

  @ApiProperty({
    type: "object",
    additionalProperties: true,
    description: FIELDS_DESCRIPTION,
  })
  fields: Record<string, unknown>

  @ApiPropertyOptional({
    ...nullableRef(CalendarOnServer),
    description:
      "Only on the kind `calendar`: what the server knows about the school calendar. Null when it no longer has it.",
  })
  calendar?: OrNull<CalendarOnServer>
}

export class SyncDeletedRecord {
  @ApiProperty(KIND)
  kind: string

  @ApiProperty(RECORD)
  record: string

  @ApiProperty(POSITION)
  version: number

  @ApiProperty({ type: Boolean, enum: [true] })
  deleted: true

  @ApiPropertyOptional({
    type: "object",
    additionalProperties: true,
    description:
      "The whole item as it was, when the deletion threw away a text the deleting device had not seen. An event and the tasks deleted with it all have it, or none. For 30 days.",
  })
  discarded?: Record<string, unknown>

  @ApiPropertyOptional({
    type: "object",
    additionalProperties: { type: "integer", minimum: 0 },
    description:
      "With `discarded`: by field name, the version that its value was written with. A field without one is not known.",
  })
  discardedVersions?: Record<string, number>

  @ApiPropertyOptional({
    type: String,
    description: "For a calendar that was merged: the id that stays.",
  })
  mergedInto?: string
}

export class SyncRestore {
  @ApiProperty({
    type: String,
    format: "uuid",
    description: "The epoch before the restore.",
  })
  epoch: string

  @ApiProperty({ ...POSITION, description: "The counter at that moment." })
  position: number
}

@ApiExtraModels(SyncLiveRecord, SyncDeletedRecord)
export class SyncAnswer {
  @ApiProperty({ type: String, format: "uuid" })
  epoch: string

  @ApiProperty({
    type: Boolean,
    description:
      "The device is not at a place this server knows. Nothing was applied, and it downloads from position 0.",
  })
  restart: boolean

  @ApiProperty({
    type: [SyncRestore],
    nullable: true,
    description:
      "The oldest first. Filled with `restart` and on the first page from position 0, null otherwise.",
  })
  restores: SyncRestore[] | null

  @ApiProperty({
    type: [SyncResult],
    description:
      "In the order of the changes sent. Empty on a page that is not the last. When the last page is full it stops early, with `more`. A change without a result was not applied.",
  })
  results: SyncResult[]

  @ApiProperty({
    type: "array",
    items: { $ref: "#/components/schemas/SyncRecord" },
    description:
      "One page above the position of the device, and the present state of the item of each change that was repeated, `older`, `gone` or `merged`.",
  })
  records: (SyncLiveRecord | SyncDeletedRecord)[]

  @ApiProperty({
    ...POSITION,
    description: "Where the next request starts.",
  })
  position: number

  @ApiProperty({ type: Boolean, description: "Another page is waiting." })
  more: boolean

  @ApiProperty({
    ...POSITION,
    nullable: true,
    description:
      "How many live records the account holds. Null while `more` is true and with `restart`.",
  })
  count: number | null
}

/** Named, so that the apps get one type for each instead of a numbered one. */
export const SYNC_UNIONS = {
  SyncChange: {
    oneOf: [
      { $ref: getSchemaPath(SyncSetChange) },
      { $ref: getSchemaPath(SyncDeleteChange) },
    ],
  },
  SyncRecord: {
    oneOf: [
      { $ref: getSchemaPath(SyncLiveRecord) },
      { $ref: getSchemaPath(SyncDeletedRecord) },
    ],
  },
}
