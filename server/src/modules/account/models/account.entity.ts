import { bigintNumber } from "modules/shared/helpers/bigint-number.transformer"
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from "typeorm"

/** One restore of the database, as every device receives it. */
export interface AccountRestore {
  /** The epoch before the restore. */
  epoch: string
  /** The counter at that moment. */
  position: number
}

/** A student who started an account. No name, no email, no school. */
@Entity("account")
@Unique("UQ_account_issuer_subject", ["issuer", "subject"])
export class Account {
  /** Random. The support code is its first 8 hexadecimal digits. */
  @PrimaryGeneratedColumn("uuid", { primaryKeyConstraintName: "PK_account" })
  id: string

  @Column("text")
  issuer: string

  @Column("text")
  subject: string

  @Column("uuid", { default: () => "uuid_generate_v4()" })
  epoch: string

  /** The oldest first. */
  @Column("jsonb", { default: [] })
  restores: AccountRestore[]

  /** The counter: the version of the last changed record. */
  @Column("bigint", { default: 0, transformer: bigintNumber })
  version: number

  /** Size of the texts kept in `sync_record`. */
  @Column("bigint", { default: 0, transformer: bigintNumber })
  storedBytes: number

  @Column("int", { default: 0 })
  liveRecords: number

  /** Live records and deletion markers. */
  @Column("int", { default: 0 })
  totalRecords: number

  @CreateDateColumn({ type: "timestamptz" })
  createdAt: Date

  /** Moved at most once a day. */
  @Column("timestamptz", { default: () => "now()" })
  @Index("IDX_account_lastUsedAt")
  lastUsedAt: Date

  /**
   * When the last 30 days of an unused account started: the email left, or it
   * was clear that nobody can be written to.
   */
  @Column("timestamptz", { nullable: true })
  unusedWarningSentAt: Date | null

  /** Set by support: sync answers as during a pause. */
  @Column("timestamptz", { nullable: true })
  blockedAt: Date | null
}
