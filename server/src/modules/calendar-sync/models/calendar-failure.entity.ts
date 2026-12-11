import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm"

@Entity()
export class CalendarFailure {
  @PrimaryGeneratedColumn("uuid")
  id: string

  @Column()
  url: string

  @Column()
  error: string

  @CreateDateColumn()
  @Index("IDX_calendar_failure_createdAt")
  createdAt: Date

  @UpdateDateColumn()
  updatedAt: Date
}
