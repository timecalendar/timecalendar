import { MigrationInterface, QueryRunner } from "typeorm"

/**
 * The tables of accounts and sync. Nothing uses them yet.
 *
 * Only new, empty tables: the one existing table it touches is `calendar`, for
 * a foreign key added last, which waits at most 5 seconds for its lock.
 */
export class AddAccountsAndSync1795000000000 implements MigrationInterface {
  name = "AddAccountsAndSync1795000000000"

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`SET LOCAL lock_timeout = '5s'`)

    await queryRunner.query(`
      CREATE TABLE "account" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "issuer" text NOT NULL,
        "subject" text NOT NULL,
        "epoch" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "restores" jsonb NOT NULL DEFAULT '[]',
        "version" bigint NOT NULL DEFAULT '0',
        "storedBytes" bigint NOT NULL DEFAULT '0',
        "liveRecords" integer NOT NULL DEFAULT '0',
        "totalRecords" integer NOT NULL DEFAULT '0',
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "lastUsedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "unusedWarningSentAt" TIMESTAMP WITH TIME ZONE,
        "blockedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "UQ_account_issuer_subject" UNIQUE ("issuer", "subject"),
        CONSTRAINT "PK_account" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_account_lastUsedAt" ON "account" ("lastUsedAt")`,
    )

    await queryRunner.query(`
      CREATE TABLE "closed_account" (
        "id" uuid NOT NULL,
        "issuer" text,
        "subject" text,
        "closedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "recordWrittenAt" TIMESTAMP WITH TIME ZONE,
        "loginErasedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_closed_account" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`
      CREATE INDEX "IDX_closed_account_issuer_subject"
      ON "closed_account" ("issuer", "subject")
      WHERE "issuer" IS NOT NULL
    `)

    await queryRunner.query(`
      CREATE TABLE "sync_record" (
        "accountId" uuid NOT NULL,
        "kind" text NOT NULL,
        "recordId" text NOT NULL,
        "version" bigint NOT NULL,
        "fields" jsonb NOT NULL DEFAULT '{}',
        "fieldVersions" jsonb NOT NULL DEFAULT '{}',
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        "mergedInto" text,
        "discarded" jsonb,
        "blankedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "CHK_sync_record_merged_is_deleted"
          CHECK ("mergedInto" IS NULL OR "deletedAt" IS NOT NULL),
        CONSTRAINT "PK_sync_record" PRIMARY KEY ("accountId", "kind", "recordId"),
        CONSTRAINT "FK_sync_record_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `)
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_sync_record_account_version"
      ON "sync_record" ("accountId", "version")
    `)
    await queryRunner.query(`
      CREATE INDEX "IDX_sync_record_text_to_blank"
      ON "sync_record" ("deletedAt")
      WHERE "deletedAt" IS NOT NULL AND "blankedAt" IS NULL
    `)

    await queryRunner.query(`
      CREATE TABLE "sync_accepted" (
        "accountId" uuid NOT NULL,
        "changeId" text NOT NULL,
        "result" jsonb NOT NULL,
        "kind" text,
        "recordId" text,
        "written" jsonb NOT NULL DEFAULT '{}',
        "acceptedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_sync_accepted_written_has_record"
          CHECK ("written" = '{}' OR ("kind" IS NOT NULL AND "recordId" IS NOT NULL)),
        CONSTRAINT "PK_sync_accepted" PRIMARY KEY ("accountId", "changeId"),
        CONSTRAINT "FK_sync_accepted_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_sync_accepted_acceptedAt" ON "sync_accepted" ("acceptedAt")`,
    )

    await queryRunner.query(`
      CREATE TABLE "client_version_limit" (
        "name" text NOT NULL,
        "minimumVersion" text NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_client_version_limit" PRIMARY KEY ("name")
      )
    `)

    await queryRunner.query(`
      CREATE TABLE "account_calendar" (
        "accountId" uuid NOT NULL,
        "subscriptionId" text NOT NULL,
        "calendarId" uuid NOT NULL,
        "addressKey" text NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_account_calendar" PRIMARY KEY ("accountId", "subscriptionId"),
        CONSTRAINT "FK_account_calendar_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `)
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_account_calendar_live_address"
      ON "account_calendar" ("accountId", "addressKey")
      WHERE "deletedAt" IS NULL
    `)
    // Without it, each calendar deleted by the retention job reads the table.
    await queryRunner.query(`
      CREATE INDEX "IDX_account_calendar_calendarId"
      ON "account_calendar" ("calendarId")
    `)
    await queryRunner.query(`
      ALTER TABLE "account_calendar"
      ADD CONSTRAINT "FK_account_calendar_calendar" FOREIGN KEY ("calendarId")
      REFERENCES "calendar"("id") ON DELETE CASCADE
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "account_calendar"`)
    await queryRunner.query(`DROP TABLE "client_version_limit"`)
    await queryRunner.query(`DROP TABLE "sync_accepted"`)
    await queryRunner.query(`DROP TABLE "sync_record"`)
    await queryRunner.query(`DROP TABLE "closed_account"`)
    await queryRunner.query(`DROP TABLE "account"`)
  }
}
