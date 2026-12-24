import { Account } from "modules/account/models/account.entity"
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from "typeorm"

/**
 * A change already applied, so that a repeated one gets its first result. One
 * row also for each id the change replaced. Kept 180 days.
 */
@Entity("sync_accepted")
@Check(
  "CHK_sync_accepted_written_has_record",
  `"written" = '{}' OR ("kind" IS NOT NULL AND "recordId" IS NOT NULL)`,
)
export class SyncAccepted {
  @PrimaryColumn("uuid", { primaryKeyConstraintName: "PK_sync_accepted" })
  accountId: string

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({
    name: "accountId",
    foreignKeyConstraintName: "FK_sync_accepted_account",
  })
  account?: Account

  @PrimaryColumn("text", { primaryKeyConstraintName: "PK_sync_accepted" })
  changeId: string

  /** The result sent to the device. It holds no text of the student. */
  @Column("jsonb")
  result: Record<string, unknown>

  /**
   * The item really written: for a merged calendar, the one that stays. Null
   * when nothing was written, and for an id that another change replaced.
   */
  @Column("text", { nullable: true })
  kind: string | null

  @Column("text", { nullable: true })
  recordId: string | null

  /**
   * The fields this change itself wrote on that item, with the version it gave
   * them. They count as seen when a later change on the same item replaces this
   * one: an event and a task both have a `title`.
   */
  @Column("jsonb", { default: {} })
  written: Record<string, number>

  @CreateDateColumn({ type: "timestamptz" })
  @Index("IDX_sync_accepted_acceptedAt")
  acceptedAt: Date
}
