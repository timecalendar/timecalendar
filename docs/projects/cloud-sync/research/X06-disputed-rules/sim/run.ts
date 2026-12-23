import fc from "fast-check"
import pg from "pg"
import { Violation } from "./oracle.ts"
import { describe, scripts, type ActionName, type Script } from "./script.ts"
import type { Variant } from "./variant.ts"
import { World } from "./world.ts"

// node sim/run.ts <variant module> [--runs n] [--seed n] [--length n] [--without a,b] [--property P2] [--ignore P1] [--trace] [--path x]
const args = process.argv.slice(2)
const option = (name: string, fallback: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1]! : fallback)
const runs = Number(option("runs", "300")), seed = Number(option("seed", "1")), length = Number(option("length", "40"))
const without = option("without", "").split(",").filter(Boolean) as ActionName[]
const only = option("property", "")
const ignore = option("ignore", "").split(",").filter(Boolean)

const module = await import(new URL(args[0]!, `file://${process.cwd()}/`).href)
const variant: Variant = module.default
const connection = { host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" }
const database = `x01_${process.pid}`
const admin = new pg.Client(connection)
await admin.connect()
await admin.query(`create database ${database}`)
const pool = new pg.Pool({ ...connection, database, max: 8 })
await pool.query(variant.schema)

const started = performance.now()
let actions = 0, tried = 0, failedOnce = false
const run = async (script: Script, trace = false): Promise<{ error?: Error; world: World }> => {
  const world = new World(variant, pool, script, trace)
  try {
    await world.run()
    return { world }
  } catch (error) {
    return { error: error as Error, world }
  }
}
// Shrinking stopped by the time limit still shows the smallest failing script so far.
let smallest: { script: Script; message: string } | null = null
process.on("SIGTERM", () => { if (smallest) console.log(`${describe(smallest.script)}\n=> ${smallest.message}`); console.log(`${variant.name}: ${failedOnce ? "failed, shrinking cut short" : "no failure"} after ${tried} scripts, ${actions} actions, stopped at the time limit`); process.exit(1) })
const counts = (error?: Error) => error && !(error instanceof Violation && ((only && error.property !== only) || ignore.includes(error.property)))
const details = await fc.check(fc.asyncProperty(scripts(length, without), async (script) => {
  actions += script.actions.length
  tried++
  const { error } = await run(script)
  if (counts(error)) {
    if (!failedOnce) console.log(`${variant.name}: first failure after ${tried} scripts, ${((performance.now() - started) / 1000).toFixed(1)}s: ${error!.message.slice(0, 160)}`)
    failedOnce = true
    if (!smallest || describe(script).length <= describe(smallest.script).length) smallest = { script, message: error!.message }
    throw error
  }
}), { seed, numRuns: runs, path: option("path", "") || undefined, endOnFailure: args.includes("--no-shrink") })

const seconds = ((performance.now() - started) / 1000).toFixed(1)
if (details.failed) {
  const script = details.counterexample![0]
  const { error, world } = await run(script, true)
  console.log(`${variant.name}: FAILED after ${details.numRuns} scripts, ${details.numShrinks} shrinks, ${seconds}s (seed ${details.seed}, path ${details.counterexamplePath})`)
  console.log(describe(script))
  console.log(`=> ${(error ?? (details.errorInstance as Error)).message}`)
  if (!error) console.log("   (did not fail again on replay: depends on real timing)")
  if (error && !(error instanceof Violation)) console.log(error.stack)
  if (args.includes("--trace")) console.log(world.trace.join("\n"))
} else console.log(`${variant.name}: ok, ${details.numRuns} scripts, ${actions} actions, ${seconds}s (seed ${details.seed})`)
await pool.end()
await admin.query(`drop database ${database}`)
await admin.end()
process.exitCode = details.failed ? 1 : 0
