import { randomUUID } from "node:crypto"
import { rmSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { gzipSync } from "node:zlib"
import pg from "pg"
import { generateNKeysBetween } from "fractional-indexing"
import { LocalStore } from "../src/local-store.ts"
import type { Data, Kind } from "../src/shared.ts"
import type { Client, Variant } from "../sim/variant.ts"

// node bench/bench.ts <variant module> [students]. Function calls instead of HTTP: JSON is encoded and decoded, no network.
const variant: Variant = (await import(new URL(process.argv[2]!, `file://${process.cwd()}/`).href)).default
const students = Number(process.argv[3] ?? 60)
const connection = { host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" }
const database = `x01_bench_${process.pid}`
const admin = new pg.Client(connection)
await admin.connect()
await admin.query(`create database ${database}`)
const pool = new pg.Pool({ ...connection, database, max: 10 })
await pool.query(variant.schema)

const WORDS = "revoir chapitre exercices anglais partiel projet groupe maths rapport stage rendre lundi biblio amphi algo reseau physique chimie dossier lecture preparer oral question document code".split(" ")
let seed = 1
const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
const words = (n: number) => Array.from({ length: n }, () => WORDS[random(WORDS.length)]).join(" ")
const color = () => `#${random(0xffffff).toString(16).padStart(6, "0")}`
const feeds = new Map<string, string>()

/** 5 calendars, 200 personal events, 500 tasks, 60 subject styles, 60 hidden events, 40 exam choices: 865 records. */
async function student(): Promise<[Kind, string, Data][]> {
  const out: [Kind, string, Data][] = []
  for (let i = 0; i < 5; i++) {
    const token = randomUUID()
    feeds.set(token, `https://ade.example/${token}.ics`)
    await pool.query("insert into calendar values ($1, $2)", [token, feeds.get(token)])
    out.push(["calendar", randomUUID(), { token, name: words(3), visible: true, createdAt: "2026-09-01T08:00:00.000Z", schoolName: "Universite de Lyon", schoolId: randomUUID() }])
  }
  const events = Array.from({ length: 200 }, () => randomUUID())
  events.forEach((id, i) => {
    const start = Date.parse("2026-09-01T08:00:00Z") + i * 26 * 3_600_000
    out.push(["personalEvent", id, { title: words(3), color: color(), time: { startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() }, ...(i % 2 ? { location: words(2) } : {}), ...(i % 3 === 0 ? { description: words(14) } : {}) }])
  })
  const positions = generateNKeysBetween(null, null, 5)
  for (let i = 0; i < 500; i++) out.push(["checklistItem", randomUUID(), { eventUid: events[Math.floor(i / 5)]!, content: words(5), isChecked: i % 3 === 0, position: positions[i % 5]! }])
  for (let i = 0; i < 60; i++) out.push(["subject", `${words(2)} ${i}`, { rawTitle: `${words(3)} ${i}`, customTitle: words(2), customColor: color(), ...(i % 4 === 0 ? { note: words(8) } : {}) }])
  for (let i = 0; i < 60; i++) out.push(["hidden", `uid:ADE${randomUUID().replaceAll("-", "")}${i}`, { hidden: true }])
  for (let i = 0; i < 40; i++) out.push(["exam", `uid:ADE${randomUUID().replaceAll("-", "")}${i}`, { choice: i % 2 ? "forced" : "dismissed" }])
  return out
}

const server = variant.server(pool, (token) => feeds.get(token)!)
let files = 0
function phone(): Client & { close(): void } {
  const path = `/dev/shm/x01-bench-${process.pid}-${++files}.db`
  variant.newFile(path)
  const db = new DatabaseSync(path)
  const client = variant.client(new LocalStore(db), { uuid: randomUUID, schemaVersion: 1, batch: 100, page: 500, now: () => 0, feedOf: (t) => feeds.get(t)! })
  return Object.assign(client, { close: () => { db.close(); rmSync(path, { force: true }) } })
}
type Cost = { requests: number; up: number; upGzip: number; down: number; downGzip: number; ms: number; clientMs: number }
async function sync(client: Client): Promise<Cost> {
  const cost: Cost = { requests: 0, up: 0, upGzip: 0, down: 0, downGzip: 0, ms: 0, clientMs: 0 }
  const texts: [string, string][] = []
  const t0 = performance.now()
  let server_ms = 0
  client.start()
  for (let request = client.next(); request; request = client.next()) {
    const up = JSON.stringify(request)
    const t = performance.now()
    const down = JSON.stringify(await server.handle(JSON.parse(up)))
    server_ms += performance.now() - t
    client.receive(request, JSON.parse(down))
    texts.push([up, down])
  }
  cost.ms = performance.now() - t0
  cost.clientMs = cost.ms - server_ms
  for (const [up, down] of texts) { cost.requests++; cost.up += up.length; cost.down += down.length; cost.upGzip += gzipSync(up).length; cost.downGzip += gzipSync(down).length }
  return cost
}
const median = (xs: number[], p = 0.5) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * p)]!
const report = (name: string, costs: Cost[]) => {
  const m = (k: keyof Cost) => median(costs.map((c) => c[k]))
  const kb = (n: number) => (n < 10_000 ? `${n} B` : `${(n / 1000).toFixed(0)} kB`)
  console.log(`${variant.name} | ${name} | ${m("requests")} requests | up ${kb(m("up"))} (gzip ${kb(m("upGzip"))}) | down ${kb(m("down"))} (gzip ${kb(m("downGzip"))}) | median ${m("ms").toFixed(1)} ms, of which phone ${m("clientMs").toFixed(1)} ms | p95 ${median(costs.map((c) => c.ms), 0.95).toFixed(1)} ms`)
}

