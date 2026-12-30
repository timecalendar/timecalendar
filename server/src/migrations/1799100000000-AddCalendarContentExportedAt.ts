import { MigrationInterface, QueryRunner } from "typeorm"

/**
 * Adds a lightweight `exportedAt` timestamp column to `calendar_content` so
 * unchanged calendar syncs can advance the user-visible export timestamp via a
 * small HOT update without rewriting the multi-MB `events` JSON column.
 */
export class AddCalendarContentExportedAt1799100000000 implements MigrationInterface {
  name = "AddCalendarContentExportedAt1799100000000"

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`SET LOCAL lock_timeout = '5s'`)
    await queryRunner.query(
      `ALTER TABLE "calendar_content" ADD COLUMN IF NOT EXISTS "exportedAt" TIMESTAMP WITH TIME ZONE`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "calendar_content" DROP COLUMN IF EXISTS "exportedAt"`,
    )
  }
}
