import { MigrationInterface, QueryRunner } from "typeorm"

/** A constant default: PostgreSQL adds the column without rewriting the table. */
export class AddRefreshesInBackground1798000000000 implements MigrationInterface {
  name = "AddRefreshesInBackground1798000000000"

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The change needs a short lock on the table: give up rather than block it.
    await queryRunner.query(`SET LOCAL lock_timeout = '5s'`)
    await queryRunner.query(
      `ALTER TABLE "notification_subscription" ADD "refreshesInBackground" boolean NOT NULL DEFAULT false`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "notification_subscription" DROP COLUMN "refreshesInBackground"`,
    )
  }
}
