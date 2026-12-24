import { Account } from "modules/account/models/account.entity"
import { bigintNumber } from "modules/shared/helpers/bigint-number.transformer"
import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from "typeorm"

/** What the server remembers about one field, besides its value. */
export interface FieldVersion {
  version: number
  /** When it was typed, in server time: milliseconds since 1970. 0 for a repair. */
  typed: number
}

/** One item of one account, or the marker of a deleted id. */
@Entity("sync_record")
@Index("IDX_sync_record_account_version", ["accountId", "version"], {
  unique: true,
})
@Index("IDX_sync_record_text_to_blank", ["deletedAt"], {
  where: `"deletedAt" IS NOT NULL AND "blankedAt" IS NULL`,
})
@Check(
  "CHK_sync_record_merged_is_deleted",
  `"mergedInto" IS NULL OR "deletedAt" IS NOT NULL`,
)
export class SyncRecord {
  @PrimaryColumn("uuid", { primaryKeyConstraintName: "PK_sync_record" })
  accountId: string

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({
    name: "accountId",
    foreignKeyConstraintName: "FK_sync_record_account",
  })
  account?: Account

  /** Not an enum: a new kind needs no migration. */
  @PrimaryColumn("text", { primaryKeyConstraintName: "PK_sync_record" })
  kind: string

  @PrimaryColumn("text", { primaryKeyConstraintName: "PK_sync_record" })
  recordId: string

  @Column("bigint", { transformer: bigintNumber })
  version: number

  /**
   * An absent field was never set, null was cleared. A deleted item keeps its
   * last values here until `blankedAt`, so that support can bring it back.
   */
  @Column("jsonb", { default: {} })
  fields: Record<string, unknown>

  /** By field name. */
  @Column("jsonb", { default: {} })
  fieldVersions: Record<string, FieldVersion>

  @Column("timestamptz", { nullable: true })
  deletedAt: Date | null

  /** For a calendar already in the account: the id that stays. */
  @Column("text", { nullable: true })
  mergedInto: string | null

  /** The whole item, when its deletion threw away a text unseen. Sent with it. */
  @Column("jsonb", { nullable: true })
  discarded: Record<string, unknown> | null

  /** When the texts of a deleted item were erased. */
  @Column("timestamptz", { nullable: true })
  blankedAt: Date | null
}
