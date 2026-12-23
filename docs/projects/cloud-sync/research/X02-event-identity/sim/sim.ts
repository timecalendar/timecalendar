import { createHash, randomUUID } from "node:crypto"
import { findEventChanges } from "./find-event-changes.ts"

type Ev = { cls: string; act: number; uid: string; title: string; location: string | null; startsAt: Date; endsAt: Date }
type Cls = { cls: string; act: number; idx: number; title: string; loc: string; start: number; dur: number; rawUid?: string }
const H = 3600e3, D = 24 * H, W = 7 * D
const T0 = Date.UTC(2026, 8, 7)            // Monday of week 0
const NOW = T0 + 2 * W - 2 * H             // edits are made at the end of week 2
const WEEKS = 14
const week = (t: number) => Math.floor((t - T0) / W)

// ---- timetable: 12 activities, 14 weeks. "Analyse TD" runs twice a week, "Anglais TD" has two parallel groups.
const COURSES: [string, number, number][] = [
  ["Analyse CM", 0, 8], ["Analyse TD", 0, 10], ["Analyse TD", 3, 14], ["Algorithmique CM", 1, 8],
  ["Algorithmique TP", 1, 13], ["Anglais TD", 2, 10], ["Anglais TD", 2, 10], ["Physique CM", 2, 14],
  ["Physique TD", 3, 8], ["Droit CM", 4, 8], ["Projet", 4, 10], ["Sport", 4, 14]]
const base = (): Cls[] => COURSES.flatMap(([title, d, h], a) =>
  Array.from({ length: WEEKS }, (_, w) => ({ cls: `${a}/${w}`, act: a, idx: w, title, loc: `Salle ${a}`, start: T0 + w * W + d * D + h * H, dur: 1.5 * H })))

