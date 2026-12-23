import { KIND_NAMES, LocalStore } from "./local-store.ts"
import { KINDS, canonical, type Command, type Data, type Kind, type PullRequest, type PullResponse, type PushRequest, type PushResponse, type Reset, type Sender, type Timed, type Wire } from "./shared.ts"

export type Request = PushRequest | PullRequest
export type Response = PushResponse | PullResponse | Reset
export type JoinChoice = "add" | "remove"
type State = { state: "never" | "connected" | "kept"; account: string | null; epoch: string | null; cursor: number; schema_version: number; hlc: number }
type Pending = { command_id: string; kind: Kind; key: string; patch: Data | null; refused: string | null }
export type Clock = { at: number; mono: number; boot: string }
/** `device` is unique per installed copy. `revive`: rule C2, a content edit may bring a deleted item back. */
export type Options = { uuid: () => string; schemaVersion?: number; batch?: number; page?: number; clock?: () => Clock; device?: string; revive?: boolean; net?: boolean }

export const timed = ({ at, mono, boot, base, h }: Timed): Timed => ({ at, mono, boot, base, h })
const withoutNulls = (data: Data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null))

const isComplete = (kind: Kind, patch: Data | null) => patch !== null && Object.entries(KINDS[kind].fields).every(([f, d]) => !d.required || f in patch)

