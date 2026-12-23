import type { DatabaseSync } from "node:sqlite"
import { DOMAIN } from "./client-schema.ts"
import type { JoinChoice, Options } from "./client.ts"
import { KIND_NAMES, LocalStore, TABLES } from "./local-store.ts"
import { KINDS, canonical, type Change, type Data, type Kind, type Reset, type Result, type SyncRequest, type SyncResponse, type Wire } from "./shared.ts"

// F2 (A02, section 5): triggers write changed field NAMES with `at` and `base`; deletes leave a removal note; one frozen batch;
// the server judges by "last typed"; no install marker, no soft writes; the live-record count is the safety net.
export const FINAL_MIGRATION = `${DOMAIN}
CREATE TABLE sync_state (
  id integer PRIMARY KEY CHECK (id = 1),
  phase text NOT NULL DEFAULT 'off',            -- off | on | kept
  capture integer NOT NULL DEFAULT 0,           -- the triggers read this
  now integer NOT NULL DEFAULT 0,               -- stand-in for the SQL clock, so a test can set it
  account text, epoch text, cursor integer NOT NULL DEFAULT 0,
  needs_full integer NOT NULL DEFAULT 0,
  app integer NOT NULL DEFAULT 0,               -- app version that wrote these rows
  counted text,                                 -- the last count that did not match, so one difference costs one download
  lost text NOT NULL DEFAULT '[]'               -- typed text that lost to a delete, offered back
);
INSERT INTO sync_state (id) VALUES (1);
CREATE TABLE sync_unsent (
  id integer PRIMARY KEY AUTOINCREMENT,         -- grows: a new edit is always a new row
  kind text NOT NULL, key text NOT NULL, field text NOT NULL,   -- a field name, '*' whole new record, '-' removal note
  at integer NOT NULL, base integer NOT NULL,   -- when typed (0: nobody typed it now), and the cursor at that moment
  sent integer NOT NULL DEFAULT 0, refused text
);
CREATE INDEX sync_unsent_record ON sync_unsent (kind, key);
CREATE TABLE sync_batch (id text PRIMARY KEY, body text NOT NULL);
`
type Row = { id: number; kind: Kind; key: string; field: string; at: number; base: number; sent: number; refused: string | null }
type State = { phase: "off" | "on" | "kept"; account: string | null; epoch: string | null; cursor: number; needs_full: number; app: number; counted: string | null; lost: string }

/** Generated from the entity map, installed at each launch. They write a name and nothing else. Deletes are not watched. */
function installTriggers(db: DatabaseSync, hidden: ReadonlySet<string>): void {
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'sync_%'").all()) db.exec(`DROP TRIGGER "${name}"`)
  const on = "WHEN (SELECT capture FROM sync_state) = 1"
  for (const kind of KIND_NAMES) {
    const { table, pk, columns } = TABLES[kind]
    const mine = `kind = '${kind}' AND key = NEW.${pk} AND sent = 0`
    const insert = (field: string, where = "") => `INSERT INTO sync_unsent (kind, key, field, at, base) SELECT '${kind}', NEW.${pk}, '${field}', now, cursor FROM sync_state ${where};`
    db.exec(`CREATE TRIGGER sync_${table}_insert AFTER INSERT ON ${table} ${on} BEGIN DELETE FROM sync_unsent WHERE ${mine} AND field <> '-'; ${insert("*")} END`)
    for (const [field, column] of Object.entries(columns)) {
      if (hidden.has(`${kind}.${field}`)) continue
      const list = [column].flat()
      // An unsent new record takes the time of its last edit, or a copy made in between would win with the older text.
      db.exec(`CREATE TRIGGER sync_${table}_${field} AFTER UPDATE OF ${list.map((c) => `"${c}"`).join(", ")} ON ${table} ${on} AND (${list.map((c) => `OLD."${c}" IS NOT NEW."${c}"`).join(" OR ")}) BEGIN
        UPDATE sync_unsent SET refused = NULL, at = (SELECT now FROM sync_state) WHERE ${mine} AND field = '*';
        DELETE FROM sync_unsent WHERE ${mine} AND field = '${field}';
        ${insert(field, `WHERE NOT EXISTS (SELECT 1 FROM sync_unsent WHERE ${mine} AND field = '*')`)} END`)
    }
  }
}

