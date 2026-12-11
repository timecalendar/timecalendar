import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import { CalendarCustomData } from "modules/calendar-sync/models/calendar-custom-data"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { School } from "modules/school/models/school.entity"
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  RelationId,
  UpdateDateColumn,
} from "typeorm"

@Entity()
export class Calendar {
  @PrimaryGeneratedColumn("uuid")
  id: string

  @Column()
  @Index()
  token: string

  @Column()
  name: string

  @Column({ type: "varchar", nullable: true })
  schoolName: string | null

  @Column()
  url: string

  @Column("json", { nullable: true })
  customData: CalendarCustomData | null

  @ManyToOne(() => School, { nullable: true })
  school?: School

  @RelationId((calendar: Calendar) => calendar.school)
  schoolId?: string

  @Column()
  @Index("IDX_calendar_lastUpdatedAt")
  lastUpdatedAt: Date

  /**
   * When this calendar may next be fetched upstream. Never null: a missing plan
   * must read as "due now", never as "never due".
   */
  @Column({ type: "timestamp", default: () => "now()" })
  @Index("IDX_calendar_syncPlannedAt")
  syncPlannedAt: Date

  @Column({ type: "timestamp", nullable: true })
  @Index("IDX_calendar_lastAccessedAt")
  lastAccessedAt: Date | null

  @CreateDateColumn()
  createdAt: Date

  @UpdateDateColumn()
  updatedAt: Date

  @DeleteDateColumn()
  deletedAt?: Date

  @OneToOne(
    () => CalendarContent,
    (calendarContent) => calendarContent.calendar,
  )
  content: CalendarContent

  @OneToMany(() => CalendarLog, (calendarLog) => calendarLog.calendar)
  logs: CalendarLog[]
}
