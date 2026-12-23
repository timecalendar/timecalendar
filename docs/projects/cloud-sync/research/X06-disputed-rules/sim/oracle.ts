import { KINDS, canonical as encode, type Data, type Kind } from "../src/shared.ts"
import type { Dump } from "./world.ts"

export class Violation extends Error {
  readonly property: string
  constructor(property: string, message: string) {
    super(`${property}: ${message}`)
    this.property = property
  }
}

type Write = { t: number; value: string; previous: string | null; account: number | null; device: number; intended: boolean; excused: boolean }
const get = <K, V>(map: Map<K, V>, key: K, make: () => V): V => map.get(key) ?? (map.set(key, make()), map.get(key)!)

/**
 * Judges the result from what the student did and saw, without knowing the protocol.
 * Main rule: a value that a student replaced must not be the final value, unless the
 * replacing change was itself given up on purpose. Test values are unique, so a value names its write.
 */
export class Oracle {
  // X06. Counted, not judged: which value or item is "right" is the owner's choice, so the rules are compared by numbers.
  readonly stats = { contested: 0, notLastTyped: 0, missedAfterSwitch: 0, revivedUnwanted: 0, textOffered: 0, textSilent: 0, textKept: 0, deletedLive: 0, taskMissing: 0 }
  readonly misses: string[] = []
  private readonly now: () => number
  private readonly revive: boolean
  private readonly had = new Set<string>()                 // every value the server ever held
  private readonly deletedAt = [new Map<string, number>(), new Map<string, number>()]
  private readonly copies = new Set<number>()
  private switchedAt: number | null = null

  private readonly feedOf: (token: string) => string
  private readonly writes = new Map<string, Write[]>()
  private readonly owners = new Map<string, string>()
  private readonly known = [new Set<string>(), new Set<string>()]
  private readonly allowed = [new Set<string>(), new Set<string>()]
  private readonly deletedByStudent = [new Set<string>(), new Set<string>()]
  private readonly givenUp = [new Set<string>(), new Set<string>()]
  private dead = [new Set<string>(), new Set<string>()]
  private deadAtSnapshot = [new Set<string>(), new Set<string>()]
  private readonly server: Dump[] = [new Map(), new Map()]
  private readonly mine = new Map<number, Map<string, string | null>>()
  private readonly clonedFrom = new Map<number, number>()
  private readonly wasRestored = new Set<number>()
  private readonly undone = new Set<string>()

  constructor(feedOf: (token: string) => string, now: () => number = () => 0, revive = false) {
    this.feedOf = feedOf
    this.now = now
    this.revive = revive
  }

  ruleChanged(): void {
    this.switchedAt = this.now()
  }

  remember = (device: number): unknown => new Map(this.mine.get(device))

  /** A new phone started from a backup. What the server has had since is no longer "my unsent edit". */
  clonedFromBackup(from: number, to: number, mine: unknown, account: number | null): void {
    this.clonedFrom.set(to, from)
    this.copies.add(to)
    this.mine.set(to, new Map([...(mine as Map<string, string | null>)].filter(([what, value]) => account === null || (value === null ? !this.dead[account]!.has(what) : !this.had.has(`${what}=${value}`)))))
  }

  /** The old phone is gone for good: what only it had is lost with it, and no protocol can help. */
  destroyed(device: number, account: number, dump: Dump, others: Dump[], copy: Dump): void {
    const kept = new Set([this.server[account]!, copy, ...others].flatMap((d) => [...this.names(d)]))
    for (const name of this.names(dump)) if (!kept.has(name)) this.givenUp[account]!.add(name)
    this.excuse(account, (record, field, w) => w.device === device && ![this.server[account]!, copy, ...others].some((d) => encode(this.byName(d, record)?.[field]) === w.value))
    // Yes/no values are not unique: a tick that never left the lost phone may look like an older one elsewhere.
    const pending = (id: number) => new Set([...(this.mine.get(id) ?? [])].map(([what, value]) => { const dot = what.lastIndexOf("."), data = dump.get(what.slice(0, dot)); return `${data ? this.alias(what.slice(0, dot), data) : what.slice(0, dot)}.${what.slice(dot + 1)}=${value}` }))
    const elsewhere = new Set([...this.mine.keys()].filter((id) => id !== device).flatMap((id) => [...pending(id)]))
    const lost = [...pending(device)].filter((x) => !elsewhere.has(x))
    this.excuse(account, (record, field, w) => w.device === device && lost.includes(`${record}.${field}=${w.value}`) && w === this.writes.get(`${record}.${field}`)!.findLast((x) => x.device === device))
    this.mine.delete(device)
  }

