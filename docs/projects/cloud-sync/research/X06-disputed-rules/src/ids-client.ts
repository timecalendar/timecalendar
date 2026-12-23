// F3 (A01, section 2.4): a queue of field NAMES, with a random id per edit and the ids of the edits it replaced.
// Copied from /tmp/cloud-sync-spikes/a01/src/client.ts.
import { DOMAIN } from "./client-schema.ts"
import type { JoinChoice, Options } from "./client.ts"
import { KIND_NAMES, LocalStore } from "./local-store.ts"
import { KINDS, canonical, type Command, type Data, type Kind, type PullRequest, type PullResponse, type PushRequest, type PushResponse, type Reset, type Sender, type Wire } from "./shared.ts"

export const IDS_MIGRATION = `${DOMAIN}
CREATE TABLE sync_state (
  id integer PRIMARY KEY CHECK (id = 1),
  state text NOT NULL DEFAULT 'never',          -- never | connected | kept
  account text, epoch text,
  cursor integer NOT NULL DEFAULT 0,
  schema_version integer NOT NULL DEFAULT 0,
  lost text NOT NULL DEFAULT '[]'               -- typed text that lost to a delete, offered back
);
INSERT INTO sync_state (id) VALUES (1);
CREATE TABLE sync_outbox (
  seq integer PRIMARY KEY AUTOINCREMENT,
  command_id text NOT NULL UNIQUE,
  kind text NOT NULL, key text NOT NULL,
  fields text,                                  -- JSON list of field NAMES, NULL for a delete. Values are read when sending
  also text NOT NULL DEFAULT '[]',              -- ids of older unsent edits of the same field that this one replaced
  at integer NOT NULL DEFAULT 0, base integer NOT NULL DEFAULT 0, mono integer NOT NULL DEFAULT 0, boot text, -- when typed (0: nobody typed it now) and the cursor then
  accepted integer,                             -- account counter when the server took it: deleted once a pull has passed it
  refused text                                  -- server's refusal code: kept, shown, not sent again
);
CREATE INDEX sync_outbox_record ON sync_outbox (kind, key);
`
type Request = PushRequest | PullRequest
type Response = PushResponse | PullResponse | Reset
type State = { state: "never" | "connected" | "kept"; account: string | null; epoch: string | null; cursor: number; schema_version: number }
type Pending = { command_id: string; kind: Kind; key: string; patch: Data | null; refused: string | null }

const withoutNulls = (data: Data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null))

const isComplete = (kind: Kind, patch: Data | null) => patch !== null && Object.entries(KINDS[kind].fields).every(([f, d]) => !d.required || f in patch)

/** No network code: ask next() for a request, give the answer (or null for any failure) to receive(). */
export class IdsClient {
  readonly store: LocalStore
  private readonly options: Required<Options>
  private inFlight: Request | null = null
  private wantPull = false
  private counted: string | null = null
  private joining: { account: string; fresh: boolean } | null = null
  private stage: { epoch: string | null; cursor: number; records: Wire[] } | null = null

  constructor(store: LocalStore, options: Options) {
    this.store = store
    this.options = { schemaVersion: 1, batch: 100, page: 500, clock: () => ({ at: 0, mono: 0, boot: "" }), device: "?", revive: false, net: false, ...options }
  }

  // --- Writes made by the student -------------------------------------------------------------

  /** Creates the record or changes the given fields. `patch` holds only what the student changed. */
  save(kind: Kind, key: string, patch: Data): void {
    this.store.transaction(() => {
      // An unchanged field is not a change. Sending it would overwrite another device's edit.
      const now = this.store.get(kind, key)
      patch = Object.fromEntries(Object.entries(patch).filter(([f, v]) => !now || canonical(v) !== canonical(now[f])))
      if (Object.keys(patch).length === 0) return
      this.store.put(kind, key, patch)
      if (this.state().state === "never") return
      // A refused change to the same field is replaced. A refused create is sent again as a whole.
      let send = patch
      let whole = !now
      for (const old of this.pending(kind, key).filter((p) => p.refused !== null && p.patch !== null)) {
        const complete = isComplete(kind, old.patch)
        const rest = Object.fromEntries(Object.entries(old.patch!).filter(([f]) => !(f in patch)))
        if (complete) { send = { ...old.patch, ...send }; whole = true }
        if (complete || Object.keys(rest).length === 0) this.db.prepare("DELETE FROM sync_outbox WHERE command_id = ?").run(old.command_id)
        else this.db.prepare("UPDATE sync_outbox SET fields = ? WHERE command_id = ?").run(JSON.stringify(Object.keys(rest)), old.command_id)
      }
      if (!whole) for (const f of Object.keys(send)) this.enqueue(kind, key, { [f]: null }, this.replace(kind, key, f))
      else this.enqueue(kind, key, send)
    })
  }

