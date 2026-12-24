import { Account } from "modules/account/models/account.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from "typeorm"

/**
 * The link between a subscription of an account, a `calendar` record of
 * `sync_record`, and the calendar of the server. It disappears with either. While
 * it is live, the job for unused calendars leaves the calendar.
 */
@Entity("account_calendar")
@Index("UQ_account_calendar_live_address", ["accountId", "addressKey"], {
  unique: true,
  where: `"deletedAt" IS NULL`,
})
export class AccountCalendar {
  @PrimaryColumn("uuid", { primaryKeyConstraintName: "PK_account_calendar" })
  accountId: string

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({
    name: "accountId",
    foreignKeyConstraintName: "FK_account_calendar_account",
  })
  account?: Account

  @PrimaryColumn("text", { primaryKeyConstraintName: "PK_account_calendar" })
  subscriptionId: string

  /** Indexed: the job for unused calendars deletes many at a time. */
  @Column("uuid")
  @Index("IDX_account_calendar_calendarId")
  calendarId: string

  @ManyToOne(() => Calendar, { onDelete: "CASCADE" })
  @JoinColumn({
    name: "calendarId",
    foreignKeyConstraintName: "FK_account_calendar_calendar",
  })
  calendar?: Calendar

  /** Hash of the cleaned address, the school and the import settings. */
  @Column("text")
  addressKey: string

  @CreateDateColumn({ type: "timestamptz" })
  createdAt: Date

  /**
   * Set when the subscription is removed. Support can bring it back for 30 days,
   * then the daily cleanup deletes the row. It no longer keeps the calendar: one
   * that nobody used for a year is deleted, and this row with it.
   */
  @Column("timestamptz", { nullable: true })
  deletedAt: Date | null
}
