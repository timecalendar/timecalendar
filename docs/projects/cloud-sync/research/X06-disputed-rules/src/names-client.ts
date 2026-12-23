import type { DatabaseSync } from "node:sqlite"
import { DOMAIN } from "./client-schema.ts"
import type { JoinChoice, Options } from "./client.ts"
import { KIND_NAMES, LocalStore, TABLES } from "./local-store.ts"
import { KINDS, canonical, type Change, type Data, type Kind, type Reset, type Result, type SyncRequest, type SyncResponse, type Timed, type Wire } from "./shared.ts"

// A2 (C02): a queue of changed field NAMES, filled by triggers. Values are read at send time into one frozen batch.
export const NAMES_MIGRATION = `${DOMAIN}
CREATE TABLE sync_state (
  id integer PRIMARY KEY CHECK (id = 1),
  phase text NOT NULL DEFAULT 'off',            -- off | on | kept
  capture integer NOT NULL DEFAULT 0,           -- the triggers read this
  now integer NOT NULL DEFAULT 0, boot text,    -- stand-in for the SQL clock, so a test can set it
  account text, epoch text, cursor integer NOT NULL DEFAULT 0,
  needs_full integer NOT NULL DEFAULT 0, base integer,
  schema_version integer NOT NULL DEFAULT 0,
  install_id text
);
INSERT INTO sync_state (id) VALUES (1);
CREATE TABLE sync_unsent (
  id integer PRIMARY KEY AUTOINCREMENT,         -- grows: a new edit is always a new row
  kind text NOT NULL, key text NOT NULL,
  field text NOT NULL,                          -- a field name, '*' whole new record, '-' delete
  soft integer NOT NULL DEFAULT 0,
  sent integer NOT NULL DEFAULT 0,              -- 1: part of the current batch
  refused text,
  at integer NOT NULL DEFAULT 0, seen integer NOT NULL DEFAULT 0  -- when typed, and the cursor at that moment (B2, B3)
);
CREATE INDEX sync_unsent_record ON sync_unsent (kind, key);
CREATE TABLE sync_batch (id text PRIMARY KEY, body text NOT NULL, tried integer NOT NULL DEFAULT 0);
`
type Row = { id: number; kind: Kind; key: string; field: string; soft: number; sent: number; refused: string | null; at: number; seen: number }
type State = { phase: "off" | "on" | "kept"; account: string | null; epoch: string | null; cursor: number; needs_full: number; base: number | null; schema_version: number; install_id: string | null }
type Batch = { id: string; body: string; tried: number }

/** Generated from the entity map, installed at each launch. They insert a name and nothing else. */
export function installTriggers(db: DatabaseSync, hidden: ReadonlySet<string>): void {
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'sync_%'").all()) db.exec(`DROP TRIGGER "${name}"`)
  const on = (when: string) => `WHEN (SELECT capture FROM sync_state) = 1 ${when} BEGIN`
  for (const kind of KIND_NAMES) {
    const { table, pk, columns } = TABLES[kind]
    const insert = (row: string, field: string, where = "") => `INSERT INTO sync_unsent (kind, key, field, at, seen) SELECT '${kind}', ${row}.${pk}, '${field}', now, cursor FROM sync_state ${where};`
    const drop = (row: string, more: string) => `DELETE FROM sync_unsent WHERE kind = '${kind}' AND key = ${row}.${pk} AND sent = 0 ${more};`
    db.exec(`CREATE TRIGGER sync_${table}_insert AFTER INSERT ON ${table} ${on("")} ${drop("NEW", "")} ${insert("NEW", "*")} END`)
    const optional = Object.entries(KINDS[kind].fields).filter(([f, d]) => !d.required && !hidden.has(`${kind}.${f}`)).map(([f]) => insert("OLD", f)).join(" ")
    db.exec(`CREATE TRIGGER sync_${table}_delete AFTER DELETE ON ${table} ${on("")} ${drop("OLD", "")}
      ${KINDS[kind].item ? insert("OLD", "-", "WHERE phase = 'on'") : optional} SELECT 1; END`)
    for (const [field, column] of Object.entries(columns)) {
      if (hidden.has(`${kind}.${field}`)) continue
      const list = [column].flat(), whole = `kind = '${kind}' AND key = NEW.${pk} AND field = '*' AND soft = 0 AND sent = 0`
      db.exec(`CREATE TRIGGER sync_${table}_${field} AFTER UPDATE OF ${list.map((c) => `"${c}"`).join(", ")} ON ${table} ${on(`AND (${list.map((c) => `OLD."${c}" IS NOT NEW."${c}"`).join(" OR ")})`)}
        UPDATE sync_unsent SET refused = NULL WHERE ${whole};
        ${drop("NEW", `AND field = '${field}'`)}
        ${insert("NEW", field, `WHERE NOT EXISTS (SELECT 1 FROM sync_unsent WHERE ${whole})`)} END`)
    }
  }
}