  /** The tables were emptied by a bug or a tool, not by the student: only unsent changes of this phone may be lost. */
  wiped(device: number, account: number | null, before: Dump, others: Dump[]): void {
    if (account === null) { this.mine.delete(device); return }
    // A phone started from a backup may hold the only copy of an edit typed on the phone it came from.
    const ids = [device]
    while (this.clonedFrom.has(ids.at(-1)!)) ids.push(this.clonedFrom.get(ids.at(-1)!)!)
    const has = (d: Dump, record: string, field: string, value: string | null) => encode(this.byName(d, record)?.[field]) === value
    this.excuse(account, (record, field, w) => ids.includes(w.device) && has(before, record, field, w.value) && ![this.server[account]!, ...others].some((d) => has(d, record, field, w.value)))
    this.leaves(device, account, before, others)
  }

  private lastDelete = (account: number, record: string) => this.deletedAt[account]!.get(record) ?? -1
  /** Rule C2: somebody typed content after the last delete of this record. */
  private typedAfterDelete(account: number, record: string): boolean {
    const kind = record.slice(0, record.indexOf("/")) as Kind, t = this.lastDelete(account, record)
    return Object.entries(KINDS[kind].fields).some(([f, d]) => d.content && (this.writes.get(`${record}.${f}`) ?? []).some((w) => w.intended && w.account === account && w.t > t))
  }

  /** Two imports of one feed count as the same calendar. */
  private alias = (record: string, data: Data) => (record.startsWith("calendar/") ? `calendar/${this.feedOf(String(data.token))}` : record)
  private names = (dump: Dump) => new Set([...dump].map(([r, d]) => this.alias(r, d)))

  private see(dump: Dump): void {
    for (const [record, data] of dump) if (data.eventUid) this.owners.set(record, `personalEvent/${data.eventUid}`)
  }

  userAction(device: number, account: number | null, connected: boolean, joining: number | null, before: Dump, after: Dump, intended: (record: string, field: string) => boolean, noSync = false): void {
    this.see(after)
    const mine = get(this.mine, device, () => new Map())
    for (const [record, data] of after) {
      const old = before.get(record)
      const name = this.alias(record, data)
      const kind = record.slice(0, record.indexOf("/")) as Kind
      if (!old) {
        for (const a of [account, joining]) if (a !== null) this.allowed[a]!.add(name)
        if (account !== null && kind !== "calendar") this.deletedByStudent[account]!.delete(name)
      }
      for (const field of Object.keys(KINDS[kind].fields)) {
        const value = encode(data[field])
        if (old && encode(old[field]) === value) continue
        get(this.writes, `${name}.${field}`, () => []).push({
          t: this.now(), value, previous: old ? encode(old[field]) : null, device, intended: intended(record, field),
          account: joining === null ? account : null, excused: value.startsWith('"long-'),
        })
        // A restore undid the old value on the server, and the student now replaces the last copy with a text the server refuses.
        if (account !== null && old && value.startsWith('"long-') && this.wasRestored.has(account) && encode(this.byName(this.server[account]!, name)?.[field]) !== encode(old[field]))
          this.excuse(account, (r, f, w) => r === name && f === field && w.value === encode(old[field]))
        // Names and comparison send only the last text. When the server refuses that one, an earlier unsent text of the same phone was never offered.
        if (account !== null && old && value.startsWith('"long-') && !this.had.has(`${record}.${field}=${encode(old[field])}`))
          this.excuse(account, (r, f, w) => r === name && f === field && w.device === device && w.value === encode(old[field]))
        // A new record without a note is not a choice of "no note".
        if (account !== null && (old || value !== "null")) mine.set(`${record}.${field}`, value)
      }
      if (!old) mine.delete(record)
    }
    for (const [record, data] of before)
      if (!after.has(record)) {
        for (const what of mine.keys()) if (what.startsWith(`${record}.`)) mine.delete(what)
        if (account === null) continue
        if (!connected) {
          // A delete made while signed out does not reach the account (R06, 3.2), but it gives up this phone's own changes.
          const name = this.alias(record, data)
          if (!this.names(this.server[account]!).has(name)) this.givenUp[account]!.add(name)
          this.excuse(account, (r, _, w) => r === name && w.device === device)
          continue
        }
        this.deletedByStudent[account]!.add(this.alias(record, data))
        this.deletedAt[account]!.set(this.alias(record, data), this.now())
        // A delete made by a bundle without sync may come back or not: both are accepted, and written in the report.
        if (!noSync) mine.set(record, null)
        else this.excuse(account, (r, _, w) => r === this.alias(record, data) && w.device === device)
      }
  }

