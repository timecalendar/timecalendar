import { MigrationInterface, QueryRunner } from "typeorm"

type ForeignKeySpec = {
  table: string
  column: string
  referencedTable: string
  constraintName: string
}

const CASCADE_FOREIGN_KEYS: ForeignKeySpec[] = [
  {
    table: "calendar_content",
    column: "calendarId",
    referencedTable: "calendar",
    constraintName: "FK_faa565857e57a80808a1fa88b9e",
  },
  {
    table: "calendar_subject",
    column: "calendarId",
    referencedTable: "calendar",
    constraintName: "FK_7c6f1d18da1f0b13ebc0895278f",
  },
  {
    table: "calendar_log",
    column: "calendarId",
    referencedTable: "calendar",
    constraintName: "FK_de4563304d05267a24390d9127b",
  },
  {
    table: "fcm_notification_channel",
    column: "notificationSubscriptionId",
    referencedTable: "notification_subscription",
    constraintName: "FK_60efa1f5dfc628559abec718cdd",
  },
]

type ExistingForeignKey = {
  conname: string
  confdeltype: string
  convalidated: boolean
}

const PG_DELETE_ACTION = { CASCADE: "c", "NO ACTION": "a" } as const

/**
 * Resumable: validating `calendar_log` takes minutes in production, longer than
 * the startup probe allows, so a restarted boot must pick up where the previous
 * one stopped instead of dropping and revalidating every key again.
 */
const replaceForeignKeySafely = async (
  queryRunner: QueryRunner,
  spec: ForeignKeySpec,
  onDelete: "CASCADE" | "NO ACTION",
): Promise<void> => {
  const existing = (await queryRunner.query(
    `SELECT c.conname, c.confdeltype, c.convalidated
     FROM pg_constraint c
     JOIN pg_class rel ON rel.oid = c.conrelid
     JOIN pg_namespace ns ON ns.oid = rel.relnamespace
     JOIN pg_class ref ON ref.oid = c.confrelid
     JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(c.conkey)
     WHERE c.contype = 'f'
       AND ns.nspname = current_schema()
       AND rel.relname = $1
       AND ref.relname = $2
       AND att.attname = $3`,
    [spec.table, spec.referencedTable, spec.column],
  )) as ExistingForeignKey[]

  const alreadyReplaced =
    existing.length === 1 &&
    existing[0].conname === spec.constraintName &&
    existing[0].confdeltype === PG_DELETE_ACTION[onDelete]
  if (alreadyReplaced && existing[0].convalidated) return

  if (!alreadyReplaced) {
    // Short transaction with bounded lock_timeout: metadata-only swap using
    // NOT VALID avoids holding ACCESS EXCLUSIVE during table scans.
    await queryRunner.startTransaction()
    try {
      await queryRunner.query(`SET LOCAL lock_timeout = '5s'`)
      for (const { conname } of existing) {
        await queryRunner.query(
          `ALTER TABLE "${spec.table}" DROP CONSTRAINT "${conname}"`,
        )
      }
      await queryRunner.query(
        `ALTER TABLE "${spec.table}"
         ADD CONSTRAINT "${spec.constraintName}"
         FOREIGN KEY ("${spec.column}")
         REFERENCES "${spec.referencedTable}"("id")
         ON DELETE ${onDelete} ON UPDATE NO ACTION NOT VALID`,
      )
      await queryRunner.commitTransaction()
    } catch (error) {
      await queryRunner.rollbackTransaction()
      throw error
    }
  }

  // VALIDATE CONSTRAINT takes SHARE UPDATE EXCLUSIVE, allowing concurrent
  // reads and writes while verifying existing rows.
  await queryRunner.query(
    `ALTER TABLE "${spec.table}" VALIDATE CONSTRAINT "${spec.constraintName}"`,
  )
}

export class AddCascadeDeletesForRetention1794000000000 implements MigrationInterface {
  name = "AddCascadeDeletesForRetention1794000000000"
  // Manage short per-constraint transactions manually so VALIDATE CONSTRAINT
  // runs outside the brief DROP/ADD metadata lock.
  transaction = false

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const spec of CASCADE_FOREIGN_KEYS) {
      await replaceForeignKeySafely(queryRunner, spec, "CASCADE")
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const spec of [...CASCADE_FOREIGN_KEYS].reverse()) {
      await replaceForeignKeySafely(queryRunner, spec, "NO ACTION")
    }
  }
}