export class NamesClient {
  readonly store: LocalStore
  private readonly options: Required<Options>
  private inFlight: SyncRequest | null = null
  private base = 0
  private wantPull = false
  private joining: string | null = null // Another account than the one this data belongs to.
  private stage: { epoch: string | null; cursor: number; records: Map<string, Wire> } | null = null

  constructor(store: LocalStore, options: Options) {
    this.store = store
    this.options = { schemaVersion: 1, batch: 200, page: 200, clock: () => ({ at: 0, mono: 0, boot: "" }), device: "?", revive: false, net: false, ...options }
    store.transaction(() => {
      installTriggers(this.db, store.hiddenFields)
      const s = this.state0()
      if (s.install_id !== null && s.install_id !== this.options.device) this.becomeCopy()
      if (s.install_id !== this.options.device) this.db.prepare("UPDATE sync_state SET install_id = ?").run(this.options.device)
      if (s.schema_version !== this.options.schemaVersion && s.phase !== "off") this.db.exec("UPDATE sync_state SET needs_full = 1")
    })
  }

  /** A restored or cloned phone: its unsent edits may have been sent by the original, so they only propose. */
  private becomeCopy(): void {
    this.db.exec("UPDATE sync_unsent SET soft = 1, sent = 0")
    this.db.exec("DELETE FROM sync_batch")
    this.db.exec("UPDATE sync_state SET needs_full = 1")
  }

  // --- Writes made by the student: plain writes, the triggers do the rest ---------------------------

  save(kind: Kind, key: string, patch: Data): void {
    this.store.transaction(() => { this.tick(); this.store.put(kind, key, patch) })
  }

  remove(kind: Kind, key: string): void {
    this.store.transaction(() => {
      this.tick()
      if (kind === "personalEvent") for (const [k, d] of this.store.list("checklistItem")) if (d.eventUid === key) this.store.delete("checklistItem", k)
      this.store.delete(kind, key)
    })
  }

  private tick(): void {
    this.db.prepare("UPDATE sync_state SET now = ?").run(this.options.clock().at)
  }

  // --- Account ---------------------------------------------------------------------------------------

