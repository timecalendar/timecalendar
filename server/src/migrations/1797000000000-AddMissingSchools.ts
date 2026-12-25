import { MISSING_SCHOOLS } from "migrations/data/1797000000000-missing-schools"
import { MigrationInterface, QueryRunner } from "typeorm"

/**
 * Adds the schools whose students already import calendars, but who had no guide
 * and no page because the school was not in our list.
 *
 * A school that exists, by its code or by its page address, is left as it is,
 * even when it is hidden or deleted. Calendars without a school keep none.
 */
export class AddMissingSchools1797000000000 implements MigrationInterface {
  name = "AddMissingSchools1797000000000"

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Several servers can start at the same time, and no unique index protects
    // the code of a school.
    await queryRunner.query(
      `SELECT pg_advisory_xact_lock(hashtext('AddMissingSchools1797000000000'))`,
    )
    await queryRunner.query(
      `WITH "missing" AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb) AS "row" (
           "code" varchar, "name" varchar, "seoUrl" text, "siteUrl" varchar,
           "imageUrl" varchar, "imageUrlDark" varchar, "intranetUrl" varchar,
           "assistant" varchar, "profile" jsonb
         )
       ), "added" AS (
         INSERT INTO "school" (
           "code", "name", "seoUrl", "siteUrl", "imageUrl", "imageUrlDark",
           "intranetUrl", "assistant"
         )
         SELECT
           "code", "name", "seoUrl", "siteUrl", "imageUrl", "imageUrlDark",
           "intranetUrl", "assistant"
         FROM "missing"
         WHERE NOT EXISTS (
           SELECT 1 FROM "school"
           WHERE "school"."code" = "missing"."code"
              OR rtrim("school"."seoUrl", '/') = "missing"."seoUrl"
         )
         RETURNING "id", "code"
       )
       INSERT INTO "school_profile" (
         "schoolId", "description", "campuses", "formations", "studentCount",
         "domains", "excellenceTitle", "excellenceDescription", "tags",
         "campusLocationContext"
       )
       SELECT
         "added"."id", "p"."description", "p"."campuses", "p"."formations",
         "p"."studentCount", "p"."domains", "p"."excellenceTitle",
         "p"."excellenceDescription", "p"."tags", "p"."campusLocationContext"
       FROM "added"
       JOIN "missing" ON "missing"."code" = "added"."code"
       CROSS JOIN LATERAL jsonb_to_record("missing"."profile") AS "p" (
         "description" text, "campuses" json, "formations" json,
         "studentCount" integer, "domains" json, "excellenceTitle" varchar,
         "excellenceDescription" text, "tags" json, "campusLocationContext" text
       )`,
      [JSON.stringify(MISSING_SCHOOLS)],
    )
  }

  /**
   * Removes nothing: calendars imported since then point at these schools. To
   * hide one, set its "visible" to false.
   */
  public async down(): Promise<void> {}
}