export class FinalClient {
  readonly store: LocalStore
  private readonly options: Required<Options>
  private inFlight: SyncRequest | null = null
  private wantPull = false
  private joining: string | null = null // Another account than the one this data belongs to.
  private stage: { epoch: string | null; restorePoint: number; cursor: number; records: Map<string, Wire> } | null = null

  constructor(store: LocalStore, options: Options) {
    this.store = store
    this.options = { schemaVersion: 1, batch: 200, page: 200, clock: () => ({ at: 0, mono: 0, boot: "" }), device: "?", revive: false, net: false, ...options }
    store.transaction(() => {
      installTriggers(this.db, store.hiddenFields)
      this.db.prepare("UPDATE sync_state SET needs_full = 1 WHERE app <> ? AND phase <> 'off'").run(this.options.schemaVersion)
    })
  }

  // --- Writes made by the student: plain writes. Only the delete functions know about sync. ---------------

  save(kind: Kind, key: string, patch: Data): void {
    this.store.transaction(() => { this.tick(); this.store.put(kind, key, patch) })
  }

  remove(kind: Kind, key: string): void {
    this.store.transaction(() => {
      this.tick()
      const tasks = kind === "personalEvent" ? [...this.store.list("checklistItem")].filter(([, d]) => d.eventUid === key).map(([k]) => k) : []
      for (const [k, id] of [...tasks.map((t): [Kind, string] => ["checklistItem", t]), [kind, key] as [Kind, string]]) {
        this.store.delete(k, id)
        this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ? AND sent = 0").run(k, id)
        this.db.prepare("INSERT INTO sync_unsent (kind, key, field, at, base) SELECT ?, ?, '-', now, cursor FROM sync_state WHERE phase = 'on'").run(k, id)
      }
    })
  }

  private tick(): void {
    this.db.prepare("UPDATE sync_state SET now = ?").run(this.options.clock().at)
  }

  // --- Account -------------------------------------------------------------------------------------------

  signIn(account: string, choice: JoinChoice = "add"): void {
    const s = this.read()
    this.stage = null
    if (s.phase === "kept" && s.account === account) return this.db.exec("UPDATE sync_state SET phase = 'on', needs_full = 1")
    if (s.phase === "kept" && choice === "remove") this.wipe()
    this.joining = account
  }

  signOut(mode: "keep" | "remove"): void {
    this.inFlight = this.stage = this.joining = null
    if (mode === "remove") this.wipe()
    else this.db.exec("UPDATE sync_state SET phase = 'kept' WHERE phase = 'on'")
  }

  private wipe(): void {
    this.store.transaction(() => {
      this.db.exec("UPDATE sync_state SET phase = 'off', capture = 0, account = NULL, epoch = NULL, cursor = 0, needs_full = 0, counted = NULL, lost = '[]'")
      this.db.exec("DELETE FROM sync_unsent")
      this.db.exec("DELETE FROM sync_batch")
      this.store.clear()
    })
  }

  // --- Sync ----------------------------------------------------------------------------------------------

  start(): void {
    this.wantPull = true
  }

  next(): SyncRequest | null {
    const s = this.read()
    if (this.inFlight || (!this.joining && s.phase !== "on")) return null
    const { at, mono, boot } = this.options.clock()
    const request = (epoch: string | null, cursor: number, batch: SyncRequest["batch"] = null): SyncRequest =>
      (this.inFlight = { type: "sync", account: this.joining ?? s.account!, epoch, cursor, limit: this.options.page, batch, from: { device: "", sentAt: at, mono, boot } })
    // A full download never starts while the fate of a batch is unknown.
    let batch = this.joining ? undefined : this.batch()
    if (!batch && (this.joining || s.needs_full)) {
      this.stage ??= { epoch: null, restorePoint: 0, cursor: 0, records: new Map() }
      return request(this.stage.epoch, this.stage.cursor)
    }
    batch ??= this.freeze()
    if (batch) return request(s.epoch, s.cursor, { id: batch.id, seen: 0, retry: false, changes: JSON.parse(batch.body) })
    return this.wantPull ? request(s.epoch, s.cursor) : null
  }

