import {
  type ClassCopy,
  getClassMarkKey,
  getIdOnlyMarkKey,
} from "../../../src/classes"
import { normalizeSubjectKey } from "../../../src/subjects"
import {
  type CalendarOnServer,
  type Change,
  type Fields,
  getSubjectRecordId,
  type SyncRequest,
} from "../../../src/sync/contract"
import type { ServerState, StoredField, StoredRecord } from "./types"

// What the examples share: one student, one account, a few items.

/** A readable UUID: `id("e", 1)` is an event, `id("c", 7)` a change. */
export const id = (letter: string, number: number) => {
  const digits = String(number).padStart(4, "0")
  return `${letter.repeat(4)}${digits}-0000-4000-8000-00000000${digits}`
}

/** `getPerson` of the student, and of somebody else. */
export const PERSON = "156e7866245aa14cc6aeed675f26185a"
export const ACCOUNT = "0d521f3a-6c1e-4b7a-9f20-3c5d7e9a1b02"
export const EPOCH = "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f"
export const FORMER_EPOCH = "5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d"
export const OLDEST_EPOCH = "4d3c2b1a-0f9e-4b8c-9d7e-5f4a3b2c1d0e"
export const NEXT_EPOCH = "7a2d3e4f-5b6c-4d7e-9f8a-0b1c2d3e4f50"

/** The server's clock, and the device's when it is right. */
export const NOW = "2026-10-04T09:12:31Z"
/** When the fields of the examples were typed. */
export const MONDAY = "2026-09-28T10:00:00Z"

export const EVENT = id("e", 1)
export const EVENT_TASK = id("a", 1)
export const CLASS_TASK = id("a", 2)
export const CALENDAR = id("5", 1)
export const OTHER_CALENDAR = id("5", 2)

const calendarOnServer = (
  number: number,
  name: string,
  schoolName: string | null,
  school = number,
): CalendarOnServer => ({
  id: id("d", number),
  token: `aB3dE5gH7jK9mN2pQ4r${number}`,
  name,
  schoolName,
  schoolId: schoolName === null ? null : id("f", school),
  lastUpdatedAt: "2026-10-04T06:00:00.000Z",
  createdAt: "2026-09-02T08:00:00.000Z",
})

export const INFO = calendarOnServer(1, "L3 Info", "Université de Rennes")
/** The same school link, imported a second time. */
export const INFO_AGAIN = calendarOnServer(
  2,
  "L3 Info",
  "Université de Rennes",
  1,
)
export const ENGLISH = calendarOnServer(3, "Anglais B2", null)
/** The same address, read with the rules of another school. */
export const INFO_OTHER_SCHOOL = calendarOnServer(
  4,
  "L3 Info",
  "Université de Nantes",
)
/** The same address and school, imported with a sign-in. */
export const INFO_OTHER_SETTINGS = calendarOnServer(
  5,
  "L3 Info",
  "Université de Rennes",
  1,
)

export const CALENDARS: ServerState["calendars"] = [
  { address: "l3-info", customData: null, calendar: INFO },
  { address: "l3-info", customData: null, calendar: INFO_AGAIN },
  { address: "anglais-b2", customData: null, calendar: ENGLISH },
  { address: "l3-info", customData: null, calendar: INFO_OTHER_SCHOOL },
  {
    address: "l3-info",
    customData: { auth: { username: "example", password: "example" } },
    calendar: INFO_OTHER_SETTINGS,
  },
]

export const ALGEBRA = "Algèbre linéaire"
export const subjectId = (title: string) => {
  const record = getSubjectRecordId(normalizeSubjectKey(title))
  if (record === null) throw new Error("A blank title has no subject")
  return record
}
const markId = (key: string | null) => {
  if (key === null) throw new Error("This class cannot be marked")
  return key
}

export const classCopy = (title: string): ClassCopy => ({
  uid: "Cours-3651-1-INFO",
  title,
  titleKey: normalizeSubjectKey(title),
  start: "2026-10-05T06:00:00Z",
  end: "2026-10-05T08:00:00Z",
  location: "Amphi B",
  calendarId: INFO.id,
  hadTwin: false,
})
/** The id of a class, written before copies existed. */
export const CLASS_ID = "ADE60504c"
export const ALGEBRA_CLASS = classCopy("Algèbre linéaire TD")
export const classMarkId = (copy: ClassCopy) => markId(getClassMarkKey(copy))
export const OLD_MARK = markId(getIdOnlyMarkKey(CLASS_ID))

/** 1,258 characters, the longest title seen in a real school. */
export const LONG_TITLE = "Séminaire de méthodologie, groupe élargi. "
  .repeat(30)
  .slice(0, 1258)

export const TIME = {
  startsAt: "2026-10-20T13:00:00Z",
  endsAt: "2026-10-20T13:30:00Z",
} as const

export const DENTIST = {
  title: "Dentiste",
  color: "#2F6FED",
  time: TIME,
  location: "12 rue des Lilas",
} as const

export const VITALE = {
  owner: { personalEvent: EVENT },
  text: "Apporter la carte Vitale",
  done: false,
  position: "V",
} as const

export const REPORT = {
  owner: { class: ALGEBRA_CLASS },
  text: "Rendre le TP avant midi",
  done: false,
  position: "V",
} as const

/** A field of the account, as it was accepted. */
export const field = (
  value: Fields[string],
  version: number,
  typed = MONDAY,
): StoredField => ({
  value,
  version,
  typed,
})

/** A record whose fields were all accepted at once, then `later` ones. */
export function stored(
  kind: string,
  record: string,
  version: number,
  fields: Fields,
  later: Record<string, StoredField> = {},
  typed = MONDAY,
): StoredRecord {
  const all = {
    ...Object.fromEntries(
      Object.entries(fields).map(([name, value]) => [
        name,
        field(value, version, typed),
      ]),
    ),
    ...later,
  }
  const versions = Object.values(all).map((one) => one.version)
  return { kind, record, version: Math.max(...versions), fields: all }
}

/** Fields that were all written with `version`, except those of `later`. */
export const writtenAt = (
  version: number,
  fields: Fields,
  later: Record<string, number> = {},
): Record<string, number> => ({
  ...Object.fromEntries(Object.keys(fields).map((name) => [name, version])),
  ...later,
})

/** `calendar` is the id of the calendar of the server, null when it is gone. */
export const storedCalendar = (
  record: string,
  version: number,
  fields: Fields,
  calendar: string | null,
): StoredRecord => ({
  ...stored("calendar", record, version, fields),
  calendar,
})

export const server = (
  version: number,
  records: StoredRecord[],
  rest: Partial<ServerState> = {},
): ServerState => ({
  now: NOW,
  account: { id: ACCOUNT, epoch: EPOCH, version, restores: [] },
  calendars: [],
  records,
  accepted: [],
  ...rest,
})

export const request = (
  position: number,
  changes: readonly Change[] = [],
  rest: Partial<SyncRequest> = {},
): SyncRequest => ({
  account: ACCOUNT,
  epoch: EPOCH,
  position,
  sentAt: NOW,
  format: 1,
  changes,
  ...rest,
})

export const SYNC = {
  route: "POST /v1/sync",
  is: "exchange",
  status: 200,
} as const

/** What an answer says when nothing special happened. */
export const page = {
  epoch: EPOCH,
  restart: false,
  restores: null,
  more: false,
} as const

/** When the changes were typed. */
export const AT = "2026-10-04T08:55:02Z"
export const MEANWHILE = "2026-10-04T08:58:00Z"
export const LATER = "2026-10-04T09:05:00Z"