/** No network code: ask next() for a request, give the answer (or null for any failure) to receive(). */
export class SyncClient {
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
      for (const old of this.pending(kind, key).filter((p) => p.refused !== null && p.patch !== null)) {
        const complete = isComplete(kind, old.patch)
        const rest = Object.fromEntries(Object.entries(old.patch!).filter(([f]) => !(f in patch)))
        if (complete) send = { ...old.patch, ...send }
        if (complete || Object.keys(rest).length === 0) this.db.prepare("DELETE FROM sync_outbox WHERE command_id = ?").run(old.command_id)
        else this.db.prepare("UPDATE sync_outbox SET patch = ? WHERE command_id = ?").run(JSON.stringify(rest), old.command_id)
      }
      this.enqueue(kind, key, send)
    })
  }

  remove(kind: Kind, key: string): void {
    this.store.transaction(() => {
      const children = kind === "personalEvent" ? [...this.store.list("checklistItem")].filter(([, d]) => d.eventUid === key) : []
      const gone: [Kind, string][] = [...children.map(([k]): [Kind, string] => ["checklistItem", k]), [kind, key]]
      for (const [k, id] of gone) {
        this.store.delete(k, id)
        if (this.options.revive && k !== kind) continue // The server takes the tasks along, and gives them back with the event.
        const { state } = this.state()
        // A delete made while signed out is not sent: the record comes back at the next sign-in.
        if (state === "kept") this.dropPending(k, id)
        if (state === "connected") this.enqueue(k, id, null)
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
        const sent = this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND command_id = ?").get(result.id) as { kind: Kind; key: string } | undefined
        if (!sent) continue
        if (result.status === "refused") {
          this.db.prepare("UPDATE sync_outbox SET refused = ? WHERE command_id = ?").run(result.code!, result.id)
          continue
        }
        // While the row still counts as unsent: its text is offered back.
        if (result.status === "gone" && !this.options.revive) this.dropLocal(sent.kind, sent.key)
        // Accepted, but kept until a pull has passed it: a server restore in between would lose it.
        this.db.prepare("UPDATE sync_outbox SET accepted = ? WHERE command_id = ?").run(version, result.id)
        // A newer waiting edit of the same field has seen what we just wrote. Only the "typed" rules look at it.
        if (result.status === "ok" && result.v) for (const p of this.pending(sent.kind, sent.key)) if (p.patch && Object.keys(p.patch).some((f) => f in (JSON.parse(String((sent as { patch?: string }).patch ?? "null")) ?? {})))
          this.db.prepare("UPDATE sync_outbox SET base = max(base, ?) WHERE command_id = ?").run(result.v, p.command_id)
        if (result.status === "merged") {
          this.store.delete(sent.kind, sent.key)
          this.db.prepare("DELETE FROM sync_outbox WHERE command_id = ?").run(result.id)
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
  private applyRecord({ kind, key, data, h }: Wire): void {
    if (h) this.db.prepare("UPDATE sync_state SET hlc = max(hlc, ?)").run(h)
    const pending = this.pending(kind, key)
    if (!data && !this.options.revive) return this.dropLocal(kind, key)
    if (!data) {
      // C2: only the server can judge an unsent content edit. Other unsent fields are still sent, without a row on screen.
      if (!pending.some((p) => p.patch && p.refused === null && this.isContent(kind, p.patch))) this.store.delete(kind, key)
      return
    }
    if (pending.some((p) => p.patch === null)) return
    if (this.options.revive && kind === "checklistItem" && this.pending("personalEvent", String(data.eventUid)).some((p) => p.patch === null)) return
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
      // Cursors of the old history mean nothing above the restore point.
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
            this.enqueue(kind, key, withoutNulls(local), false)
          } else if (record.data) {
            const unsent = Object.assign({}, ...this.pending(kind, key).map((p) => p.patch))
            const mine = Object.entries(local).filter(([f, v]) => !(f in unsent) &&
              (ahead && record.version <= base ? canonical(v) !== canonical(record.data![f]) : v !== null && !(f in record.data!)))
            if (mine.length > 0) this.enqueue(kind, key, Object.fromEntries(mine), false)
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

  lost(): { kind: Kind; key: string; set: Data }[] {
    return JSON.parse((this.state() as unknown as { lost: string }).lost)
  }

  /** Changes the server has not accepted yet. */
  pending(kind?: Kind, key?: string): Pending[] {
    const rows = kind
      ? this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND kind = ? AND key = ? ORDER BY seq").all(kind, key!)
      : this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL ORDER BY seq").all()
    return rows.map((r) => ({ ...r, patch: r.patch === null ? null : JSON.parse(String(r.patch)) })) as unknown as Pending[]
  }

  unsent(limit = -1): Command[] {
    const rows = this.db.prepare("SELECT * FROM sync_outbox WHERE accepted IS NULL AND refused IS NULL ORDER BY seq LIMIT ?").all(limit) as unknown as (Timed & { command_id: string; kind: Kind; key: string; patch: string | null })[]
    return rows.map((p) => ({ id: p.command_id, kind: p.kind, key: p.key, ...timed(p), ...(p.patch === null ? { delete: true as const } : { set: JSON.parse(p.patch) }) }))
  }

  private enqueue(kind: Kind, key: string, patch: Data | null, typed = true): void {
    const { at, mono, boot } = this.options.clock(), { cursor, hlc } = this.state()
    const h = typed ? Math.max(at, hlc + 1) : 0
    if (typed) this.db.prepare("UPDATE sync_state SET hlc = ?").run(h)
    this.db.prepare("INSERT INTO sync_outbox (command_id, kind, key, patch, at, mono, boot, base, h) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(this.options.uuid(), kind, key, patch && JSON.stringify(patch), typed ? at : 0, mono, boot, cursor, h)
  }

  private sender(): Sender {
    const { at, mono, boot } = this.options.clock()
    return { device: this.options.device, sentAt: at, mono, boot }
  }

  private isContent = (kind: Kind, patch: Data) => Object.keys(patch).some((f) => KINDS[kind].fields[f]?.content)

  private dropPending(kind: Kind, key: string): void {
    this.db.prepare("DELETE FROM sync_outbox WHERE kind = ? AND key = ?").run(kind, key)
  }

  private dropLocal(kind: Kind, key: string): void {
    const text = this.pending(kind, key).filter((p) => p.patch && this.isContent(kind, p.patch))
    if (text.length > 0) this.db.prepare("UPDATE sync_state SET lost = ?").run(JSON.stringify([...this.lost(), { kind, key, set: Object.assign({}, ...text.map((p) => p.patch)) }]))
    this.store.delete(kind, key)
    this.dropPending(kind, key)
  }
}
