import { MigrationInterface, QueryRunner } from "typeorm"

/**
 * Remembers how the refreshes of each calendar go. The table starts empty and fills
 * itself at each refresh, so there is nothing to compute at the start.
 */
export class AddCalendarRefresh1797000000000 implements MigrationInterface {
  name = "AddCalendarRefresh1797000000000"

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The foreign key needs a lock on `calendar`: give up rather than block it.
    await queryRunner.query(`SET LOCAL lock_timeout = '5s'`)

    await queryRunner.query(`
      CREATE TABLE "calendar_refresh" (
        "calendarId" uuid NOT NULL,
        "host" text NOT NULL,
        "linkHash" text NOT NULL,
        "workedAt" TIMESTAMP WITH TIME ZONE,
        "failingSince" TIMESTAMP WITH TIME ZONE,
        "failedDays" integer NOT NULL DEFAULT '0',
        "lastFailedOn" date,
        "lastFailure" text,
        CONSTRAINT "PK_calendar_refresh" PRIMARY KEY ("calendarId")
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "IDX_calendar_refresh_host_workedAt" ON "calendar_refresh" ("host", "workedAt")`,
    )
    await queryRunner.query(`
      ALTER TABLE "calendar_refresh"
        ADD CONSTRAINT "FK_calendar_refresh_calendar" FOREIGN KEY ("calendarId")
        REFERENCES "calendar"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "calendar_refresh"`)
  }
}