  /** Reads the current values and writes them down, before the first network call. */
  private freeze(): { id: string; body: string } | undefined {
    return this.store.transaction(() => {
      // A field this app version does not know waits for a version that does.
      const waiting = this.rows("sent = 0 AND refused IS NULL").filter((r) => !this.store.hiddenFields.has(`${r.kind}.${r.field}`))
      waiting.sort((a, b) => Number(b.field === "*") - Number(a.field === "*") || a.id - b.id) // A record before its fields.
      const records = [...new Set(waiting.map((r) => `${r.kind}/${r.key}`))].slice(0, this.options.batch)
      const changes: Change[] = []
      for (const r of waiting.filter((x) => records.includes(`${x.kind}/${x.key}`))) {
        const { kind, key, at, base } = r, local = this.store.get(kind, key)
        if (r.field === "-") changes.push({ kind, key, at, base, delete: true })
        else if (local) changes.push({ kind, key, at, base, set: r.field === "*" ? Object.fromEntries(Object.entries(local).filter(([, v]) => v !== null)) : { [r.field]: local[r.field] } })
        this.db.prepare(local || r.field === "-" ? "UPDATE sync_unsent SET sent = 1 WHERE id = ?" : "DELETE FROM sync_unsent WHERE id = ?").run(r.id)
      }
      if (changes.length === 0) return undefined
      this.db.prepare("INSERT INTO sync_batch (id, body) VALUES (?, ?)").run(this.options.uuid(), JSON.stringify(changes))
      return this.batch()
    })
  }

  receive(request: SyncRequest, response: SyncResponse | Reset | null): void {
    if (request !== this.inFlight) return
    this.inFlight = null
    if (typeof response?.epoch !== "string") return
    if (this.stage && !request.batch) return this.receiveStage(response)
    this.applying(() => {
      if ("reset" in response) {
        if (response.results) this.settle(request, response.results)
        else { this.db.exec("UPDATE sync_unsent SET sent = 0"); this.db.exec("DELETE FROM sync_batch") } // This history never saw it.
        this.db.exec("UPDATE sync_state SET needs_full = 1")
        this.stage = null
        return
      }
      if (response.results) this.settle(request, response.results)
      for (const record of response.records) this.applyRecord(record)
      this.db.prepare("UPDATE sync_state SET cursor = ?").run(response.cursor)
      if (!response.more) this.compareCount(response.count!)
      this.wantPull = response.more
    })
  }

  /** The safety net: emptied tables, an old bundle that deleted without a note, a bug of ours. */
  private compareCount(count: number): void {
    if (this.rows("field = '-' OR refused IS NULL").length > 0) return
    const here = KIND_NAMES.reduce((n, kind) => n + this.store.list(kind).size, 0) - this.rows("field = '*'").length
    const counted = here === count ? null : `${here}/${count}`
    if (counted && counted !== this.read().counted) this.db.exec("UPDATE sync_state SET needs_full = 1")
    this.db.prepare("UPDATE sync_state SET counted = ?").run(counted)
  }

  private receiveStage(response: SyncResponse | Reset): void {
    const stage = this.stage!
    if ("reset" in response) { this.stage = null; return }
    for (const r of response.records) stage.records.set(`${r.kind}/${r.key}`, r)
    if (stage.epoch === null) stage.restorePoint = response.base
    stage.epoch = response.epoch
    stage.cursor = response.cursor
    if (!response.more) this.merge()
  }

  /** Rows are matched by `sent`, never by name: an edit made during the flight has its own row and stays. */
  private settle(request: SyncRequest, results: Result[]): void {
    const sent = this.rows("sent = 1")
    this.db.exec("DELETE FROM sync_unsent WHERE sent = 1")
    this.db.exec("DELETE FROM sync_batch")
    request.batch!.changes.forEach((change, i) => {
      const { kind, key, at, base } = change, result = results[i]!, fields = Object.keys(change.set ?? {})
      if (result.status === "ok") // A newer edit of the same field has seen what we just wrote.
        for (const f of fields) this.db.prepare("UPDATE sync_unsent SET base = max(base, ?) WHERE kind = ? AND key = ? AND field = ?").run(result.v!, kind, key, f)
      if (result.status === "refused") {
        const whole = result.code === "incomplete" || !result.fields?.length
        for (const field of whole ? ["*"] : result.fields!)
          if (this.rows("kind = ? AND key = ? AND field = ?", kind, key, field).length === 0)
            this.db.prepare("INSERT INTO sync_unsent (kind, key, field, at, base, refused) VALUES (?, ?, ?, ?, ?, ?)").run(kind, key, field, at!, base!, result.code!)
      }
      if (result.status === "gone") this.dropLocal(kind, key, sent)
      if (result.status === "merged") {
        this.store.delete(kind, key)
        this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ? AND field = '*'").run(kind, key)
        this.db.prepare("UPDATE sync_unsent SET key = ? WHERE kind = ? AND key = ?").run(result.into!, kind, key)
      }
    })
  }

