import pg from "pg"
import { SCHEMA_SQL, pull, push } from "../src/server.ts"
import type { Command } from "../src/shared.ts"

// Prints real requests and answers for the report. node bench/examples.ts
const connection = { host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" }
const admin = new pg.Client(connection)
await admin.connect()
await admin.query(`create database x01_examples_${process.pid}`)
const pool = new pg.Pool({ ...connection, database: `x01_examples_${process.pid}`, max: 2 })
await pool.query(SCHEMA_SQL)
const account = "7d9f1a52-0000-4000-8000-0000000000aa"
await pool.query("insert into sync_account (account_id, epoch) values ($1, '5b0c7f7e-0000-4000-8000-0000000000e1')", [account])
await pool.query("insert into calendar values ('tok-A', 'https://ade.example/group-a.ics'), ('tok-B', 'https://ade.example/group-a.ics')")
const epoch = "5b0c7f7e-0000-4000-8000-0000000000e1"
const id = (n: number) => `c0000000-0000-4000-8000-00000000000${n}`
const show = async (title: string, request: any) => {
  const answer = request.type === "push" ? await push(pool, request) : await pull(pool, request)
  const { type, account: _, ...body } = request
  console.log(`\n## ${title}\nPOST /v1/sync/${type}\n${JSON.stringify(body, null, 1)}\n->\n${JSON.stringify(answer, null, 1)}`)
}
const event = "e1000000-0000-4000-8000-000000000001"
const create: Command[] = [
  { id: id(1), kind: "calendar", key: "ca000000-0000-4000-8000-000000000001", set: { token: "tok-A", name: "Info L3", visible: true, createdAt: "2026-09-01T08:00:00.000Z" } },
  { id: id(2), kind: "personalEvent", key: event, set: { title: "Dentist", color: "#3355FF", time: { startsAt: "2026-10-05T12:00:00.000Z", endsAt: "2026-10-05T13:00:00.000Z" } } },
]
await show("first push", { type: "push", account, epoch, commands: create })
await show("second phone: same feed, an edit, and a title that is too long", { type: "push", account, epoch, commands: [
  { id: id(3), kind: "calendar", key: "ca000000-0000-4000-8000-000000000002", set: { token: "tok-B", name: "My group", visible: true, createdAt: "2026-09-02T08:00:00.000Z" } },
  { id: id(4), kind: "personalEvent", key: event, set: { title: "Dentist, bring card" } },
  { id: id(5), kind: "personalEvent", key: event, set: { title: "x".repeat(81) } }] })
await show("first phone never got its answer and repeats", { type: "push", account, epoch, commands: [create[1]] })
await show("pull", { type: "pull", account, epoch, cursor: 2, limit: 500 })
await show("delete", { type: "push", account, epoch, commands: [{ id: id(6), kind: "personalEvent", key: event, delete: true }] })
await show("edit of a deleted event", { type: "push", account, epoch, commands: [{ id: id(7), kind: "personalEvent", key: event, set: { title: "Dentist 2" } }] })
await show("pull with the epoch from before a restore", { type: "pull", account, epoch: "00000000-0000-4000-8000-000000000000", cursor: 9, limit: 500 })
await pool.end()
await admin.query(`drop database x01_examples_${process.pid}`)
await admin.end()