// ---- UID models
const v5url = (s: string) => { const ns = Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex"); const h = createHash("sha1").update(ns).update(s).digest().subarray(0, 16); h[6] = (h[6] & 15) | 80; h[8] = (h[8] & 63) | 128; return h.toString("hex") }
type Feed = "ADE, ids kept" | "ADE, renumbered" | "HP / CELCAT (id + week)" | "no UID (server hash)" | "random each fetch"
const FEEDS: Feed[] = ["ADE, ids kept", "ADE, renumbered", "HP / CELCAT (id + week)", "no UID (server hash)", "random each fetch"]
const c0 = (c: Cls) => c.act * 1e6 + week(c.start) % 52
const render = (cs: Cls[], feed: Feed, ns = "P1"): Ev[] => {
  const pos = new Map<string, number>()
  if (feed === "ADE, renumbered") {
    const g = new Map<number, Cls[]>(); for (const c of cs) g.set(c.act, [...(g.get(c.act) ?? []), c])
    for (const v of g.values()) v.sort((a, b) => a.start - b.start).forEach((c, i) => pos.set(c.cls, i))
  }
  const out: Ev[] = [], seen = new Map<string, number>(), hp = new Map<string, string>()
  if (feed.startsWith("HP")) { const used = new Set<string>(); for (const c of [...cs].sort((a, b) => Number(a.act * 1e6 + a.idx !== c0(a)) - Number(b.act * 1e6 + b.idx !== c0(b)))) { let act = c.act; const k = () => `Cours-${act}-${week(c.start) % 52}-${ns}`; while (used.has(k())) act += 700; used.add(k()); hp.set(c.cls, k()) } }
  for (const c of [...cs].sort((a, b) => a.start - b.start || a.cls.localeCompare(b.cls))) {
    const uid = c.rawUid ?? (feed === "ADE, ids kept" ? `ADE-${ns}-${c.act}-${c.idx}` : feed === "ADE, renumbered" ? `ADE-${ns}-${c.act}-${pos.get(c.cls)}`
      : feed === "HP / CELCAT (id + week)" ? hp.get(c.cls)! : feed === "random each fetch" ? randomUUID() : v5url(`${c.title}-${new Date(c.start).toISOString()}`))
    const ev = { cls: c.cls, act: c.act, uid, title: c.title, location: c.loc, startsAt: new Date(c.start), endsAt: new Date(c.start + c.dur) }
    // blank-UID feeds keep both rows on the server, but clients keep the first row per uid; feeds with real UIDs merge (later wins)
    if (seen.has(uid)) { if (feed !== "no UID (server hash)") out[seen.get(uid)!] = ev; continue }
    seen.set(uid, out.length); out.push(ev)
  }
  return out
}

// ---- identities
type Ref = { uid: string; title: string; start: number; loc: string | null; twin?: boolean }
const ref = (e: Ev): Ref => ({ uid: e.uid, title: e.title, start: +e.startsAt, loc: e.location })
const MAXMOVE = 120 * D
const contentFirst = (r: Ref, s: Ev[]): Ev | null => {
  const same = s.filter(e => e.title === r.title && +e.startsAt === r.start)
  const exact = same.find(e => e.uid === r.uid); if (exact) return exact
  const l = same.filter(e => e.location === r.loc); if (l.length === 1) return l[0]
  if (!r.twin && same.length) return same.length === 1 ? same[0] : null
  const u = s.find(e => e.uid === r.uid)
  if (u && (u.title === r.title || +u.startsAt === r.start) && Math.abs(+u.startsAt - r.start) <= MAXMOVE) return u
  return null
}
type Policy = (snaps: Ev[][], target: Ev, nows: number[], reimport: boolean) => Ev[]
const memo = <T>(f: (s: Ev[][], n: number[], t: boolean) => T) => { const m = [new WeakMap<Ev[][], any>(), new WeakMap<Ev[][], any>()]; return (s: Ev[][], n: number[] = [], t = false): T => { const c = m[+t]; if (!c.has(s)) c.set(s, f(s, n, t)); return c.get(s) } }
const serverIds = memo((snaps: Ev[][], nows: number[], tomb: boolean) => {
  let next = 0, prev = snaps[0], ids = new Map<Ev, number>(prev.map(e => [e, next++])); const dead = new Map<string, number>(); const all = [ids]
  for (let i = 1; i < snaps.length; i++) {
    const cur = snaps[i], ch = findEventChanges(new Date(nows[i]), prev, cur), nid = new Map<Ev, number>()
    const news = new Set(ch.newItems), byUid = new Map(prev.map(e => [e.uid, e])), k = (e: Ev) => [+e.startsAt, +e.endsAt, e.title, e.location].join("|"), byKey = new Map(prev.map(e => [k(e), e]))
    for (const o of ch.oldItems) dead.set(o.uid, ids.get(o)!)
    for (const e of cur) {
      let id: number | undefined
      if (!news.has(e)) { const o = byUid.get(e.uid) ?? byKey.get(k(e)); if (o) id = ids.get(o) }
      if (id === undefined && tomb) id = dead.get(e.uid)
      nid.set(e, id ?? next++)
    }
    ids = nid; prev = cur; all.push(ids)
  }
  return all
})
// one-to-one matcher: unchanged classes first, then same title + start, then UID with one agreeing field; gone classes stay in the running
const better = memo((snaps: Ev[][]) => {
  let known: { id: number; r: Ref }[] = snaps[0].map((e, i) => ({ id: i, r: ref(e) })), next = known.length
  const first = new Map(snaps[0].map((e, i) => [e, i])); let ids = first
  for (const cur of snaps.slice(1)) {
    const nid = new Map<Ev, number>(), free = new Set(cur), left = new Set(known)
    const pass = (ok: (r: Ref, e: Ev) => boolean, uniq = false) => { for (const k of [...left]) { const m = [...free].filter(e => ok(k.r, e)); if (!m.length || uniq && (m.length > 1 || [...left].filter(o => ok(o.r, m[0])).length > 1)) continue; nid.set(m[0], k.id); free.delete(m[0]); left.delete(k); k.r = ref(m[0]) } }
    const slot = (r: Ref, e: Ev) => e.title === r.title && +e.startsAt === r.start
    pass((r, e) => slot(r, e) && e.uid === r.uid); pass((r, e) => slot(r, e) && e.location === r.loc, true); pass(slot, true)
    pass((r, e) => e.uid === r.uid && (e.title === r.title || +e.startsAt === r.start) && Math.abs(+e.startsAt - r.start) <= MAXMOVE)
    for (const e of free) { known.push({ id: next, r: ref(e) }); nid.set(e, next++) }
    ids = nid
  }
  return [first, ids]
})
const tw = (s: Ev[][], t: Ev): Ref => ({ ...ref(t), twin: s[0].some(e => e !== t && e.title === t.title && +e.startsAt === +t.startsAt) })
const POL: Record<string, Policy> = {
  "UID only": (s, t) => s.at(-1)!.filter(e => e.uid === t.uid).slice(0, 1),
  "UID, then title + start": (s, t) => { const l = s.at(-1)!; const u = l.find(e => e.uid === t.uid); if (u) return [u]; const m = l.filter(e => e.title === t.title && +e.startsAt === +t.startsAt); return m.length === 1 ? m : [] },
  "Content first, no twin flag": (s, t) => { const e = contentFirst(ref(t), s.at(-1)!); return e ? [e] : [] },
  "Content first, with twin flag": (s, t) => { const e = contentFirst(tw(s, t), s.at(-1)!); return e ? [e] : [] },
  "Same, copy refreshed each time": (s, t) => { let r = tw(s, t); for (const x of s.slice(1)) { const e = contentFirst(r, x); if (e) r = { ...ref(e), twin: r.twin } } const e = contentFirst(r, s.at(-1)!); return e ? [e] : [] },
  "Server id, today's matching": (s, t, n, re) => { if (re) return []; const a = serverIds(s, n, false); const id = a[0].get(t); return s.at(-1)!.filter(e => a.at(-1)!.get(e) === id).slice(0, 1) },
  "Server id, plus memory of gone UIDs": (s, t, n, re) => { if (re) return []; const a = serverIds(s, n, true); const id = a[0].get(t); return s.at(-1)!.filter(e => a.at(-1)!.get(e) === id).slice(0, 1) },
  "Server id, better matching": (s, t, n, re) => { if (re) return []; const [a, b] = better(s); const id = a.get(t); return s.at(-1)!.filter(e => b.get(e) === id).slice(0, 1) },
  "Title only": (s, t) => s.at(-1)!.filter(e => e.title === t.title),
}

// ---- scenarios: (classes, target) => later states of the timetable. truth = same cls, unless cls is absent (then the right answer is "orphan")
type Sc = { steps: (cs: Cls[], t: Cls) => Cls[][]; ns?: string[]; reimport?: boolean }
const mod = (cs: Cls[], id: string, f: (c: Cls) => Partial<Cls>) => cs.map(c => c.cls === id ? { ...c, ...f(c) } : c)
const without = (cs: Cls[], id: string) => cs.filter(c => c.cls !== id)
const sib = (cs: Cls[], t: Cls) => cs.filter(c => c.act === t.act && c.cls !== t.cls && c.start > NOW)
const SC: Record<string, Sc> = {
  "0. nothing changes": { steps: cs => [cs] },
  "1. moved by one hour": { steps: (cs, t) => [mod(cs, t.cls, c => ({ start: c.start + H }))] },
  "2. moved to another day, same week": { steps: (cs, t) => [mod(cs, t.cls, c => ({ start: c.start + (week(c.start + D) === week(c.start) ? D : -D) + 5 * H }))] },
  "3. moved to another week": { steps: (cs, t) => [mod(cs, t.cls, c => ({ start: c.start + (week(c.start) + 1 < WEEKS ? 1 : -1) * W + 9 * H, act: c.act }))] },
  "4. room changed": { steps: (cs, t) => [mod(cs, t.cls, () => ({ loc: "Amphi Z" }))] },
  "5. title corrected (one class)": { steps: (cs, t) => [mod(cs, t.cls, c => ({ title: c.title + " (salle info)" }))] },
  "6. title corrected (whole course)": { steps: (cs, t) => [cs.map(c => c.act === t.act ? { ...c, title: c.title + " S1" } : c)] },
  "7a. duplicated in another slot": { steps: (cs, t) => [[...cs, { ...t, cls: "copy", act: t.act + 500, start: t.start + 6 * H, loc: "Salle copie" }]] },
  "7b. duplicated in the same slot, other room": { steps: (cs, t) => [[...cs, { ...t, cls: "copy", act: t.act + 500, loc: "Salle copie" }]] },
  "8a. cancelled then restored, same id": { steps: (cs, t) => [without(cs, t.cls), cs] },
  "8b. cancelled then recreated, new id": { steps: (cs, t) => [without(cs, t.cls), mod(cs, t.cls, c => ({ act: c.act + 500 }))] },
  "8c. cancelled for good": { steps: (cs, t) => [without(cs, t.cls)] },
  "9. new year, 4 titles reused, ids restart": { steps: (cs) => [cs.filter(c => c.act < 12).map(c => ({ ...c, cls: "Y2 " + c.cls, act: c.act, title: c.act < 4 ? COURSES[(c.act + 3) % 12][0] : "Nouveau " + c.act, start: c.start + 52 * W + 2 * H }))], ns: ["P1", "P2"] },
  "10. every UID changes at once (other export, project copy)": { steps: cs => [cs], ns: ["P1", "P2"] },
  "11. re-imported as a second calendar, same link": { steps: cs => [cs], reimport: true },
  "12. two classes of the course swapped": { steps: (cs, t) => { const o = sib(cs, t)[0]; return [cs.map(c => c.cls === t.cls ? { ...c, start: o.start } : c.cls === o.cls ? { ...c, start: t.start } : c)] } },
  "13. moved one hour, then an earlier sibling removed": { steps: (cs, t) => { const m = mod(cs, t.cls, c => ({ start: c.start + H })); const f = cs.filter(c => c.act === t.act && c.start < t.start)[0]; return [m, without(m, f.cls)] } },
}
type R = { stay: number; lost: number; wrong: number; okOrphan: number; extra: number; n: number }
const z = (): R => ({ stay: 0, lost: 0, wrong: 0, okOrphan: 0, extra: 0, n: 0 })
const score = (r: R, got: Ev[], t: Ev, last: Ev[]) => { r.n++; const exists = last.some(e => e.cls === t.cls); const hit = got.some(e => e.cls === t.cls)
  if (hit) { r.stay++; r.extra += got.length - 1 } else if (got.length) { r.wrong++; r.extra += got.length - 1 } else if (exists) r.lost++; else r.okOrphan++ }
const run = (scn: string, feed: Feed) => {
  const sc = SC[scn], cs = base(), tg: Record<string, R> = {}, sb: Record<string, R> = {}
  for (const p in POL) { tg[p] = z(); sb[p] = z() }
  for (const t of cs.filter(c => c.start > NOW)) {
    const ns = sc.ns && !feed.startsWith("no") ? (feed.startsWith("HP") && scn.startsWith("9") ? ["P1", "P1"] : sc.ns) : ["P1", "P1"]
    const states = [cs, ...sc.steps(cs, t)]
    const snaps = states.map((s, i) => render(s, feed, i ? ns[1] : ns[0])), nows = states.map((_, i) => NOW + (scn.startsWith("9") && i ? 52 * W : i * H))
    const score1 = (r: Record<string, R>, c: string) => { const e = snaps[0].find(x => x.cls === c); if (!e) return; for (const p in POL) score(r[p], POL[p](snaps, e, nows, !!sc.reimport), e, snaps.at(-1)!) }
    score1(tg, t.cls); const s = sib(cs, t); if (s.length) for (const x of [s[0], s.at(-1)!]) score1(sb, x.cls)
  }
  return { tg, sb }
}
const pc = (a: number, n: number) => Math.round(100 * a / n)
const f = (r: R) => `${pc(r.stay + r.okOrphan, r.n)}/${pc(r.lost, r.n)}/${pc(r.wrong, r.n)}`
const mode = process.argv[2]
if (mode === "late") {
  // random-UID feed, nothing changes: does today's code recognise it?
  for (const [label, past] of [["feed holds this semester only", 0], ["feed also holds the previous semester", 1]] as const) {
    const cs = [...base(), ...(past ? base().map(c => ({ ...c, cls: "S0 " + c.cls, start: c.start - 26 * W })) : [])]
    const line: string[] = []
    for (let w = 0; w <= WEEKS; w++) { const now = T0 + w * W; const ch = findEventChanges(new Date(now), render(cs, "random each fetch"), render(cs, "random each fetch")); line.push(`w${w}:${ch.newItems.length}+${ch.oldItems.length}`) }
    console.log(label, "false added+removed per refresh, by week:", line.join(" "))
  }
} else if (mode === "pairs") {
  // random snapshot pairs, to check the Python port of the matching
  const R = (n: number) => Math.floor(Math.random() * n), out = []
  for (let i = 0; i < 3000; i++) {
    const n = 1 + R(24), a = Array.from({ length: n }, (_, j) => ({ uid: "u" + j, title: "t" + R(4), location: "l" + R(2), startsAt: new Date(NOW + (R(40) - 10) * D), endsAt: new Date(NOW + 60 * D) }))
    const rnd = R(3); const b = a.filter(() => R(8) > 0).map(e => ({ ...e, uid: rnd === 0 || R(6) === 0 ? "v" + R(1e6) : e.uid, startsAt: R(9) ? e.startsAt : new Date(+e.startsAt + D) }))
    const ch = findEventChanges(new Date(NOW), a, b); const s = (e: any) => [e.uid, e.title, e.startsAt.toISOString(), e.location]
    out.push({ a: a.map(s), b: b.map(s), now: new Date(NOW).toISOString(), n: ch.newItems.map(e => e.uid), o: ch.oldItems.map(e => e.uid), c: ch.changedItems.map(x => x[0].uid) })
  }
  console.log(JSON.stringify(out))
} else { const fd = FEEDS[+mode]; for (const scn in SC) { const r = run(scn, fd); for (const p in POL) console.log([scn, p, fd, f(r.tg[p]), f(r.sb[p]), (r.tg[p].extra / r.tg[p].n).toFixed(1), r.tg[p].n].join("\t")) } }
