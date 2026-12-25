import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarFetchClassification } from "modules/fetch/models/calendar-fetch-failure"
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
} from "typeorm"

/**
 * How the refreshes of a calendar go: the last one that worked, and the series of
 * failures since. A row appears at the first refresh after the table was made.
 */
@Entity()
@Index("IDX_calendar_refresh_host_workedAt", ["host", "workedAt"])
export class CalendarRefresh {
  @PrimaryColumn("uuid")
  calendarId: string

  @OneToOne(() => Calendar, { onDelete: "CASCADE" })
  @JoinColumn({ name: "calendarId" })
  calendar?: Calendar

  /** The exact host of the link: one school can have several sites. Empty when unreadable. */
  @Column("text")
  host: string

  /** Tells two links of one host apart, without a second copy of the link. */
  @Column("text")
  linkHash: string

  @Column("timestamptz", { nullable: true })
  workedAt: Date | null

  /** The first failure since the last success. Null when the last refresh worked. */
  @Column("timestamptz", { nullable: true })
  failingSince: Date | null

  /** On how many different days (UTC) a refresh failed, in this series. */
  @Column("integer", { default: 0 })
  failedDays: number

  @Column("date", { nullable: true })
  lastFailedOn: string | null

  @Column("text", { nullable: true })
  lastFailure: CalendarFetchClassification | null
}
