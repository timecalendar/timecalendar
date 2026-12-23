import { execFile } from "node:child_process"
import { MUTANTS, plant } from "./mutants.ts"

// Every planted bug against the hand-written scripts. node sim/directed-mutants.ts [ids]
const ids = process.argv[2]?.split(",") ?? Object.keys(MUTANTS)
const queue = ids.map((id) => ({ id, dir: plant(id, `/tmp/cloud-sync-spikes/mutants/directed-${id}`) }))
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const { id, dir } = job
    await new Promise<void>((done) => execFile("node", ["sim/directed.ts", "sim/core.ts"], { cwd: dir, timeout: 50_000, env: { ...process.env, VARIANT: id, ERRORS_ARE_500: "1" } }, (_, out, err) => {
      console.log(out.split("\n").filter((l) => l.includes("FAILS")).join("\n") || `${id} | none of the hand-written scripts fails ${err.split("\n").find((l) => l.includes("Error")) ?? ""}`)
      done()
    }))
  }
}))