  /** P7: until the server has my change, no download may take it off my screen. */
  afterReceive(device: number, account: number, dump: Dump, everythingSent: boolean, hidden: ReadonlySet<string> = new Set(), judged: string[] = []): void {
    this.see(dump)
    // The server answered for these: it took them, or another value was typed later. They are no longer "not sent yet".
    for (const what of judged) if (`${this.mine.get(device)?.get(what.slice(0, what.indexOf("=")))}` === what.slice(what.indexOf("=") + 1)) this.mine.get(device)!.delete(what.slice(0, what.indexOf("=")))
    for (const name of this.names(dump)) this.known[account]!.add(name)
    const mine = get(this.mine, device, () => new Map())
    if (everythingSent) return mine.clear()
    for (const [what, value] of mine) {
      if (hidden.has(`${what.slice(0, what.indexOf("/"))}.${what.slice(what.lastIndexOf(".") + 1)}`)) continue // This app version cannot show it.
      if (value !== null && !dump.has(what.slice(0, what.lastIndexOf(".")))) { mine.delete(what); continue } // Another device's delete won.
      if (value === null) {
        if (dump.has(what)) throw new Violation("P7", `device ${device} deleted ${what}, and a download brought it back before the delete was sent`)
        continue
      }
      const dot = what.lastIndexOf(".")
      const data = dump.get(what.slice(0, dot))
      // A value that was written over mine is a later change, also when a cloned phone sent both in one go.
      if (data && this.replacedBy(`${this.alias(what.slice(0, dot), data)}.${what.slice(dot + 1)}`, value, encode(data[what.slice(dot + 1)]))) continue
      // On a copy, a change made before the backup may give way to a value that was typed later.
      const shown = data && this.writes.get(`${this.alias(what.slice(0, dot), data)}.${what.slice(dot + 1)}`)?.findLast((w) => w.value === encode(data[what.slice(dot + 1)]))
      const own = this.writes.get(`${data ? this.alias(what.slice(0, dot), data) : ""}.${what.slice(dot + 1)}`)?.findLast((w) => w.value === value)
      if (this.copies.has(device) && shown && own && shown.t > own.t) { mine.delete(what); continue }
      if (data && encode(data[what.slice(dot + 1)]) !== value) throw new Violation("P7", `device ${device} set ${what} to ${value}, not sent yet, but now shows ${encode(data[what.slice(dot + 1)])}`)
    }
  }

  private replacedBy(what: string, value: string, shown: string, depth = 0): boolean {
    return depth < 50 && (this.writes.get(what) ?? []).some((w) => w.previous === value && w.value !== value && (w.value === shown || this.replacedBy(what, w.value, shown, depth + 1)))
  }

  cloned(from: number, to: number): void {
    this.clonedFrom.set(to, from)
    this.mine.set(to, new Map(this.mine.get(from)))
  }

