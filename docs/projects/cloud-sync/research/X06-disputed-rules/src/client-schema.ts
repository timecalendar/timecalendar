import { copyFileSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

// The migration sync would add on top of the committed mobile migrations. DOMAIN is shared by every variant.
export const DOMAIN = `
ALTER TABLE checklist_items ADD position text NOT NULL DEFAULT 'a0';
CREATE TABLE hidden_events (key text PRIMARY KEY NOT NULL, hidden integer NOT NULL);
CREATE TABLE exam_choices (key text PRIMARY KEY NOT NULL, choice text NOT NULL);
`
export const SYNC_MIGRATION = `${DOMAIN}
CREATE TABLE sync_state (
  id integer PRIMARY KEY CHECK (id = 1),
  state text NOT NULL DEFAULT 'never',          -- never | connected | kept
  account text, epoch text,
  cursor integer NOT NULL DEFAULT 0,
  schema_version integer NOT NULL DEFAULT 0,
  hlc integer NOT NULL DEFAULT 0,               -- B4 only
  lost text NOT NULL DEFAULT '[]'               -- C1: typed text that lost to a delete, offered back on this device
);
INSERT INTO sync_state (id) VALUES (1);
CREATE TABLE sync_outbox (
  seq integer PRIMARY KEY AUTOINCREMENT,
  command_id text NOT NULL UNIQUE,
  kind text NOT NULL, key text NOT NULL,
  patch text,                                   -- JSON of changed fields, NULL for a delete
  at integer, mono integer, boot text,          -- when it was typed, on this device. at = 0: a repair, nobody typed it
  base integer,                                 -- the cursor at that moment
  h integer,                                    -- B4 only
  accepted integer,                             -- account counter when the server took it: deleted once a pull has passed it
  refused text                                  -- server's refusal code: kept, shown, not sent again
);
CREATE INDEX sync_outbox_record ON sync_outbox (kind, key);
`

/** Applies the committed Drizzle migrations the way mobile/src/test-support/drizzle-sqlite.ts does. */
export function migrate(db: DatabaseSync, dir = process.env.MOBILE_MIGRATIONS ?? join(import.meta.dirname, "..", "mobile-migrations")): void {
  const journal = JSON.parse(readFileSync(join(dir, "meta", "_journal.json"), "utf8")) as { entries: { idx: number; tag: string }[] }
  for (const entry of [...journal.entries].sort((a, b) => a.idx - b.idx))
    for (const statement of readFileSync(join(dir, `${entry.tag}.sql`), "utf8").split("--> statement-breakpoint"))
      if (statement.trim() !== "") db.exec(statement)
}

const templates = new Map<string, string>()
/** A migrated database file; migrations run once per process, then the file is copied. */
export function newDatabaseFile(path: string, extra: string): void {
  let template = templates.get(extra)
  if (!template) {
    template = `/dev/shm/x06-template-${process.pid}-${templates.size}.db`
    templates.set(extra, template)
    rmSync(template, { force: true })
    const db = new DatabaseSync(template)
    migrate(db)
    db.exec(extra)
    db.close()
    process.on("exit", () => rmSync(template!, { force: true }))
  }
  copyFileSync(template, path)
}
