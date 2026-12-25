import { Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm"

export type ClientVersionLimitName = "sync" | "signIn" | "repeat"

/**
 * The lowest version of the phone app allowed to sync, to offer sign-in, or to offer
 * events that repeat. No row: no limit.
 */
@Entity("client_version_limit")
export class ClientVersionLimit {
  @PrimaryColumn("text", {
    primaryKeyConstraintName: "PK_client_version_limit",
  })
  name: ClientVersionLimitName

  @Column("text")
  minimumVersion: string

  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt: Date
}