  serverState(account: number, dump: Dump): void {
    this.see(dump)
    for (const [record, data] of dump) {
      this.known[account]!.add(this.alias(record, data))
      for (const [f, v] of Object.entries(data)) this.had.add(`${record}.${f}=${encode(v)}`)
      if (this.dead[account]!.has(record)) {
        if (!this.revive) throw new Violation("P3", `${record} was deleted on the server and is live again`)
        this.dead[account]!.delete(record)
        const owner = this.owners.get(record)
        if (!this.typedAfterDelete(account, record) && !(owner && this.typedAfterDelete(account, owner))) {
          this.stats.revivedUnwanted++
          this.misses.push(`${record} came back, and nobody typed in it after the delete`)
          if (!process.env.COUNT_ONLY) throw new Violation("P3", this.misses.at(-1)!)
        }
      }
      if (!this.allowed[account]!.has(this.alias(record, data))) throw new Violation("P6", `${record} appeared in account ${account} without permission`)
    }
    // Accepted limit: after a restore, whoever edits a record first makes all of it newer, and an older field in it stays.
    if (this.wasRestored.has(account))
      for (const [record, data] of dump) {
        const old = this.server[account]!.get(record)
        if (old && encode(old) !== encode(data)) this.excuse(account, (r, f, w) => r === this.alias(record, data) && this.undone.has(`${r}.${f}=${w.value}`) && encode(data[f]) !== w.value)
      }
    for (const record of this.server[account]!.keys()) if (!dump.has(record)) this.dead[account]!.add(record)
    // Once the server has had my change, another device may replace it on my screen.
    for (const mine of this.mine.values())
      for (const [what, value] of mine) if (value === null ? !dump.has(what) : encode(dump.get(what.slice(0, what.lastIndexOf(".")))?.[what.slice(what.lastIndexOf(".") + 1)]) === value) mine.delete(what)
    this.server[account] = dump
  }

  /** A person agreed that this phone's data may join the account. */
  brings(account: number, dump: Dump): void {
    for (const name of this.names(dump)) this.allowed[account]!.add(name)
  }

  /** This phone's data leaves the account: whatever only this phone had is given up, with a confirmation. */
  leaves(device: number, account: number, dump: Dump, others: Dump[]): void {
    const elsewhere = new Set([this.server[account]!, ...others].flatMap((d) => [...this.names(d)]))
    for (const name of this.names(dump)) if (!elsewhere.has(name)) this.givenUp[account]!.add(name)
    this.excuse(account, (record, field, w) => w.device === device && encode(this.byName(this.server[account]!, record)?.[field]) !== encode(this.byName(dump, record)?.[field]))
    this.mine.delete(device)
  }

  /** A phone still signed out at the end may hold changes the account never got. They are not lost. */
  stillOnPhone(device: number, account: number, server: Dump, dump: Dump): void {
    const ids = [device]
    while (this.clonedFrom.has(ids.at(-1)!)) ids.push(this.clonedFrom.get(ids.at(-1)!)!)
    this.excuse(account, (record, field, w) => ids.includes(w.device) && encode(this.byName(server, record)?.[field]) !== encode(this.byName(dump, record)?.[field]))
  }

  private byName(dump: Dump, name: string): Data | undefined {
    if (!name.startsWith("calendar/")) return dump.get(name)
    for (const [record, data] of dump) if (this.alias(record, data) === name) return data
    return undefined
  }

  private excuse(account: number, test: (record: string, field: string, w: Write) => boolean): void {
    for (const [what, writes] of this.writes) {
      const dot = what.lastIndexOf(".")
      for (const w of writes) if (w.account === account && test(what.slice(0, dot), what.slice(dot + 1), w)) w.excused = true
    }
  }

  snapshot(): void {
    this.deadAtSnapshot = this.dead.map((s) => new Set(s))
  }

  /** After a restore, a change counts as saved only if every connected phone still shows it. */
  restored(account: number, dump: Dump, phones: Dump[]): void {
    this.wasRestored.add(account)
    for (const [what, writes] of this.writes) {
      const dot = what.lastIndexOf(".")
      for (const w of writes) if (w.account === account && encode(this.byName(dump, what.slice(0, dot))?.[what.slice(dot + 1)]) !== w.value) this.undone.add(`${what}=${w.value}`)
    }
    this.dead[account] = new Set(this.deadAtSnapshot[account])
    this.server[account] = dump
    const held = new Set([dump, ...phones].flatMap((d) => [...this.names(d)]))
    for (const name of this.known[account]!) if (!held.has(name)) this.givenUp[account]!.add(name)
    this.excuse(account, (record, field, w) => phones.length === 0 || phones.some((p) => encode(this.byName(p, record)?.[field]) !== w.value))
  }

