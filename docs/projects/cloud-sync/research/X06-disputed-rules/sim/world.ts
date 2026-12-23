import { copyFileSync, rmSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import type { Pool } from "pg"
import { orderedItems, planMove, positionAtEnd } from "../src/checklist.ts"
import { KIND_NAMES, LocalStore } from "../src/local-store.ts"
import { KINDS, canonical, type Command, type Data, type Kind } from "../src/shared.ts"
import { Oracle, Violation } from "./oracle.ts"
import type { Action, Fate, Script } from "./script.ts"
import { rulesFromEnv, type Client, type Variant } from "./variant.ts"
import type { Rules } from "../src/server.ts"

export type Dump = Map<string, Data>
class CrashError extends Error {}

const FILES = "/dev/shm"
let nextWorld = 0
const FEEDS = ["https://ade.example/group-a.ics", "https://ade.example/group-b.ics"]
const SUBJECTS = ["algebra", "history", "chemistry"]
const FEED_EVENTS = ["ade-1", "ade-2"]
const FIELDS: Record<Kind, string[]> = { calendar: ["name", "visible"], personalEvent: ["title", "color", "time", "description"], checklistItem: ["content", "isChecked"], hidden: ["hidden"], exam: ["choice"], subject: ["customTitle", "customColor", "emoji", "note"] }
/** Fields the old app version does not know. */
const OLD_APP = new Set(["personalEvent.description", "subject.emoji"])

type Phone = {
  id: number; path: string; client: Client; store: LocalStore; old: boolean
  account: number | null       // whose data this is: connected to it, or kept from it
  joining: number | null
  connected: boolean
  crashAfter: number | null; undo: { kind: Kind; key: string; data: Data; tasks: [string, Data][] } | null
  clock: number                // minutes this device's clock is wrong
  booted: number; boot: string // real time of the last start, for the clock that nobody can set
  device: string               // what secure storage holds: unique per installed copy
  form?: { kind: Kind; key: string; data: Data }
  gone?: boolean               // broken or lost
  noSync: boolean              // runs an app bundle that knows nothing about sync
}
type Backup = { path: string; from: Phone; copy: Phone; mine: unknown }

export class World {
  real = 1_800_000_000_000     // real time, ms. Only the judge and the server's clock may read it.
  tick = 60_000                // how long one action of the student takes
  transit = () => 200          // how long a request is on its way
  readonly rules: Rules = rulesFromEnv()
  private readonly backups = new Map<number, Backup>()

  readonly accounts: string[] = [crypto.randomUUID(), crypto.randomUUID()]
  readonly phones: Phone[] = []
  readonly oracle: Oracle
  readonly trace: string[] = []
  private readonly variant: Variant
  private readonly pool: Pool
  private readonly server: ReturnType<Variant["server"]>
  private readonly script: Script
  private readonly name = `x01-${process.pid}-${nextWorld++}`
  private ids = 0
  private reading: Promise<unknown> = Promise.resolve()
  private values = 0
  private log: { account: number; request: object }[] = []
  private saved: unknown[] | null = null
  private readonly tokens = new Map<string, string>()

  constructor(variant: Variant, pool: Pool, script: Script, trace = false) {
    this.variant = variant
    this.pool = pool
    this.script = script
    this.server = variant.server(pool, (token) => this.tokens.get(token)!, () => this.real, this.rules)
    this.oracle = new Oracle((token) => this.tokens.get(token) ?? token, () => this.real, this.rules.deletes === "revive")
    if (!trace) this.trace.push = () => 0
  }

  private uuid = () => `00000000-0000-4000-8000-${String(++this.ids).padStart(12, "0")}`

  // --- Phones ----------------------------------------------------------------------------------

  private open(phone: Pick<Phone, "path" | "old"> & Partial<Phone>): Phone {
    const db = new DatabaseSync(phone.path)
    db.exec("PRAGMA synchronous = OFF")
    const store = new LocalStore(db, phone.old ? OLD_APP : new Set())
    const p = phone as Phone
    const armed = p.crashAfter
    p.crashAfter = null
    // Crash after the nth write statement: count them where the code issues them.
    const count = () => {
      if (p.crashAfter !== null && p.crashAfter-- <= 0) { p.crashAfter = null; throw new CrashError("killed") }
    }
    const prepare = db.prepare.bind(db), exec = db.exec.bind(db)
    const reads = new Map<string, ReturnType<typeof prepare>>()
    db.prepare = ((sql: string) => {
      if (sql.startsWith("SELECT")) return reads.get(sql) ?? (reads.set(sql, prepare(sql)), reads.get(sql)!)
      const statement = prepare(sql)
      const run = statement.run.bind(statement)
      statement.run = ((...args: []) => { count(); return run(...args) }) as typeof statement.run
      return statement
    }) as typeof db.prepare
    db.exec = (sql: string) => { if (sql !== "ROLLBACK") count(); exec(sql) }
    p.store = store
    p.client = this.variant.client(store, { uuid: this.uuid, schemaVersion: phone.old ? 1 : 2, batch: 3, page: 4, device: p.device, clock: () => ({ at: this.real + p.clock * 60_000, mono: this.real - p.booted, boot: p.boot }), feedOf: (t) => this.tokens.get(t)! })
    p.crashAfter = armed
    return p
  }

  private async addPhone(from?: Phone, file = from?.path, device = this.uuid()): Promise<Phone> {
    const id = this.phones.length
    const path = `${FILES}/${this.name}-${id}.db`
    if (from) copyFileSync(file!, path)
    else this.variant.newFile(path)
    const phone = this.open({ id, path, old: from ? from.old : this.script.oldApp && id === 1, account: from?.account ?? null, joining: null, connected: from?.connected ?? false, crashAfter: null, undo: from?.undo ?? null, clock: from?.clock ?? 0, booted: this.real, boot: this.uuid(), device, noSync: false })
    this.phones.push(phone)
    return phone
  }

  dump(phone: Phone): Dump {
    const dump: Dump = new Map()
    for (const kind of KIND_NAMES)
      for (const [key, data] of phone.store.list(kind)) dump.set(`${kind}/${key}`, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null)))
    return dump
  }

  /** Runs something on a phone; a crash closes the file without commit and opens it again. */
  private on(phone: Phone, body: () => void): boolean {
    try {
      body()
      return true
    } catch (error) {
      if (!(error instanceof CrashError)) throw error
      this.trace.push(`    device ${phone.id} was killed`)
      phone.store.db.close()
      phone.joining = null
      this.open(phone)
      return false
    }
  }

  /** A student action: whatever it changed on this phone is told to the oracle. */
  private act(phone: Phone, intended: (record: string, field: string) => boolean, body: () => void): void {
    this.real += this.tick
    const before = this.dump(phone)
    this.on(phone, body)
    this.oracle.userAction(phone.id, phone.account, phone.connected, phone.joining, before, this.dump(phone), intended, phone.noSync)
  }

  // --- Student ---------------------------------------------------------------------------------

  private value(kind: Kind, field: string): unknown {
    const n = ++this.values
    const start = 1_790_000_000_000 + n * 3_600_000
    switch (field) {
      case "customColor": if (n % 2 === 0) return null // falls through
      case "color": return `#${n.toString(16).padStart(6, "0")}`
      case "time": return { startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() }
      case "choice": return ["forced", "dismissed", "auto"][n % 3]
      case "eventUid": return FEED_EVENTS[n % 2]
      default: return ["emoji", "note", "description"].includes(field) && n % 2 === 0 ? null : `${field}-${n}`
    }
  }

  private async add(phone: Phone, kind: Kind, n: number): Promise<void> {
    const key = kind === "hidden" ? `uid:${FEED_EVENTS[n % 2]}` : kind === "exam" ? `uid:${FEED_EVENTS[n % 2]}` : kind === "subject" ? SUBJECTS[n % 3]! : this.uuid()
    if (phone.store.get(kind, key)) return
    let data: Data
    if (kind === "calendar") {
      const url = FEEDS[n % 2]!
      if ([...phone.store.list("calendar").values()].some((c) => this.tokens.get(String(c.token)) === url)) return
      const token = `token-${this.accounts[0]!.slice(0, 8)}-${++this.ids}`
      this.tokens.set(token, url)
      await this.pool.query("insert into calendar values ($1, $2)", [token, url])
      data = { token, name: this.value(kind, "name"), visible: true, createdAt: "2026-09-01T08:00:00.000Z" }
    } else if (kind === "personalEvent") data = { title: this.value(kind, "title"), color: this.value(kind, "color"), time: this.value(kind, "time") }
    else if (kind === "checklistItem") {
      const owners = [...phone.store.list("personalEvent").keys(), ...FEED_EVENTS]
      const eventUid = owners[n % owners.length]!
      data = { eventUid, content: this.value(kind, "content"), isChecked: false, position: positionAtEnd(orderedItems(phone.client, eventUid)) }
    } else if (kind === "hidden") data = { hidden: true }
    else if (kind === "exam") data = { choice: "forced" }
    else data = { rawTitle: key.toUpperCase(), customTitle: this.value(kind, "customTitle") }
    this.act(phone, () => true, () => phone.client.save(kind, key, data))
  }

  private edit(phone: Phone, kind: Kind, n: number, f: number, value?: unknown): void {
    const records = [...phone.store.list(kind)]
    if (records.length === 0) return
    const [key, data] = records[n % records.length]!
    const fields = FIELDS[kind]
      .filter((x) => !phone.store.hiddenFields.has(`${kind}.${x}`))
    const field = value === undefined ? fields[f % fields.length]! : fields[0]!
    const now = data[field]
    if (field === "time" && f % 3 > 0) {
      // Move only the start or only the end.
      const { startsAt, endsAt } = now as { startsAt: string; endsAt: string }
      const shift = (from: string, by: number) => new Date(Date.parse(from) + by).toISOString()
      const minutes = ++this.values * 60_000
      value = f % 3 === 1 ? { startsAt, endsAt: shift(startsAt, minutes) } : { startsAt: shift(endsAt, -minutes), endsAt }
    }
    this.act(phone, (_, x) => x === field, () => phone.client.save(kind, key, { [field]: value ?? (typeof now === "boolean" ? !now : this.value(kind, field)) }))
  }

  private move(phone: Phone, n: number, to: number): void {
    const all = [...phone.store.list("checklistItem")]
    if (all.length === 0) return
    const [key, data] = all[n % all.length]!
    const items = orderedItems(phone.client, String(data.eventUid))
    if (items.length < 2) return
    this.act(phone, (record) => record === `checklistItem/${key}`, () => {
      for (const [id, position] of planMove(items, key, to % items.length)) phone.client.save("checklistItem", id, { position })
    })
  }

  // --- Network ---------------------------------------------------------------------------------

  /** The core must never raise an error. Planted bugs may: then the phone gets a 500, like in production. */
  private async serve(body: string, beforeCommit?: () => Promise<void>): Promise<object | null> {
    try {
      return await this.server.handle(JSON.parse(body), beforeCommit)
    } catch (error) {
      if (!process.env.ERRORS_ARE_500) throw error
      return null
    }
  }

  private async deliver(phone: Phone, fate: Fate, beforeCommit?: () => Promise<void>, onTheWay?: () => void): Promise<boolean> {
    let request = null as ReturnType<typeof phone.client.next>
    if (!this.on(phone, () => { request = phone.client.next() })) return true
    if (!request) return false
    const account = phone.joining ?? phone.account!
    const body = JSON.stringify({ ...request, account: this.accounts[account] })
    this.log.push({ account, request: JSON.parse(body) })
    const arrives = this.real + this.transit()
    onTheWay?.()
    this.real = Math.max(this.real, arrives)
    let response: object | null = null
    if (fate !== "loseRequest") {
      if (fate === "twice") {
        // The same request twice at the same moment, on two connections.
        const both = await Promise.all([this.serve(body), this.serve(body)])
        response = both[this.values % 2] ?? both[0] ?? both[1]!
      } else response = await this.serve(body, beforeCommit)
      if (this.variant.isWrite(request)) await this.observe(account)
      if (fate === "loseResponse") response = null
      if (fate === "wifiPage") response = { html: "Welcome to Campus Wi-Fi" }
    }
    this.trace.push(`    device ${phone.id} ${fate}: ${body.replace(this.accounts[account]!, `account-${account}`).slice(0, 600)}\n      -> ${JSON.stringify(response)?.slice(0, 600)}`)
    const joinedWith = phone.joining === null ? null : this.dump(phone)
    this.on(phone, () => phone.client.receive(request, response && JSON.parse(JSON.stringify(response))))
    if (joinedWith && phone.client.state().state === "connected") {
      phone.account = phone.joining
      phone.joining = null
      phone.connected = true
    }
    if (phone.connected) this.oracle.afterReceive(phone.id, phone.account!, this.dump(phone), phone.client.unsent().length === 0 && this.variant.isWrite(request) && response !== null && !("html" in response), phone.store.hiddenFields, this.judged(request, response))
    return true
  }

  /** The values a request carried, when its answer arrived with results. */
  private judged(request: object, response: object | null): string[] {
    const r = request as { commands?: Command[]; batch?: { changes: Command[] } | null }
    if (!response || !(response as { results?: unknown }).results) return []
    return (r.commands ?? r.batch?.changes ?? []).flatMap((c) => Object.entries(c.set ?? {}).map(([f, v]) => `${c.kind}/${c.key}.${f}=${canonical(v)}`))
  }

  private observe(account: number): Promise<void> {
    // One reading at a time (found by A01): otherwise an older reading can reach the judge after a newer one.
    const turn = this.reading.then(async () => this.oracle.serverState(account, await this.server.dump(this.accounts[account]!)))
    this.reading = turn.catch(() => {})
    return turn
  }

  private async sync(phone: Phone, fates: Fate[], limit = 80): Promise<number> {
    this.on(phone, () => phone.client.start())
    let rounds = 0
    let failures = 0
    while (failures < 3) {
      const fate = fates[rounds] ?? "ok"
      if (!(await this.deliver(phone, fate))) return rounds
      if (fate !== "ok" && fate !== "twice") failures++
      if (++rounds > limit) throw new Violation("P8", `device ${phone.id} still had work after ${limit} requests`)
    }
    return rounds
  }

  /** first's push is held just before COMMIT while second pushes and reader pulls, all on real connections. */
  private async overlap(first: Phone, second: Phone, reader: Phone): Promise<void> {
    if (new Set([first, second, reader]).size !== 3 || [first, second, reader].some((p) => !p.connected || p.account !== first.account)) return
    for (const p of [first, second, reader]) this.on(p, () => p.client.start())
    let release!: () => void
    let reached!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const atCommit = new Promise<void>((r) => (reached = r))
    const a = this.deliver(first, "ok", async () => { reached(); await gate }).finally(() => reached())
    await atCommit
    const b = this.deliver(second, "ok")
    await Promise.race([b, new Promise((r) => setTimeout(r, 15))]) // With the account lock, second waits here.
    const c = this.sync(reader, []) // Blocks too when the reader has something to push.
    await Promise.race([c, new Promise((r) => setTimeout(r, 15))])
    release()
    await Promise.all([a, b, c])
  }

  // --- Script ----------------------------------------------------------------------------------

  async run(): Promise<void> {
    try {
      await this.server.reset(this.accounts)
      for (let i = 0; i < this.script.devices; i++) {
        const phone = await this.addPhone()
        if (this.script.signedIn) { this.signIn(phone, 0, "add"); await this.sync(phone, []) }
      }
      const kinds = this.script.kinds.map((k) => KIND_NAMES[k]!)
      for (let i = 0; i < this.script.shared; i++) await this.add(this.phones[0]!, kinds[i % kinds.length]!, i)
      if (this.script.signedIn) for (const phone of this.phones) await this.sync(phone, [])
      await this.takeSnapshot()
      for (const action of this.script.actions) {
        if (this.script.muted.includes(action.a)) continue
        this.trace.push(`${action.a} ${JSON.stringify(action)}`)
        await this.step(action)
      }
      await this.settle()
    } finally {
      for (const b of this.backups.values()) rmSync(b.path, { force: true })
      for (const phone of this.phones) {
        if (phone.store.db.isOpen) phone.store.db.close()
        for (const suffix of ["", "-journal"]) rmSync(phone.path + suffix, { force: true })
      }
    }
  }

  private signIn(phone: Phone, account: number, choice: "add" | "remove"): void {
    if (phone.connected || phone.joining !== null) return
    const before = this.dump(phone)
    if (phone.account !== null && phone.account !== account) this.oracle.leaves(phone.id, phone.account, before, this.others(phone))
    this.on(phone, () => { phone.client.signIn(this.accounts[account]!, choice); phone.joining = account })
    // A2 returns to its own account without a join.
    if (phone.joining !== null && phone.client.state().state === "connected") { phone.connected = true; phone.joining = null }
    if (!phone.connected && phone.account !== null && this.dump(phone).size === 0) phone.account = null
    this.oracle.brings(account, this.dump(phone))
  }

  private async takeSnapshot(): Promise<void> {
    this.saved = await Promise.all(this.accounts.map((a) => this.server.snapshot(a)))
    this.oracle.snapshot()
  }

  /** SQL reads the real clock by itself. Here the trigger's clock is a column, so the simulator sets it. */
  private oldClock(phone: Phone): void {
    if (process.env.CLIENT === "A2" || process.env.CLIENT === "F2") phone.store.db.prepare("UPDATE sync_state SET now = ?").run(this.real + phone.clock * 60_000)
  }

  private others = (phone: Phone) => this.phones.filter((p) => p !== phone && p.account === phone.account && p.connected).map((p) => this.dump(p))

  private async step(x: Action): Promise<void> {
    const phone = "d" in x ? this.phones[x.d % this.phones.length]! : this.phones[0]!
    this.real += this.tick
    if (phone.gone) return
    if (phone.noSync && ["signIn", "signOut", "clone", "backup", "upgrade", "downgrade"].includes(x.a)) return
    const kindOf = (n: number) => KIND_NAMES[this.script.kinds[n % this.script.kinds.length]!]!
    switch (x.a) {
      case "add": return this.add(phone, kindOf(x.kind), x.n)
      case "edit": return this.edit(phone, kindOf(x.kind), x.n, x.field)
      case "tooLong": {
        const title = `long-${++this.values}-`.padEnd(100, "x")
        if (x.n % 2 === 0) return this.edit(phone, "personalEvent", x.n, 0, title)
        return this.act(phone, () => true, () => phone.client.save("personalEvent", this.uuid(), { title, color: "#112233", time: this.value("personalEvent", "time") }))
      }
      case "move": return this.move(phone, x.n, x.to)
      case "delete": {
        const kind = kindOf(x.kind)
        if (!KINDS[kind].item) return
        const records = [...phone.store.list(kind)]
        if (records.length === 0) return
        const [key, data] = records[x.n % records.length]!
        const tasks = kind === "personalEvent" ? [...phone.store.list("checklistItem")].filter(([, t]) => t.eventUid === key) : []
        this.act(phone, () => true, () => phone.client.remove(kind, key))
        if (kind !== "calendar" && !phone.store.get(kind, key)) phone.undo = { kind, key, data, tasks }
        return
      }
      case "undo": {
        const undo = phone.undo
        phone.undo = null
        // C1: a new id, the old one has a tombstone (R06, C18). C2: the same id, and the tasks come along.
        const same = this.rules.deletes === "revive"
        if (undo) this.act(phone, () => true, () => {
          const id = same ? undo.key : this.uuid()
          phone.client.save(undo.kind, id, undo.data)
          for (const [k, task] of undo.tasks) phone.client.save("checklistItem", same ? k : this.uuid(), { ...task, eventUid: id })
        })
        return
      }
      case "wait": this.real += x.hours * 3_600_000; return
      case "reboot": phone.booted = this.real; phone.boot = this.uuid(); return
      case "forget": for (const a of this.accounts) await this.server.forget(a); return
      case "rule": this.rules.winner = x.winner; this.oracle.ruleChanged(); return
      case "backup": {
        const path = `${FILES}/${this.name}-backup-${phone.id}.db`
        copyFileSync(phone.path, path)
        this.backups.set(phone.id, { path, from: phone, copy: { ...phone }, mine: this.oracle.remember(phone.id) })
        return
      }
      case "fromBackup": {
        const b = this.backups.get(phone.id)
        if (!b || this.phones.length >= 5 || b.copy.joining !== null) return
        const copy = await this.addPhone(b.copy, b.path, x.marker ? b.copy.device : undefined)
        this.oracle.clonedFromBackup(b.from.id, copy.id, b.mine, copy.connected ? copy.account : null)
        if (x.lost) {
          if (phone.account !== null) this.oracle.destroyed(phone.id, phone.account, this.dump(phone), this.others(phone), this.dump(copy))
          Object.assign(phone, { gone: true, connected: false, joining: null, account: null, noSync: false })
        }
        return
      }
      case "rollback": {
        if (phone.noSync || phone.joining !== null) return
        phone.noSync = true
        // The old bundle: plain writes to the app's own tables.
        const store = phone.store
        phone.client = {
          ...phone.client, store, state: () => ({ state: "never" }), next: () => null, start: () => {}, receive: () => {}, unsent: () => [1], refused: () => [],
          save: (kind, key, patch) => store.transaction(() => { this.oldClock(phone); store.put(kind, key, patch) }),
          remove: (kind, key) => store.transaction(() => {
            this.oldClock(phone)
            if (kind === "personalEvent") for (const [k, d] of store.list("checklistItem")) if (d.eventUid === key) store.delete("checklistItem", k)
            store.delete(kind, key)
          }),
        } as Client
        return
      }
      case "forward": if (phone.noSync) { phone.store.db.close(); phone.noSync = false; this.open(phone) } return
      case "downgrade": if (!phone.old && phone.joining === null) { phone.store.db.close(); phone.old = true; this.open(phone) } return
      case "wipe": {
        const before = this.dump(phone)
        phone.undo = null
        this.on(phone, () => phone.store.transaction(() => { this.oldClock(phone); phone.store.clear() }))
        if (this.dump(phone).size === 0) this.oracle.wiped(phone.id, phone.account, before, this.others(phone))
        return
      }
      case "editBack": {
        const records = [...phone.store.list(kindOf(x.kind))]
        if (records.length === 0) return
        const [key, was] = records[x.n % records.length]!
        const field = FIELDS[kindOf(x.kind)][x.field % FIELDS[kindOf(x.kind)].length]!
        if (typeof was[field] !== "string" || field === "choice" || phone.store.hiddenFields.has(`${kindOf(x.kind)}.${field}`)) return
        this.edit(phone, kindOf(x.kind), x.n, x.field)
        if (phone.store.get(kindOf(x.kind), key)) this.act(phone, (_, f) => f === field, () => phone.client.save(kindOf(x.kind), key, { [field]: was[field] }))
        return
      }
      case "clear": {
        const records = [...phone.store.list(kindOf(x.kind))]
        if (records.length === 0) return
        const [key] = records[x.n % records.length]!, field = FIELDS[kindOf(x.kind)][x.field]!
        return this.act(phone, (_, f) => f === field, () => phone.client.save(kindOf(x.kind), key, { [field]: null }))
      }
      case "sync": await this.sync(phone, x.fates); return
      case "step": this.on(phone, () => phone.client.start()); await this.deliver(phone, x.fate); return
      case "overlap": return this.overlap(...([x.first, x.second, x.reader].map((i) => this.phones[i % this.phones.length]!) as [Phone, Phone, Phone]))
      case "replay": {
        // A request that was stuck in the network arrives (again), long after its time.
        if (this.log.length === 0) return
        const { account, request } = this.log[this.log.length - 1 - (x.n % this.log.length)]!
        await this.serve(JSON.stringify(request))
        return this.observe(account)
      }
      case "signIn": if (x.account < this.script.accounts) this.signIn(phone, x.account, x.choice); return
      case "signOut": {
        if (!phone.connected && phone.joining === null) return
        const before = this.dump(phone)
        if (x.mode === "remove" && phone.account !== null) this.oracle.leaves(phone.id, phone.account, before, this.others(phone))
        const done = this.on(phone, () => phone.client.signOut(x.mode))
        const after = this.dump(phone)
        if (done) {
          phone.connected = false
          phone.joining = null
          if (x.mode === "remove" && after.size > 0) throw new Violation("P11", "remove left rows on the phone")
          if (x.mode === "remove") phone.account = null
          if (x.mode === "keep" && JSON.stringify([...after]) !== JSON.stringify([...before])) throw new Violation("P11", "keep changed the visible data")
        }
        return
      }
      // A slow request: the student types on phone e while the request of phone d is on its way.
      case "slow": {
        this.on(phone, () => phone.client.start())
        const other = this.phones[x.e % this.phones.length]!
        await this.deliver(phone, x.fate, undefined, () => { if (!other.gone) this.edit(other, kindOf(x.kind), x.n, x.field); this.real += x.minutes * 60_000 })
        return
      }
      case "openForm": {
        const records = [...phone.store.list(kindOf(x.kind))]
        if (records.length > 0) phone.form = { kind: kindOf(x.kind), key: records[x.n % records.length]![0], data: records[x.n % records.length]![1] }
        return
      }
      case "saveForm": {
        const form = phone.form
        phone.form = undefined
        if (!form || !phone.store.get(form.kind, form.key)) return
        if (phone.store.hiddenFields.has(`${form.kind}.${FIELDS[form.kind][x.field % FIELDS[form.kind].length]!}`)) return // Not in this app version's form.
        const field = FIELDS[form.kind][x.field % FIELDS[form.kind].length]!, value = typeof form.data[field] === "boolean" ? !form.data[field] : this.value(form.kind, field)
        // all: every field with the value the form opened with, as the app does today. changed: only what differs from the opening.
        return this.act(phone, (_, f) => f === field, () => phone.client.save(form.kind, form.key, x.mode === "all" ? { ...form.data, [field]: value } : { [field]: value }))
      }
      case "crash": phone.crashAfter = x.after; return
      case "clone": if (this.phones.length < 4 && phone.joining === null) { const clone = await this.addPhone(phone); this.oracle.cloned(phone.id, clone.id) } return
      case "upgrade": if (phone.old && phone.joining === null) { phone.store.db.close(); phone.old = false; this.open(phone) } return
      case "clock": phone.clock = x.minutes; return
      case "snapshot": return this.takeSnapshot()
      case "restore": {
        if (!this.saved) return
        for (const [i, a] of this.accounts.entries()) {
          await this.server.restore(a, this.saved[i])
          this.oracle.restored(i, await this.server.dump(a), this.phones.filter((p) => p.connected && p.account === i).map((p) => this.dump(p)))
        }
        return
      }
    }
  }

  private async settle(): Promise<void> {
    this.trace.push("settle")
    // Everybody ends on the newest app: "the old version, then the new one again".
    for (const phone of this.phones) {
      phone.crashAfter = null
      if (phone.noSync || this.script.actions.some((x) => x.a === "downgrade")) { phone.store.db.close(); phone.noSync = false; phone.old = false; this.open(phone); if (phone.joining !== null) phone.client.signIn(this.accounts[phone.joining]!, "add") }
    }
    const active = () => this.phones.filter((p) => p.connected || p.joining !== null)
    // Two rounds: the second one carries what the first uploaded.
    for (let round = 0; round < 2; round++) for (const phone of active()) await this.sync(phone, [])
    for (const [i, account] of this.accounts.entries()) {
      const server = await this.server.dump(account)
      const phones = active().filter((p) => p.account === i)
      for (const phone of phones) this.compare(phone, server)
      for (const p of this.phones) if (!p.connected && p.account === i) this.oracle.stillOnPhone(p.id, i, server, this.dump(p))
      if (phones.length > 0) {
        const offered = this.phones.filter((p) => p.account === i).flatMap((p) => p.client.lost?.() ?? [])
        this.oracle.finish(i, server, this.phones.filter((p) => p.account === i).map((p) => this.dump(p)), JSON.stringify(offered))
      }
    }
  }

  private compare(phone: Phone, server: Dump): void {
    const strip = (dump: Dump) => {
      const out: Record<string, Data> = {}
      for (const [record, data] of [...dump].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const kind = record.slice(0, record.indexOf("/"))
        const refused = phone.client.refused(record)
        if (refused === "record") continue
        out[record] = Object.fromEntries(Object.entries(data).filter(([f]) => !phone.store.hiddenFields.has(`${kind}.${f}`) && !refused.includes(f)).sort(([a], [b]) => (a < b ? -1 : 1)))
      }
      return out
    }
    const mine = strip(this.dump(phone)), theirs = strip(server)
    for (const record of new Set([...Object.keys(mine), ...Object.keys(theirs)]))
      if (canonical(mine[record]) !== canonical(theirs[record]))
        throw new Violation("P1", `after settling, ${record} is ${JSON.stringify(mine[record])} on device ${phone.id} and ${JSON.stringify(theirs[record])} on the server`)
  }

  async finalState(): Promise<Record<string, Data>[]> {
    return Promise.all(this.accounts.map(async (a) => Object.fromEntries([...(await this.server.dump(a))].sort(([x], [y]) => (x < y ? -1 : 1)))))
  }
}
