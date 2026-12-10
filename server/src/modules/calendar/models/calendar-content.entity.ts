import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { Calendar } from "modules/calendar/models/calendar.entity"
import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  RelationId,
} from "typeorm"

const toDate = (val: Date | string | null | undefined): Date =>
  val == null
    ? (val as unknown as Date)
    : val instanceof Date
      ? val
      : new Date(val)

/**
 * Fast reviver for stored `CalendarEvent[]` JSON rows.
 * Replaces `class-transformer`'s `plainToInstance` reflection loop (~30x faster)
 * while preserving the exact `Date` instances callers expect on `startsAt`,
 * `endsAt`, and `exportedAt`.
 */
export const reviveCalendarEvents = (raw: unknown): CalendarEvent[] => {
  if (!Array.isArray(raw)) return raw as CalendarEvent[]
  const len = raw.length
  const out = new Array<CalendarEvent>(len)
  for (let i = 0; i < len; i++) {
    const item = raw[i]
    const ev = new CalendarEvent()
    ev.uid = item.uid
    ev.title = item.title
    ev.startsAt = toDate(item.startsAt)
    ev.endsAt = toDate(item.endsAt)
    ev.location = item.location
    ev.allDay = item.allDay
    ev.description = item.description
    ev.teachers = item.teachers
    ev.tags = item.tags
    ev.type = item.type
    ev.fields = item.fields
    ev.exportedAt = toDate(item.exportedAt)
    out[i] = ev
  }
  return out
}

@Entity()
export class CalendarContent {
  @PrimaryGeneratedColumn("uuid")
  id: string

  @Column("json", {
    transformer: {
      from: reviveCalendarEvents,
      to: (val) => val,
    },
  })
  events: CalendarEvent[]

  @OneToOne(() => Calendar)
  @JoinColumn()
  calendar: Calendar

  @RelationId((calendarContent: CalendarContent) => calendarContent.calendar)
  calendarId: string
}
