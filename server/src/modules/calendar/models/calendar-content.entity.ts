import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { Calendar } from "modules/calendar/models/calendar.entity"
import {
  AfterLoad,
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

/** A `CalendarEvent` as stored in the JSON column: its dates are ISO strings. */
type StoredCalendarEvent = Omit<
  CalendarEvent,
  "startsAt" | "endsAt" | "exportedAt"
> & {
  startsAt: Date | string | null
  endsAt: Date | string | null
  exportedAt: Date | string | null
}

/**
 * Fast reviver for stored `CalendarEvent[]` JSON rows.
 * Replaces `class-transformer`'s `plainToInstance` reflection loop (~30x faster)
 * while preserving the exact `Date` instances callers expect on `startsAt`,
 * `endsAt`, and `exportedAt`.
 */
export const reviveCalendarEvents = (raw: unknown): CalendarEvent[] => {
  if (!Array.isArray(raw)) return raw as CalendarEvent[]
  const rows = raw as StoredCalendarEvent[]
  const len = rows.length
  const out = new Array<CalendarEvent>(len)
  for (let i = 0; i < len; i++) {
    const item = rows[i]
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
    if (item.source) ev.source = item.source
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
      to: (val: CalendarEvent[]) => val,
    },
  })
  events: CalendarEvent[]

  /**
   * Latest successful sync timestamp for this content row. Updated on unchanged
   * syncs without rewriting the large `events` JSON column, and projected onto
   * events on load and public serialization.
   */
  @Column({ type: "timestamptz", nullable: true })
  exportedAt: Date | null

  @OneToOne(() => Calendar, { onDelete: "CASCADE" })
  @JoinColumn()
  calendar: Calendar

  @RelationId((calendarContent: CalendarContent) => calendarContent.calendar)
  calendarId: string

  @AfterLoad()
  applyContentExportedAt() {
    if (this.exportedAt && Array.isArray(this.events)) {
      for (let i = 0; i < this.events.length; i++) {
        this.events[i].exportedAt = this.exportedAt
      }
    }
  }
}