const costs: Record<string, Cost[]> = { "first upload, full phone": [], "first download, new phone": [], "nothing changed": [], "one task ticked": [], "other phone receives it": [] }
const accounts: string[] = []
for (let i = 0; i < students; i++) {
  const account = randomUUID()
  accounts.push(account)
  await server.reset([account])
  const old = phone(), fresh = phone()
  const data = await student()
  old.store.transaction(() => { for (const [kind, key, d] of data) old.store.put(kind, key, d) })
  old.signIn(account, "add")
  costs["first upload, full phone"]!.push(await sync(old))
  fresh.signIn(account, "add")
  costs["first download, new phone"]!.push(await sync(fresh))
  if (fresh.store.list("checklistItem").size !== 500) throw new Error("the new phone misses tasks")
  costs["nothing changed"]!.push(await sync(old))
  const task = data.find(([k]) => k === "checklistItem")!
  old.save("checklistItem", task[1], { isChecked: !task[2].isChecked })
  costs["one task ticked"]!.push(await sync(old))
  costs["other phone receives it"]!.push(await sync(fresh))
  if (fresh.store.get("checklistItem", task[1])!.isChecked === task[2].isChecked) throw new Error("the edit did not arrive")
  old.close(); fresh.close()
}
for (const [name, c] of Object.entries(costs)) report(name, c)

await pool.query("vacuum full analyze")
for (const { t, rows, heap, idx } of (await pool.query("select relname t, reltuples::int rows, pg_table_size(oid)::int heap, pg_indexes_size(oid)::int idx from pg_class where relkind = 'r' and relname like 'sync_%' order by 1")).rows)
  console.log(`${variant.name} | ${t}: ${(rows / students).toFixed(0)} rows, ${(heap / students / 1000).toFixed(0)} kB table + ${(idx / students / 1000).toFixed(0)} kB indexes per student`)

// Throughput: many students, each with one connection-less loop: change one task, push. Pool of 10 connections.
const pushing = variant.name === "document" ? accounts : Array.from({ length: 500 }, randomUUID)
if (variant.name !== "document") for (const account of pushing) {
  await server.reset([account])
  const { epoch } = await server.handle({ type: "pull", account, epoch: null, cursor: 0, limit: 1 }) as any
  await server.handle({ type: "push", account, epoch, commands: [{ id: randomUUID(), kind: "checklistItem", key: randomUUID(), set: { eventUid: "ade-1", content: "task", isChecked: false, position: "a0" } }] })
}
const states = await Promise.all(pushing.map(async (account) => ({ account, first: (await server.handle({ type: variant.name === "document" ? "get" : "pull", account, epoch: null, cursor: 0, version: 0, limit: 500 })) as any })))
for (const [label, batch] of variant.name === "document" ? [["one edit", 1]] as const : [["one edit", 1], ["100 new tasks", 100]] as const) {
  const begin = performance.now(), until = begin + 6000
  const times: number[] = []
  await Promise.all(states.map(async ({ account, first }) => {
    const id = variant.name === "document" ? Object.keys(first.doc).find((k) => k.startsWith("checklistItem/"))! : first.records.find((r: any) => r.kind === "checklistItem").key
    let version = first.version, on = false
    while (performance.now() < until) {
      const t = performance.now()
      if (variant.name === "document") {
        first.doc[id].isChecked = on = !on
        const answer: any = await server.handle(JSON.parse(JSON.stringify({ type: "put", account, epoch: first.epoch, version, doc: first.doc })))
        if (answer.conflict || answer.refused) throw new Error("put refused")
        version = answer.version
      } else {
        on = !on
        const commands = batch === 1 ? [{ id: randomUUID(), kind: "checklistItem", key: id, set: { isChecked: on } }]
          : Array.from({ length: batch }, () => ({ id: randomUUID(), kind: "checklistItem", key: randomUUID(), set: { eventUid: "ade-1", content: words(5), isChecked: false, position: "a0" } }))
        const answer: any = await server.handle({ type: "push", account, epoch: first.epoch, commands })
        if (answer.results.some((r: any) => r.status !== "ok")) { if (batch === 1) throw new Error("push refused"); break }
      }
      times.push(performance.now() - t)
    }
  }))
  console.log(`${variant.name} | ${pushing.length} students pushing at once, ${label} per push, 10 connections, one Node process: ${(times.length / ((performance.now() - begin) / 1000)).toFixed(0)} pushes/s, p50 ${median(times).toFixed(0)} ms, p95 ${median(times, 0.95).toFixed(0)} ms`)
}
await pool.end()
await admin.query(`drop database ${database}`)
await admin.end()
