import { Column, Entity, Index, PrimaryColumn } from "typeorm"

@Entity("revoked_fcm_token")
export class RevokedFcmToken {
  @PrimaryColumn({ type: "varchar", length: 64 })
  tokenHash: string

  @Column({ type: "bigint", nullable: true })
  revokedGeneration: string | null

  @Index("IDX_revoked_fcm_token_revokedAt")
  @Column({ type: "timestamptz", default: () => "now()" })
  revokedAt: Date
}
