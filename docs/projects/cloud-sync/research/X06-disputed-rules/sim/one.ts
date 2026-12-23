import pg from "pg"
import { readFileSync } from "node:fs"
import type { Action, Script } from "./script.ts"
import { core } from "./variant.ts"
import { World } from "./world.ts"

// Runs one script as printed by run.ts, from standard input, with its trace.
const NAMES = ["calendar", "personalEvent", "checklistItem", "hidden", "exam", "subject"]
const [head, ...lines] = readFileSync(0, "utf8").trim().split("\n")
const value = (v: string): unknown => (v.startsWith("[") ? v.slice(1, -1).split(",").filter(Boolean) : v === "true" ? true : v === "false" ? false : /^-?[\d.]+$/.test(v) ? Number(v) : v)
const script: Script = {
  devices: Number(head!.match(/^(\d+) dev/)![1]), accounts: Number(head!.match(/(\d+) account\(s\)/)![1]), signedIn: head!.includes("all signed in"), shared: Number(head!.match(/(\d+) shared/)![1]),
  kinds: head!.match(/kinds \[([^\]]*)\]/)![1]!.split(",").map((k) => NAMES.indexOf(k)), oldApp: head!.includes("old app"), muted: [],
  actions: lines.filter((l) => l.startsWith("  ")).map((l) => { const [a, ...rest] = l.trim().split(" "); return { a, ...Object.fromEntries(rest.map((x) => [x.slice(0, x.indexOf("=")), value(x.slice(x.indexOf("=") + 1))])) } as unknown as Action }),
}
const pool = new pg.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: "postgres", database: "postgres", max: 8, options: "-c search_path=one" })
await pool.query("drop schema if exists one cascade"); await pool.query("create schema one"); await pool.query(core.schema)
const world = new World(core, pool, script, true)
const result = await world.run().then(() => "ok", (e: Error) => `FAILS ${e.stack}`)
console.log(world.trace.join("\n").replaceAll("00000000-0000-4000-8000-0000000000", "~")); console.log(result, world.oracle.stats)
await pool.end()
