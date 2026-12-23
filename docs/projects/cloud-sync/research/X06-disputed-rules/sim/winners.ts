import pg from "pg"
import type { Rules } from "../src/server.ts"
import type { Action } from "./script.ts"
import { Violation } from "./oracle.ts"
import { core } from "./variant.ts"
import { World } from "./world.ts"

// Part B: the same histories under every winner rule. CLIENT=F1 sends everything any rule needs (at, base, mono, boot, hlc).
// node sim/winners.ts <profile> <histories> <first seed> [rule,rule]
const [profile, count, first, only] = [process.argv[2]!, Number(process.argv[3]), Number(process.argv[4] ?? 1), process.argv[5]]
const RULES = (only ? only.split(",") : ["arrival", "typed", "repaired", "noBase", "typedMono", "typedBoth", "hlc", "rawClock"]) as Rules["winner"][]
const random = (seed: number) => () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
type Profile = { clocks: number; change: number; reboot: number; transit: [number, number]; close: number; slowSelf: number; restore?: boolean }
const hour = 60
const PROFILES: Record<string, Profile> = {
  steady: { clocks: 0, change: 0, reboot: 0, transit: [100, 800], close: 0.1, slowSelf: 0 },
  minutes: { clocks: 45, change: 0, reboot: 0, transit: [100, 800], close: 0.1, slowSelf: 0 },
  days: { clocks: 30 * 24 * hour, change: 0, reboot: 0, transit: [100, 800], close: 0.1, slowSelf: 0 },
  changedMinutes: { clocks: 45, change: 0.15, reboot: 0, transit: [100, 800], close: 0.1, slowSelf: 0 },
  changedDays: { clocks: 30 * 24 * hour, change: 0.15, reboot: 0, transit: [100, 800], close: 0.1, slowSelf: 0 },
  reboot: { clocks: 45, change: 0, reboot: 0.15, transit: [100, 800], close: 0.1, slowSelf: 0 },
  slowNet: { clocks: 0, change: 0, reboot: 0, transit: [1000, 30000], close: 0.6, slowSelf: 0 },
  mobileNet: { clocks: 45, change: 0, reboot: 0, transit: [100, 3000], close: 0.3, slowSelf: 0.05 },
  typingWhileSending: { clocks: 45, change: 0, reboot: 0, transit: [1000, 30000], close: 0.1, slowSelf: 0.3 },
  restore: { clocks: 45, change: 0, reboot: 0, transit: [100, 800], close: 0.1, slowSelf: 0, restore: true },
}
const p = PROFILES[profile.replace("switch-", "")]!
const switching = profile.startsWith("switch-")

function history(seed: number): { devices: number; clocks: number[]; actions: Action[]; r: () => number } {
  const r = random(seed), int = (n: number) => Math.floor(r() * n), pick = <T>(xs: T[]) => xs[int(xs.length)]!
  const devices = 2 + int(2), online = Array.from({ length: devices }, () => r() < 0.6)
  const wrong = () => (p.clocks === 0 ? 0 : Math.round((r() * 2 - 1) * p.clocks))
  const clocks = online.map(() => (r() < 0.5 ? 0 : wrong()))
  const actions: Action[] = []
  const sync = (d: number) => actions.push({ a: "sync", d, fates: r() < 0.15 ? ["loseResponse"] : r() < 0.1 ? ["loseRequest"] : [] })
  const steps = 8 + int(10)
  for (let i = 0; i < steps; i++) {
    if (switching && i === Math.floor(steps / 2)) actions.push({ a: "rule", winner: "repaired" })
    actions.push({ a: "wait", hours: r() < p.close ? 0 : pick([1 / 60, 0.5, 3, 20, 24 * 7, 24 * 21]) })
    const d = int(devices)
    if (r() < 0.3) { online[d] = !online[d]; if (online[d]) sync(d) }
    if (r() < p.change) actions.push({ a: "clock", d, minutes: r() < 0.3 ? 0 : wrong() })
    if (r() < p.reboot) actions.push({ a: "reboot", d })
    if (p.restore && r() < 0.08) actions.push({ a: "snapshot" })
    if (p.restore && r() < 0.06) actions.push({ a: "restore" })
    const edit = { kind: int(2), n: 0, field: pick([0, 3]) }
    actions.push({ a: "edit", d, ...edit })
    if (r() < p.slowSelf) actions.push({ a: "slow", d, e: d, minutes: 0, ...edit, fate: "ok" })
    else if (online[d] && r() < p.close) { const e = int(devices); actions.push({ a: "slow", d, e, minutes: 0, ...edit, fate: "ok" }); if (online[e]) sync(e) }
    if (online[d]) sync(d)
  }
  return { devices, clocks, actions, r }
}

let done = 0
const report = () => { for (const [winner, t] of Object.entries(total)) console.log(`${profile} | ${winner} | ${done} histories | ${t.contested} contested | ${t.wrong} not last typed (${((100 * t.wrong) / t.contested).toFixed(1)}%) in ${t.histories} histories${switching ? `, ${t.after} typed after the switch` : ""} | diverged ${t.diverged} | replaced value came back ${t.back} | other ${t.other} ${t.example.slice(0, 200)}`) }
process.on("SIGTERM", () => { report(); process.exit(0) })
const connection = { host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" }
const database = `x01_win_${process.pid}`
const admin = new pg.Client(connection)
await admin.connect()
await admin.query(`create database ${database}`)
const pool = new pg.Pool({ ...connection, database, max: 10 })
await pool.query(core.schema)
const total = Object.fromEntries(RULES.map((w) => [w, { contested: 0, wrong: 0, after: 0, histories: 0, diverged: 0, back: 0, other: 0, example: "" }]))
let next = first
// The time goes to waiting for Postgres. Worlds share nothing (own account, own files), so several run side by side.
await Promise.all(Array.from({ length: 5 }, async () => { for (let seed = next++; seed < first + count; seed = next++) {
  const h = history(seed)
  for (const winner of RULES) {
    const world = new World(core, pool, { devices: h.devices, signedIn: true, oldApp: false, accounts: 1, kinds: [5, 1], shared: 2, muted: [], actions: [...h.clocks.map((minutes, d): Action => ({ a: "clock", d, minutes })), ...h.actions] })
    world.rules.winner = winner
    world.tick = 1000
    const net = random(seed * 7919)
    world.transit = () => p.transit[0] + net() * (p.transit[1] - p.transit[0])
    const t = total[winner]!
    try { await world.run() } catch (e) {
      if (!(e instanceof Violation)) throw e
      if (e.property === "P1") t.diverged++; else if (e.property === "P4") t.back++; else t.other++
      t.example ||= `seed ${seed} ${e.message}`
    }
    const s = world.oracle.stats
    t.contested += s.contested; t.wrong += s.notLastTyped; t.after += s.missedAfterSwitch; if (s.notLastTyped > 0) t.histories++
    if (process.env.SHOW && s.notLastTyped > 0) console.log(`${profile} ${winner} seed ${seed}: ${world.oracle.misses[0]}`)
  }
  done++
} }))
report()
await pool.end()
await admin.query(`drop database ${database}`)
await admin.end()