  /** Numbers for parts B and C. */
  private count(account: number, dump: Dump, offered: string): void {
    const counts = (w: Write) => w.account === account && !w.excused && w.intended
    for (const [what, all] of this.writes) {
      const dot = what.lastIndexOf("."), record = what.slice(0, dot), field = what.slice(dot + 1), kind = record.slice(0, record.indexOf("/")) as Kind
      const writes = all.filter(counts), data = this.byName(dump, record), last = writes.at(-1)
      if (!last) continue
      if (data) {
        if (new Set(all.filter((w) => w.account === account && w.intended).map((w) => w.device)).size < 2) continue
        this.stats.contested++
        if (encode(data[field]) === last.value) continue
        this.stats.notLastTyped++
        if (this.switchedAt !== null && last.t > this.switchedAt) this.stats.missedAfterSwitch++
        this.misses.push(`${what} ends as ${encode(data[field])}, but ${last.value} was typed last, on device ${last.device}`)
      } else if (KINDS[kind].fields[field]?.content && this.dead[account]!.has(record) && last.value !== "null") {
        // Text that never reached the account, or that nobody who deleted the item can have seen.
        const t = this.lastDelete(account, record)
        if (this.had.has(`${what}=${last.value}`) && last.t < t) continue
        if (offered.includes(last.value.slice(1, -1))) this.stats.textOffered++
        else { this.stats.textSilent++; this.misses.push(`${what}: ${last.value} is lost without a word, typed ${last.t > t ? "after" : "before"} the delete`) }
      }
    }
  }

  finish(account: number, dump: Dump, phones: Dump[], offered = ""): void {
    this.count(account, dump, offered)
    for (const [record, data] of dump) {
      if (data.eventUid && this.dead[account]!.has(`personalEvent/${data.eventUid}`)) throw new Violation("P12", `${record} is live, but its event is deleted`)
      for (const [field, d] of Object.entries(KINDS[record.slice(0, record.indexOf("/")) as Kind].fields)) if (d.required && !(field in data)) throw new Violation("P13", `${record} is live without its ${field}`)
    }
    // An item deleted before it ever reached the server is not "dead" there. Reported, not failed: a restore or a lost phone may explain it.
    for (const record of dump.keys()) if (!record.startsWith("calendar/") && this.deletedByStudent[account]!.has(record)) { this.stats.deletedLive++; this.misses.push(`${record} was deleted by the student and is live`) }
    const live = this.names(dump)
    const held = new Set(phones.flatMap((d) => [...this.names(d)]))
    for (const name of this.known[account]!) {
      if (live.has(name) || held.has(name) || this.givenUp[account]!.has(name) || this.deletedByStudent[account]!.has(name)) continue
      const owner = this.owners.get(name)
      if (owner && this.deletedByStudent[account]!.has(owner)) continue
      throw new Violation("P2", `${name} is gone from account ${account}, and nobody deleted it`)
    }
    for (const [record, data] of dump) {
      const kind = record.slice(0, record.indexOf("/")) as Kind
      const time = data.time as { startsAt: string; endsAt: string } | undefined
      if (time && time.startsAt >= time.endsAt) throw new Violation("P4", `${record} ends before it starts: ${encode(time)}`)
      for (const field of Object.keys(KINDS[kind].fields)) this.checkField(account, `${this.alias(record, data)}.${field}`, encode(data[field]))
    }
  }

  private checkField(account: number, what: string, final: string): void {
    const writes = this.writes.get(what)
    if (!writes) return
    const counts = (w: Write) => w.account === account && !w.excused
    const replaced = (value: string, depth = 0): Write | undefined => {
      if (depth > 50 || writes.filter((w) => w.value === value).length !== 1) return undefined
      for (const w of writes) if (w.previous === value) { if (counts(w)) return w; const later = replaced(w.value, depth + 1); if (later) return later }
      return undefined
    }
    const sources = writes.filter((w) => w.value === final)
    if (sources.length === 0) throw new Violation("P4", `${what} ends as ${final}, which no student ever wrote`)
    const newer = replaced(final)
    if (newer) throw new Violation("P4", `${what} ends as ${final}, although device ${newer.device} had replaced it with ${newer.value}`)
    if (sources.every((w) => !w.intended)) {
      const lost = writes.find((w) => w.intended && counts(w) && w.previous !== null && w.value !== final && !replaced(w.value) && !sources.some((s) => s.previous === w.value))
      if (lost) throw new Violation("P4", `${what} ends as ${final}, a side effect of another action, and device ${lost.device}'s change to ${lost.value} is lost`)
    }
  }
}
