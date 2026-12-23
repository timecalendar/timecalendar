import { DOMAIN } from "./client-schema.ts"
import type { JoinChoice, Options } from "./client.ts"
import { KIND_NAMES, LocalStore } from "./local-store.ts"
import { KINDS, canonical, type Change, type Data, type Kind, type WholeRequest, type WholeResponse } from "./shared.ts"

// A3 (C01): a saved copy of the account. Edits are found by comparing, deletes leave a note. The whole account comes back.
export const BASE_MIGRATION = `${DOMAIN}
CREATE TABLE sync_state (
  id integer PRIMARY KEY CHECK (id = 1),
  state text NOT NULL DEFAULT 'never',     -- never | connected | kept
  account text, epoch text, version integer,
  app integer,                             -- record format this base was written with
  base text NOT NULL DEFAULT '{}',         -- the account as last seen, known fields only
  inflight text,                           -- frozen batch waiting for an answer
  refused text NOT NULL DEFAULT '{}',      -- record -> field -> the value the server did not take
  lost text NOT NULL DEFAULT '[]'
);
INSERT INTO sync_state (id) VALUES (1);
CREATE TABLE sync_removed (kind text NOT NULL, key text NOT NULL, PRIMARY KEY (kind, key));
`
type Records = Record<string, Data>
type State = { state: "never" | "connected" | "kept"; account: string | null; epoch: string | null; version: number | null; app: number | null; base: Records; inflight: { id: string; changes: Change[] } | null; refused: Record<string, Record<string, string>>; lost: { key: string; set: Data }[] }
const split = (name: string): [Kind, string] => [name.slice(0, name.indexOf("/")) as Kind, name.slice(name.indexOf("/") + 1)]
const withoutNulls = (data: Data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined))
const same = (a: unknown, b: unknown) => canonical(a ?? null) === canonical(b ?? null)

export class BaseClient {
  readonly store: LocalStore
  private readonly options: Required<Options>
  private inFlight: WholeRequest | null = null
  private wantPull = false
  private joining: string | null = null

  constructor(store: LocalStore, options: Options) {
    this.store = store
    this.options = { schemaVersion: 1, batch: 200, page: 200, clock: () => ({ at: 0, mono: 0, boot: "" }), device: "?", revive: false, net: false, ...options }
  }

  // --- Writes made by the student: plain writes, plus a note for a delete ------------------------------

  save(kind: Kind, key: string, patch: Data): void {
    this.store.transaction(() => this.store.put(kind, key, patch))
  }

  remove(kind: Kind, key: string): void {
    this.store.transaction(() => {
      const tasks = kind === "personalEvent" ? [...this.store.list("checklistItem")].filter(([, d]) => d.eventUid === key).map(([k]) => k) : []
      for (const [k, id] of [...tasks.map((t): [Kind, string] => ["checklistItem", t]), [kind, key] as [Kind, string]]) {
        this.store.delete(k, id)
        if (this.read().state === "connected") this.note(k, id)
      }
    })
  }

  private note = (kind: Kind, key: string) => this.db.prepare("INSERT OR IGNORE INTO sync_removed VALUES (?, ?)").run(kind, key)

  // --- Account ---------------------------------------------------------------------------------------

  signIn(account: string, choice: JoinChoice = "add"): void {
    const s = this.read()
    if (s.state === "kept" && s.account !== account && choice === "remove") this.wipe()
    this.joining = account
  }

  signOut(mode: "keep" | "remove"): void {
    this.inFlight = this.joining = null
    if (mode === "remove") this.wipe()
    else this.db.exec("UPDATE sync_state SET state = 'kept' WHERE state = 'connected'")
  }

  private wipe(): void {
    this.store.transaction(() => {
      this.store.clear()
      this.db.exec("DELETE FROM sync_removed")
      this.db.exec("UPDATE sync_state SET state = 'never', account = NULL, epoch = NULL, version = NULL, app = NULL, base = '{}', inflight = NULL, refused = '{}', lost = '[]'")
    })
  }

