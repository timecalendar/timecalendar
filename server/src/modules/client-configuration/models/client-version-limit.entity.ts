import { Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm"

export type ClientVersionLimitName = "sync" | "signIn"

/** The lowest app version allowed to sync or to offer sign-in. No row: no limit. */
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
