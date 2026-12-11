import { MigrationInterface, QueryRunner } from "typeorm"

export class AddRevokedFcmToken1794000000002 implements MigrationInterface {
  name = "AddRevokedFcmToken1794000000002"

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "revoked_fcm_token" (
        "tokenHash" varchar(64) NOT NULL,
        "revokedGeneration" bigint,
        "revokedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_revoked_fcm_token_tokenHash" PRIMARY KEY ("tokenHash")
      )
    `)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_revoked_fcm_token_revokedAt"
      ON "revoked_fcm_token" ("revokedAt")
    `)
    await queryRunner.query(`
      ALTER TABLE "notification_subscription"
      ADD COLUMN IF NOT EXISTS "lastClientGeneration" bigint
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "notification_subscription"
      DROP COLUMN IF EXISTS "lastClientGeneration"
    `)
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_revoked_fcm_token_revokedAt"`,
    )
    await queryRunner.query(`DROP TABLE IF EXISTS "revoked_fcm_token"`)
  }
}
