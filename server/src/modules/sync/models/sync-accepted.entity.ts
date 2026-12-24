import { Account } from "modules/account/models/account.entity"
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
 * A change already applied, so that a repeated one gets its first result. One
 * row also for each id the change replaced. Kept 180 days.
 */
@Entity("sync_accepted")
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
   * The fields this change itself wrote, with the version it gave them. Only
   * they count as seen when a later change replaces this one. Empty when it
   * wrote nothing, and for an id that another change replaced.
   */
  @Column("jsonb", { default: {} })
  written: Record<string, number>

  @CreateDateColumn({ type: "timestamptz" })
  @Index("IDX_sync_accepted_acceptedAt")
  acceptedAt: Date
}