  // --- Sync ------------------------------------------------------------------------------------------

  start(): void {
    this.wantPull = true
  }

  next(): WholeRequest | null {
    const s = this.read()
    if (this.inFlight || (!this.joining && s.state !== "connected")) return null
    const { at, mono, boot } = this.options.clock()
    const request = (epoch: string | null, version: number | null, batch: WholeRequest["batch"]): WholeRequest =>
      (this.inFlight = { type: "whole", account: this.joining ?? s.account!, epoch, version, batch, from: { device: this.options.device, sentAt: at, mono, boot } })
    if (this.joining && this.joining !== s.account) return request(null, null, null) // Always look before writing.
    const known = s.app === this.options.schemaVersion ? s.version : null // A new app version asks once for everything.
    if (!s.inflight) {
      const changes = this.plan(s).slice(0, this.options.batch)
      if (changes.length > 0 && known !== null) {
        s.inflight = { id: this.options.uuid(), changes }
        this.db.prepare("UPDATE sync_state SET inflight = ?").run(JSON.stringify(s.inflight))
      }
    }
    if (s.inflight) return request(s.epoch, known, s.inflight)
    return this.wantPull || this.joining || known === null ? request(s.epoch, known, null) : null
  }

  /** What changed here? Runs only when we are about to sync. A missing row alone says nothing. */
  private plan({ base, refused }: State): Change[] {
    const changes: Change[] = []
    for (const kind of KIND_NAMES)
      for (const [key, mine] of this.store.list(kind)) {
        const name = `${kind}/${key}`, known = base[name]
        const set = known ? Object.fromEntries(Object.entries(mine).filter(([f, v]) => !same(v, known[f]))) : withoutNulls(mine)
        for (const [f, value] of Object.entries(refused[name] ?? {})) if (f in set && canonical(set[f]) === value) delete set[f]
        if (Object.keys(set).length === 0) continue
        if (!known && Object.entries(KINDS[kind].fields).some(([f, d]) => d.required && !(f in set))) continue
        changes.push({ kind, key, ...(!known && { create: true as const }), set, at: 0 })
      }
    for (const name of this.removed()) if (base[name]) { const [kind, key] = split(name); changes.push({ kind, key, delete: true, at: 0 }) }
    return changes
  }

  receive(request: WholeRequest, answer: WholeResponse | null): void {
    if (request !== this.inFlight) return
    this.inFlight = null
    if (typeof answer?.epoch !== "string") return
    this.store.transaction(() => this.apply(request, answer))
    this.joining = null
    this.wantPull = false
  }