  /** The server's version, with this device's unsent changes on top. */
  private applyRecord({ kind, key, data }: Wire): void {
    if (!data) return this.dropLocal(kind, key)
    const rows = this.rows("kind = ? AND key = ?", kind, key)
    if (rows.some((r) => r.field === "-")) return
    const local = this.store.get(kind, key)
    if (!local) return this.store.put(kind, key, data)
    const free = Object.entries(local).filter(([f, v]) => !rows.some((r) => r.field === f || (r.field === "*" && v !== null)))
    this.store.put(kind, key, Object.fromEntries(free.map(([f]) => [f, data[f] ?? null])))
  }

  /** Full merge: first sign-in, return after Keep, another app version, server restore, a count that differs. */
  private merge(): void {
    const { epoch, restorePoint, cursor, records } = this.stage!
    this.applying(() => {
      const before = this.read(), fresh = this.joining !== null
      if (fresh) this.db.exec("DELETE FROM sync_unsent")
      const restored = !fresh && before.epoch !== epoch
      const ahead = restored && before.cursor > restorePoint // I saw more than the backup did.
      const base = restored ? Math.min(before.cursor, restorePoint) : cursor
      if (restored) this.db.prepare("UPDATE sync_unsent SET base = min(base, ?)").run(restorePoint)
      const repair = (kind: Kind, key: string, field: string) => this.db.prepare("INSERT INTO sync_unsent (kind, key, field, at, base) VALUES (?, ?, ?, 0, ?)").run(kind, key, field, base)
      for (const kind of KIND_NAMES)
        for (const [key, local] of this.store.list(kind)) {
          const record = records.get(`${kind}/${key}`), rows = this.rows("kind = ? AND key = ?", kind, key)
          if (rows.some((r) => r.field === "*")) continue
          // Absent means "the server never had it, or lost it". Never a delete. Unsent edits keep their own line and time.
          if (!record) repair(kind, key, "*")
          else if (record.data)
            for (const [field, mine] of Object.entries(local))
              if (!rows.some((r) => r.field === field) && (ahead ? canonical(mine) !== canonical(record.data[field]) : mine !== null && !(field in record.data))) repair(kind, key, field)
        }
      for (const record of records.values()) this.applyRecord(record)
      this.db.prepare("UPDATE sync_state SET phase = 'on', needs_full = 0, account = ?, epoch = ?, cursor = ?, app = ?").run(this.joining ?? before.account, epoch, cursor, this.options.schemaVersion)
    })
    this.stage = this.joining = null
    this.wantPull = true
  }

  // --- Sync tables --------------------------------------------------------------------------------------

  /** Capture is off while server data is written. No screen can write in between: the transaction is synchronous. */
  private applying(body: () => void): void {
    this.store.transaction(() => {
      this.db.exec("UPDATE sync_state SET capture = 0")
      body()
      this.db.exec("UPDATE sync_state SET capture = 1")
    })
  }

  private dropLocal(kind: Kind, key: string, sent: Row[] = []): void {
    const local = this.store.get(kind, key), rows = [...sent, ...this.rows("at > 0")].filter((r) => r.kind === kind && r.key === key)
    const text = Object.entries(local ?? {}).filter(([f, v]) => v !== null && KINDS[kind].fields[f]?.content && rows.some((r) => r.field === f || r.field === "*"))
    if (text.length > 0) this.db.prepare("UPDATE sync_state SET lost = ?").run(JSON.stringify([...this.lost(), { kind, key, set: Object.fromEntries(text) }]))
    this.store.delete(kind, key)
    this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ?").run(kind, key)
  }

  private get db() {
    return this.store.db
  }

  private batch = () => this.db.prepare("SELECT * FROM sync_batch").get() as { id: string; body: string } | undefined
  rows = (where: string, ...values: (string | number)[]): Row[] => this.db.prepare(`SELECT * FROM sync_unsent WHERE ${where} ORDER BY id`).all(...values) as unknown as Row[]
  private read = () => this.db.prepare("SELECT * FROM sync_state").get() as unknown as State
  state = () => ({ state: { off: "never", on: "connected", kept: "kept" }[this.read().phase] })
  unsent = () => this.rows("refused IS NULL")
  lost = (): object[] => JSON.parse(this.read().lost)
}
