import { Client } from "pg"

/** The items of one account: 150, as the study of the load expects. */
export const RECORDS = { calendar: 2, subject: 8, personalEvent: 40, task: 100 }
const CALENDARS = 1_000

/** Every field was typed when the item was written. */
const versionsOf = (names: string[]) =>
  `jsonb_build_object(${names
    .map(
      (name) =>
        `'${name}', jsonb_build_object('version', i.n, 'typed', 1790000000000)`,
    )
    .join(", ")})`

const KINDS = [
  {
    kind: "calendar",
    id: "calendar",
    fields: `jsonb_build_object('name', 'Calendar ' || i.k, 'visible', true, 'color', '#1f6feb')`,
    names: ["name", "visible", "color"],
  },
  {
    kind: "subject",
    id: "subject",
    fields: `jsonb_build_object('rawTitle', 'Subject ' || i.k, 'title', 'My subject ' || i.k)`,
    names: ["rawTitle", "title"],
  },
  {
    kind: "personalEvent",
    id: "event",
    fields: `jsonb_build_object('title', 'Event ' || i.k, 'color', '#1f6feb', 'time',
      jsonb_build_object('startsAt', '2027-01-04T08:00:00.000Z', 'endsAt', '2027-01-04T10:00:00.000Z'))`,
    names: ["title", "color", "time"],
  },
  {
    kind: "task",
    id: "task",
    fields: `jsonb_build_object('owner', jsonb_build_object('personalEvent', 'event-' || i.k % 40),
      'text', 'Read chapter ' || i.k || ' and write a summary', 'done', false, 'position', 'V')`,
    names: ["owner", "text", "done", "position"],
  },
] as const

/** Writes the accounts in an empty database, and answers their position. */
export const seedSyncLoad = async (
  databaseUrl: string,
  issuer: string,
  accounts: number,
): Promise<number> => {
  const db = new Client({ connectionString: databaseUrl })
  await db.connect()
  try {
    await db.query("SET synchronous_commit TO off")
    await db.query(
      `INSERT INTO "calendar" ("name", "schoolName", "url", "token", "lastUpdatedAt", "lastAccessedAt")
       SELECT 'Load', 'Load', 'https://calendar.example.test/' || n, 'sync-load-' || n, now(), now()
       FROM generate_series(1, $1::int) n`,
      [CALENDARS],
    )
    const count = Object.values(RECORDS).reduce((sum, one) => sum + one, 0)
    await db.query(
      `INSERT INTO "account" ("issuer", "subject", "version", "liveRecords", "totalRecords")
       SELECT $1, 'student-' || n, $3::int, $3::int, $3::int FROM generate_series(1, $2::int) n`,
      [issuer, accounts, count],
    )
    let before = 0
    for (const { kind, id, fields, names } of KINDS) {
      await db.query(
        `INSERT INTO "sync_record" ("accountId", "kind", "recordId", "version", "fields", "fieldVersions")
         SELECT a."id", '${kind}', '${id}-' || i.k, i.n, ${fields}, ${versionsOf([...names])}
         FROM "account" a, (SELECT k, k + 1 + ${before} AS n FROM generate_series(0, ${RECORDS[kind] - 1}) k) i`,
      )
      before += RECORDS[kind]
    }
    await db.query(
      `INSERT INTO "account_calendar" ("accountId", "subscriptionId", "calendarId", "addressKey")
       SELECT a."id", 'calendar-' || k, c."id", 'key-' || k
       FROM (SELECT "id", row_number() OVER () AS n FROM "account") a
       CROSS JOIN generate_series(0, ${RECORDS.calendar - 1}) k
       JOIN (SELECT "id", row_number() OVER () AS n FROM "calendar") c
         ON c.n = (a.n * 2 + k) % ${CALENDARS} + 1`,
    )
    await db.query(
      `UPDATE "account" a SET "storedBytes" = s.bytes
       FROM (SELECT "accountId", sum(octet_length("fields"::text)) AS bytes FROM "sync_record" GROUP BY 1) s
       WHERE s."accountId" = a."id"`,
    )
    await db.query("VACUUM ANALYZE")
    // Else Postgres writes all this to the disk later, while the load is measured.
    await db.query("CHECKPOINT")
    return count
  } finally {
    await db.end()
  }
}
