import { Column, Entity, Index, PrimaryColumn } from "typeorm"

/**
 * A deleted account. Not linked to `account`, whose row is really deleted.
 * Issuer and subject are absent after a day, and when the row comes back from a
 * deletion record after a restore of the database.
 */
@Entity("closed_account")
@Index("IDX_closed_account_issuer_subject", ["issuer", "subject"], {
  where: `"issuer" IS NOT NULL`,
})
export class ClosedAccount {
  /** The id the account had. */
  @PrimaryColumn("uuid", { primaryKeyConstraintName: "PK_closed_account" })
  id: string

  @Column("text", { nullable: true })
  issuer: string | null

  @Column("text", { nullable: true })
  subject: string | null

  @Column("timestamptz", { default: () => "now()" })
  closedAt: Date

  /** When the deletion record reached the backup storage. */
  @Column("timestamptz", { nullable: true })
  recordWrittenAt: Date | null

  /** When the login was erased. Null: the deletion is not finished. */
  @Column("timestamptz", { nullable: true })
  loginErasedAt: Date | null
}