  signIn(account: string, choice: JoinChoice = "add"): void {
    const s = this.state0()
    this.stage = null
    if (s.phase === "kept" && s.account === account) return this.db.exec("UPDATE sync_state SET phase = 'on', capture = 1, needs_full = 1")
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
      this.db.exec("UPDATE sync_state SET phase = 'off', capture = 0, account = NULL, epoch = NULL, cursor = 0, needs_full = 0, base = NULL")
      this.db.exec("DELETE FROM sync_unsent")
      this.db.exec("DELETE FROM sync_batch")
      this.store.clear()
    })
  }

  // --- Sync ------------------------------------------------------------------------------------------

  start(): void {
    this.wantPull = true
  }

  next(): SyncRequest | null {
    const s = this.state0()
    if (this.inFlight || (!this.joining && s.phase !== "on")) return null
    const account = this.joining ?? s.account!
    const { at, mono, boot } = this.options.clock()
    const request = (epoch: string | null, cursor: number, batch: SyncRequest["batch"] = null): SyncRequest =>
      (this.inFlight = { type: "sync", account, epoch, cursor, limit: this.options.page, batch, from: { device: this.options.device, sentAt: at, mono, boot } })
    // A full download never starts while the fate of a batch is unknown.
    let batch = this.joining ? undefined : this.batch()
    if (!batch && (this.joining || s.needs_full)) {
      this.stage ??= { epoch: null, cursor: 0, records: new Map() }
      return request(this.stage.epoch, this.stage.cursor)
    }
    batch ??= this.freeze()
    if (batch) {
      this.db.exec("UPDATE sync_batch SET tried = 1")
      return request(s.epoch, s.cursor, { ...JSON.parse(batch.body), id: batch.id, retry: batch.tried === 1 })
    }
    return this.wantPull ? request(s.epoch, s.cursor) : null
  }

  /** Reads the current values and writes them down, before the first network call. */
  private freeze(): Batch | undefined {
    return this.store.transaction(() => {
      const waiting = this.rows("sent = 0 AND refused IS NULL").filter((r) => !this.store.hiddenFields.has(`${r.kind}.${r.field}`))
      const records = [...new Set(waiting.map((r) => `${r.kind}/${r.key}`))].slice(0, this.options.batch)
      if (records.length === 0) return undefined
      const changes: Change[] = []
      for (const record of records) {
        const mine = waiting.filter((r) => `${r.kind}/${r.key}` === record), { kind, key } = mine[0]!
        const local = this.store.get(kind, key)
        for (const soft of [1, 0]) {
          const rows = mine.filter((r) => r.soft === soft)
          if (rows.length === 0) continue
          const last = rows.at(-1)!
          const timed: Timed = { at: soft ? 0 : last.at, base: last.seen, boot: "wall" }
          const about = { kind, key, ...timed, ...(soft && { soft: true as const }) }
          if (rows.some((r) => r.field === "-")) { changes.push({ ...about, delete: true }); continue }
          if (!local) continue
          if (rows.some((r) => r.field === "*")) { changes.push({ ...about, set: Object.fromEntries(Object.entries(local).filter(([, v]) => v !== null)) }); continue }
          // One change per typing time, so that each field keeps its own.
          for (const r of rows) changes.push({ ...about, at: soft ? 0 : r.at, base: r.seen, set: { [r.field]: local[r.field] } })
        }
        this.db.prepare("UPDATE sync_unsent SET sent = 1 WHERE id IN (SELECT value FROM json_each(?))").run(JSON.stringify(mine.map((r) => r.id)))
      }
      this.db.prepare("INSERT INTO sync_batch (id, body) VALUES (?, ?)").run(this.options.uuid(), JSON.stringify({ seen: this.state0().cursor, changes }))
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
        else { this.db.exec("UPDATE sync_unsent SET sent = 0"); this.db.exec("DELETE FROM sync_batch") } // Nothing of it exists in this history.
        this.db.prepare("UPDATE sync_state SET needs_full = 1, base = min(coalesce(base, ?), ?)").run(response.base, response.base)
        this.stage = null
        return
      }
      if (response.results) this.settle(request, response.results)
      const { cursor: prev } = this.state0()
      for (const record of response.records) this.applyRecord(record, prev)
      this.db.prepare("UPDATE sync_state SET cursor = ?").run(response.cursor)
      this.wantPull = response.more
    })
  }

  private receiveStage(response: SyncResponse | Reset): void {
    const stage = this.stage!
    if ("reset" in response) {
      this.db.prepare("UPDATE sync_state SET base = min(coalesce(base, ?), ?)").run(response.base, response.base)
      this.stage = null
      return
    }
    if (stage.epoch === null) this.base = response.base
    for (const r of response.records) stage.records.set(`${r.kind}/${r.key}`, r)
    stage.epoch = response.epoch
    stage.cursor = response.cursor
    if (!response.more) this.merge()
  }
  /** Rows are matched by `sent`, never by name: an edit made during the flight has its own row and stays. */
  private settle(request: SyncRequest, results: Result[]): void {
    const sent = this.rows("sent = 1")
    request.batch!.changes.forEach((change, i) => {
      const { kind, key } = change, result = results[i]!
      if (result.status === "refused") {
        const fields = result.fields?.length ? result.fields : ["*"]
        const whole = sent.some((r) => r.kind === kind && r.key === key && r.field === "*") && result.code === "incomplete"
        for (const field of whole ? ["*"] : fields)
          if (!this.rows("sent = 0 AND kind = ? AND key = ? AND field = ?", kind, key, field).length)
            this.db.prepare("INSERT INTO sync_unsent (kind, key, field, refused, at, seen) VALUES (?, ?, ?, ?, ?, ?)").run(kind, key, field, result.code!, change.at ?? 0, change.base ?? 0)
      }
      if (result.status === "gone") this.dropLocal(kind, key)
      if (result.status === "merged") {
        this.store.delete(kind, key)
        this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ? AND (soft = 1 OR field IN ('*', '-'))").run(kind, key)
        this.db.prepare("UPDATE sync_unsent SET key = ? WHERE kind = ? AND key = ?").run(result.into!, kind, key)
      }
    })
    this.db.exec("DELETE FROM sync_unsent WHERE sent = 1")
    this.db.exec("DELETE FROM sync_batch")
  }

  /** The server's version, with this device's unsent changes on top. */
  private applyRecord({ kind, key, version, data }: Wire, prev: number): void {
    if (!data) return this.dropLocal(kind, key)
    const rows = this.rows("kind = ? AND key = ?", kind, key)
    const local = this.store.get(kind, key)
    if (!local) {
      if (rows.some((r) => r.field === "-" && (!r.soft || version <= prev))) return
      this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ? AND field = '-' AND soft = 1").run(kind, key)
      return this.store.put(kind, key, data)
    }
    const next: Data = {}
    for (const [field, mine] of Object.entries(local)) {
      const covers = (soft: number) => rows.some((r) => r.soft === soft && (r.field === field || (r.field === "*" && mine !== null)))
      if (covers(0)) continue
      if (covers(1)) {
        if (!(field in data && version > prev)) continue
        // Somebody wrote since we last looked. The rest of a soft '*' stays, field by field.
        for (const r of rows.filter((x) => x.soft && x.field === "*")) {
          this.db.prepare("DELETE FROM sync_unsent WHERE id = ?").run(r.id)
          for (const f of Object.keys(local)) if (f !== field && local[f] !== null) this.db.prepare("INSERT INTO sync_unsent (kind, key, field, soft, sent) VALUES (?, ?, ?, 1, ?)").run(kind, key, f, r.sent)
          rows.splice(0, rows.length, ...this.rows("kind = ? AND key = ?", kind, key))
        }
        this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ? AND field = ? AND soft = 1").run(kind, key, field)
      }
      next[field] = data[field] ?? null
    }
    this.store.put(kind, key, next)
  }

  /** Full merge: first sign-in, return after Keep, app update, server restore, restored copy. */
  private merge(): void {
    const stage = this.stage!
    this.applying(() => {
      const before = this.state0(), account = this.joining ?? before.account!
      const fresh = this.joining !== null
      if (fresh) { this.db.exec("DELETE FROM sync_unsent"); this.db.exec("DELETE FROM sync_batch") }
      const prev = fresh ? 0 : before.cursor
      // Another epoch: the database was restored. Versions above `base` belong to the new history.
      const base = !fresh && before.epoch !== stage.epoch ? Math.min(before.base ?? this.base, this.base) : null
      const lost = base !== null && prev > base
      if (base !== null) this.db.prepare("UPDATE sync_unsent SET seen = min(seen, ?)").run(base)
      const soft = (kind: Kind, key: string, field: string) => this.db.prepare("INSERT INTO sync_unsent (kind, key, field, soft) VALUES (?, ?, ?, 1)").run(kind, key, field)
      for (const kind of KIND_NAMES)
        for (const [key, local] of this.store.list(kind)) {
          const record = stage.records.get(`${kind}/${key}`)
          const rows = this.rows("kind = ? AND key = ?", kind, key)
          if (!record) { // Absent means "the server never had it, or lost it". Never delete.
            if (!rows.some((r) => r.field === "*")) { this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ?").run(kind, key); soft(kind, key, "*") }
          } else if (record.data)
            for (const [field, mine] of Object.entries(local)) {
              if (rows.some((r) => r.field === field || r.field === "*")) continue
              if (lost && record.version <= base! ? canonical(mine) !== canonical(record.data[field]) : mine !== null && !(field in record.data)) soft(kind, key, field)
            }
        }
      for (const record of stage.records.values()) this.applyRecord(record, base === null ? prev : Math.min(prev, base))
      this.db.prepare("UPDATE sync_state SET phase = 'on', needs_full = 0, account = ?, epoch = ?, cursor = ?, base = NULL, schema_version = ?").run(account, stage.epoch, stage.cursor, this.options.schemaVersion)
    })
    this.stage = this.joining = null
    this.wantPull = true
  }

  // --- Sync tables ----------------------------------------------------------------------------------

  /** Capture is off while server data is written. No screen can write in between: the transaction is synchronous. */
  private applying(body: () => void): void {
    this.store.transaction(() => {
      this.db.exec("UPDATE sync_state SET capture = 0")
      body()
      this.db.exec("UPDATE sync_state SET capture = 1")
    })
  }

  private dropLocal(kind: Kind, key: string): void {
    this.store.delete(kind, key)
    this.db.prepare("DELETE FROM sync_unsent WHERE kind = ? AND key = ?").run(kind, key)
  }

  private get db() {
    return this.store.db
  }

  private batch = () => this.db.prepare("SELECT * FROM sync_batch").get() as Batch | undefined
  rows = (where: string, ...values: (string | number)[]): Row[] => this.db.prepare(`SELECT * FROM sync_unsent WHERE ${where} ORDER BY id`).all(...values) as unknown as Row[]
  private state0 = () => this.db.prepare("SELECT * FROM sync_state").get() as unknown as State
  state = () => ({ state: { off: "never", on: "connected", kept: "kept" }[this.state0().phase] })
  unsent = () => this.rows("refused IS NULL")
}