  remove(kind: Kind, key: string): void {
    this.store.transaction(() => {
      const children = kind === "personalEvent" ? [...this.store.list("checklistItem")].filter(([, d]) => d.eventUid === key) : []
      const gone: [Kind, string][] = [...children.map(([k]): [Kind, string] => ["checklistItem", k]), [kind, key]]
      for (const [k, id] of gone) {
        const old = (this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND kind = ? AND key = ? ORDER BY seq").all(k, id) as { command_id: string; also: string }[]).flatMap((o) => [...JSON.parse(o.also), o.command_id])
        this.store.delete(k, id)
        const { state } = this.state()
        // A delete made while signed out is not sent: the record comes back at the next sign-in.
        if (state !== "never") this.dropPending(k, id)
        if (state === "connected") this.enqueue(k, id, null, old)
      }
    })
  }

  // --- Account ---------------------------------------------------------------------------------

  /** `choice` matters only when the phone holds data from another account. */
  signIn(account: string, choice: JoinChoice = "add"): void {
    const s = this.state()
    if (s.state === "connected") throw new Error("already signed in")
    const fresh = s.account !== account
    if (s.state === "kept" && fresh && choice === "remove") this.wipe()
    this.joining = { account, fresh }
    this.stage = null
  }

  signOut(mode: "keep" | "remove"): void {
    this.inFlight = this.stage = this.joining = null
    if (mode === "remove") this.wipe()
    else this.db.exec("UPDATE sync_state SET state = 'kept' WHERE state = 'connected'")
  }

  private wipe(): void {
    this.store.transaction(() => {
      this.store.clear()
      this.db.exec("DELETE FROM sync_outbox")
      this.db.exec("UPDATE sync_state SET state = 'never', account = NULL, epoch = NULL, cursor = 0, lost = '[]'")
    })
  }

  // --- Sync ------------------------------------------------------------------------------------

  start(): void {
    this.wantPull = true
  }

  next(): Request | null {
    const s = this.state()
    if (this.inFlight || (!this.joining && s.state !== "connected")) return null
    const account = this.joining?.account ?? s.account!
    if (!this.stage && (this.joining || s.schema_version !== this.options.schemaVersion)) this.stage = { epoch: null, cursor: 0, records: [] }
    if (this.stage) return (this.inFlight = { type: "pull", account, epoch: this.stage.epoch, cursor: this.stage.cursor, limit: this.options.page })
    const commands = this.unsent(this.options.batch)
    if (commands.length > 0) return (this.inFlight = { type: "push", account, epoch: s.epoch!, commands, from: this.sender() })
    if (this.wantPull) return (this.inFlight = { type: "pull", account, epoch: s.epoch, cursor: s.cursor, limit: this.options.page })
    return null
  }

  receive(request: Request, response: Response | null): void {
    if (request !== this.inFlight) return // A late answer to a request we gave up on.
    this.inFlight = null
    if (typeof response?.epoch !== "string") return // Offline, a Wi-Fi login page, a crash: same request again later.
    if ("reset" in response) this.stage = { epoch: null, cursor: 0, records: [] }
    else if ("results" in response) this.applyResults(response)
    else if (this.stage) this.applyStage(response)
    else this.applyPull(response)
  }

  private applyResults({ version, results, records }: PushResponse): void {
    this.store.transaction(() => {
      for (const result of results) {
        const sent = this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND command_id = ?").get(result.id) as { kind: Kind; key: string; fields: string | null } | undefined
        if (!sent) continue
        if (result.status === "refused") {
          this.db.prepare("UPDATE sync_outbox SET refused = ? WHERE command_id = ?").run(result.code!, result.id)
          continue
        }
        // While the row still counts as unsent: its text is offered back.
        if (result.status === "gone") this.dropLocal(sent.kind, sent.key)
        // Accepted, but kept until a pull has passed it: a server restore in between would lose it.
        this.db.prepare("UPDATE sync_outbox SET accepted = ? WHERE command_id = ?").run(version, result.id)
        // A newer waiting edit of the same field has seen what we just wrote. Only the "typed" rules look at it.
        const names = JSON.parse(sent.fields ?? "[]") as string[]
        if (result.status === "ok" && result.v) for (const p of this.pending(sent.kind, sent.key)) if (p.patch && Object.keys(p.patch).some((f) => names.includes(f)))
          this.db.prepare("UPDATE sync_outbox SET base = max(base, ?) WHERE command_id = ?").run(result.v, p.command_id)
        if (result.status === "merged") {
          const local = this.store.get(sent.kind, sent.key)
          this.db.prepare("DELETE FROM sync_outbox WHERE command_id = ?").run(result.id)
          const later = Object.assign({}, ...this.pending(sent.kind, sent.key).map((p) => p.patch))
          this.store.delete(sent.kind, sent.key)
          if (local && Object.keys(later).length > 0) this.store.put(sent.kind, result.into!, this.store.get(sent.kind, result.into!) ? later : local)
          this.db.prepare("UPDATE sync_outbox SET key = ? WHERE kind = ? AND key = ?").run(result.into!, sent.kind, sent.key)
        }
      }
      for (const record of records) this.applyRecord(record)
    })
  }

  /** The safety net: emptied tables, an item deleted or added behind our back, a bug of ours. One download per difference. */
  private compareCount(count: number): void {
    if (this.unsent(1).length > 0) return
    const refused = this.pending().filter((p) => isComplete(p.kind, p.patch)).length
    const here = KIND_NAMES.reduce((n, kind) => n + this.store.list(kind).size, 0) - refused
    const counted = here === count ? null : `${here}/${count}`
    if (counted && counted !== this.counted) this.stage = { epoch: null, cursor: 0, records: [] }
    this.counted = counted
  }

  private applyPull({ records, cursor, more, count }: PullResponse): void {
    this.store.transaction(() => {
      for (const record of records) this.applyRecord(record)
      this.db.prepare("DELETE FROM sync_outbox WHERE accepted <= ?").run(cursor)
      this.db.prepare("UPDATE sync_state SET cursor = ?").run(cursor)
    })
    this.wantPull = more
    if (this.options.net && count !== undefined) this.compareCount(count)
  }

  /** The server's version, with this device's unsent changes on top. */
  private applyRecord({ kind, key, data }: Wire): void {
    if (!data) return this.dropLocal(kind, key)
    const pending = this.pending(kind, key)
    if (pending.some((p) => p.patch === null)) return
    // Emptied tables: the names are still here, their values are not.
    if (!this.store.get(kind, key)) { this.db.prepare("DELETE FROM sync_outbox WHERE accepted IS NULL AND fields IS NOT NULL AND kind = ? AND key = ?").run(kind, key); return this.store.put(kind, key, data) }
    this.store.put(kind, key, Object.assign({}, data, ...pending.map((p) => p.patch)))
  }

  private applyStage(page: PullResponse): void {
    const stage = this.stage!
    stage.records.push(...page.records)
    stage.epoch = page.epoch
    stage.cursor = page.cursor
    if (!page.more) this.merge(page.base)
  }

  /** One algorithm for first sign-in, return to an account, app upgrade and server restore. */
  private merge(base: number): void {
    const stage = this.stage!
    this.store.transaction(() => {
      const before = this.state()
      const fresh = this.joining?.fresh ?? false
      if (fresh) this.db.exec("DELETE FROM sync_outbox")
      // The restored server may have lost what it had accepted: send it again under the same UUID.
      if (before.epoch !== stage.epoch) this.db.prepare("UPDATE sync_outbox SET base = min(base, ?)").run(base)
      this.db.exec(before.epoch === stage.epoch ? "DELETE FROM sync_outbox WHERE accepted IS NOT NULL" : "UPDATE sync_outbox SET accepted = NULL")
      this.db.prepare("UPDATE sync_state SET state = 'connected', account = ?, epoch = ?, cursor = ?, schema_version = ?")
        .run(this.joining?.account ?? before.account, stage.epoch, stage.cursor, this.options.schemaVersion)
      // After a restore, a device that saw more than the snapshot holds newer values than the server.
      const ahead = !fresh && before.epoch !== stage.epoch && before.cursor > base
      const cloud = new Map(stage.records.map((r) => [`${r.kind}/${r.key}`, r]))
      for (const kind of KIND_NAMES)
        for (const [key, local] of this.store.list(kind)) {
          const record = cloud.get(`${kind}/${key}`)
          if (!record) {
            // The server never had it, or lost it. Absence is not a delete.
            // An unsent create keeps its UUID: a cloned phone may hold the same command.
            if (this.pending(kind, key).some((p) => isComplete(kind, p.patch))) continue
            this.dropPending(kind, key)
            this.enqueue(kind, key, withoutNulls(local), [], false)
          } else if (record.data) {
            const unsent = Object.assign({}, ...this.pending(kind, key).map((p) => p.patch))
            const mine = Object.entries(local).filter(([f, v]) => !(f in unsent) &&
              (ahead && record.version <= base ? canonical(v) !== canonical(record.data![f]) : v !== null && !(f in record.data!)))
            if (mine.length > 0) this.enqueue(kind, key, Object.fromEntries(mine), [], false)
          }
        }
      for (const record of stage.records) this.applyRecord(record)
    })
    this.stage = this.joining = null
    this.wantPull = true
  }

  // --- Sync tables -----------------------------------------------------------------------------

  private get db() {
    return this.store.db
  }

  state(): State {
    return this.db.prepare("SELECT * FROM sync_state").get() as unknown as State
  }

  /** Changes the server has not accepted yet. */
  pending(kind?: Kind, key?: string): Pending[] {
    const rows = kind
      ? this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND kind = ? AND key = ? ORDER BY seq").all(kind, key!)
      : this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL ORDER BY seq").all()
    return rows.map((r) => ({ ...r, patch: this.read(r) })) as unknown as Pending[]
  }

  unsent(limit = -1): Command[] {
    const rows = this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND refused IS NULL ORDER BY seq").all() as unknown as { command_id: string; kind: Kind; key: string; fields: string | null; also: string; at: number; base: number; mono: number; boot: string }[]
    // A row that is gone without a delete (emptied tables), or a field this app version does not know, is not "null": it waits.
    const readable = rows.filter((p) => p.fields === null || (this.store.get(p.kind, p.key) && !(JSON.parse(p.fields) as string[]).some((f) => this.store.hiddenFields.has(`${p.kind}.${f}`))))
    return readable.slice(0, limit < 0 ? undefined : limit).map((p) => ({ id: p.command_id, also: JSON.parse(p.also), at: p.at, base: p.base, mono: p.mono, boot: p.boot, kind: p.kind, key: p.key, ...(p.fields === null ? { delete: true as const } : { set: this.read(p)! }) }))
  }

  /** The current values of the fields a queue row names. */
  private read(row: Record<string, unknown>): Data | null {
    if (row.fields === null) return null
    const local = this.store.get(row.kind as Kind, String(row.key)) ?? {}
    return Object.fromEntries((JSON.parse(String(row.fields)) as string[]).map((f) => [f, local[f] ?? null]))
  }

  /** A new edit of one field replaces the older one that is not accepted yet, and remembers its id. */
  private replace(kind: Kind, key: string, field: string): string[] {
    const old = this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND kind = ? AND key = ? AND fields = ? ORDER BY seq").all(kind, key, JSON.stringify([field])) as { command_id: string; also: string }[]
    for (const o of old) this.db.prepare("DELETE FROM sync_outbox WHERE command_id = ?").run(o.command_id)
    return old.flatMap((o) => [...JSON.parse(o.also), o.command_id])
  }

  private enqueue(kind: Kind, key: string, patch: Data | null, also: string[] = [], typed = true): void {
    const { at, mono, boot } = this.options.clock()
    // What the server took from this phone since the last pull was seen here too.
    const { seen } = this.db.prepare("SELECT max(accepted) AS seen FROM sync_outbox WHERE kind = ? AND key = ?").get(kind, key) as { seen: number | null }
    this.db.prepare("INSERT INTO sync_outbox (command_id, kind, key, fields, also, at, base, mono, boot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(this.options.uuid(), kind, key, patch && JSON.stringify(Object.keys(patch)), JSON.stringify(also), typed ? at : 0, Math.max(this.state().cursor, seen ?? 0), mono, boot)
  }

  private sender(): Sender {
    const { at, mono, boot } = this.options.clock()
    return { device: this.options.device, sentAt: at, mono, boot }
  }

  private dropPending(kind: Kind, key: string): void {
    this.db.prepare("DELETE FROM sync_outbox WHERE kind = ? AND key = ?").run(kind, key)
  }

  lost(): object[] {
    return JSON.parse((this.state() as unknown as { lost: string }).lost)
  }

  private dropLocal(kind: Kind, key: string): void {
    const text = Object.assign({}, ...this.pending(kind, key).map((p) => p.patch)) as Data
    const content = Object.entries(text).filter(([f, v]) => v !== null && KINDS[kind].fields[f]?.content)
    if (content.length > 0) this.db.prepare("UPDATE sync_state SET lost = ?").run(JSON.stringify([...this.lost(), { kind, key, set: Object.fromEntries(content) }]))
    this.store.delete(kind, key)
    this.dropPending(kind, key)
  }
}