  private apply(request: WholeRequest, answer: WholeResponse): void {
    const s = this.read(), first = s.account !== request.account
    if (first) { this.db.exec("DELETE FROM sync_removed"); s.refused = {} }
    const base: Records = first ? {} : s.base
    const settled: Records = structuredClone(base)
    if (request.batch && answer.applied) {
      for (const { kind, key, set, delete: gone } of request.batch.changes) {
        const name = `${kind}/${key}`, no = answer.refused.find((r) => r.kind === kind && r.key === key)
        delete s.refused[name]
        if (gone) { delete settled[name]; continue }
        if (no) s.refused[name] = Object.fromEntries((no.fields.length > 0 ? no.fields : Object.keys(set!)).map((f) => [f, canonical(set![f])]))
        const taken = Object.fromEntries(Object.entries(set!).filter(([f]) => !(no && (no.fields.length === 0 || no.fields.includes(f)))))
        if (no && !settled[name]) continue // A refused create.
        settled[name] = { ...settled[name], ...taken }
      }
    }
    const versions = new Map(answer.records?.map((r) => [`${r.kind}/${r.key}`, r.version]))
    const remote: Records = answer.records ? Object.fromEntries(answer.records.map((r) => [`${r.kind}/${r.key}`, r.data!])) : settled
    const removed = new Set(this.removed())
    const back = !first && answer.epoch !== s.epoch && s.version !== null && s.version > answer.restored
    const stale = (name: string) => back && versions.get(name)! <= answer.restored // My copy is newer than the backup.

    for (const { from, to } of answer.merged) this.moveCalendar(from, to, settled, remote)
    const rows = new Map(KIND_NAMES.flatMap((kind) => [...this.store.list(kind)].map(([key, d]): [string, Data] => [`${kind}/${key}`, d])))
    for (const [name, theirs] of Object.entries(remote)) {
      const mine = rows.get(name), [kind, key] = split(name)
      if (!mine) {
        if (removed.has(name)) continue // My deletion is on its way.
        if (stale(name) && !settled[name]) this.note(kind, key)
        else this.store.put(kind, key, theirs)
        continue
      }
      if (stale(name)) continue
      // My value if it differs from what was settled. First sign-in: my value only where the account has nothing at all.
      const next = Object.fromEntries(Object.entries(mine).filter(([f, v]) => (first ? f in theirs || v === null : same(v, settled[name]?.[f]))).map(([f]) => [f, theirs[f] ?? null]))
      this.store.put(kind, key, next)
    }
    for (const [name, mine] of rows)
      if (!(name in remote) && settled[name] && !back) {
        const [kind, key] = split(name)
        const text = Object.fromEntries(Object.entries(mine).filter(([f, v]) => KINDS[kind].fields[f]?.content && !same(v, base[name]?.[f])))
        if (Object.keys(text).length > 0) s.lost.push({ key: name, set: text })
        this.store.delete(kind, key)
      }
    for (const name of removed) if (!(name in remote)) this.db.prepare("DELETE FROM sync_removed WHERE kind = ? AND key = ?").run(...split(name))
    const known = Object.fromEntries(Object.entries(remote).map(([name, d]) => [name, Object.fromEntries(Object.entries(d).filter(([f]) => !this.store.hiddenFields.has(`${split(name)[0]}.${f}`)))]))
    this.db.prepare("UPDATE sync_state SET state = 'connected', account = ?, epoch = ?, version = ?, app = ?, base = ?, inflight = NULL, refused = ?, lost = ?")
      .run(request.account, answer.epoch, answer.version, this.options.schemaVersion, JSON.stringify(known), JSON.stringify(s.refused), JSON.stringify(s.lost))
  }

  /** The feed is already in the account under another id: unsent choices move to it. */
  private moveCalendar(from: string, to: string, settled: Records, remote: Records): void {
    const mine = this.store.get("calendar", from), name = `calendar/${to}`
    if (mine) {
      const sent = settled[`calendar/${from}`] ?? {}
      const edits = Object.fromEntries(Object.entries(mine).filter(([f, v]) => f in sent && !same(v, sent[f])))
      if (remote[name] && !this.store.get("calendar", to)) this.store.put("calendar", to, { ...remote[name], ...edits })
      this.store.delete("calendar", from)
    }
    delete settled[`calendar/${from}`]
    settled[name] ??= remote[name] ?? {}
  }

  private get db() {
    return this.store.db
  }

  private removed = () => this.db.prepare("SELECT kind || '/' || key AS name FROM sync_removed").all().map((r) => String(r.name))
  read(): State {
    const row = this.db.prepare("SELECT * FROM sync_state").get() as Record<string, string | null>
    return { ...row, base: JSON.parse(row.base!), inflight: JSON.parse(row.inflight ?? "null"), refused: JSON.parse(row.refused!), lost: JSON.parse(row.lost!) } as unknown as State
  }
  state = () => ({ state: this.read().state })
  lost = () => this.read().lost
  unsent(): unknown[] {
    const s = this.read()
    return s.state === "connected" ? [...(s.inflight?.changes ?? []), ...this.plan(s)] : []
  }
}
