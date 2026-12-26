import { expect, it } from "vitest"
import { drawPlanned } from "./plannedScript"
import { drawMoves } from "./script"
import { runScript } from "./world"

const SCRIPTS = 200

// `pnpm simulate --edits` runs other seeds.
it("keeps what several devices type on the dates of one series", async () => {
  for (let seed = 1; seed <= SCRIPTS; seed += 1) {
    const { failure } = await runScript(drawPlanned(seed))
    expect(failure, `pnpm simulate --edits --seed ${seed}`).toBeNull()
  }
}, 60_000)

it("lets an edit write nothing when its new rule only gives another changed date", async () => {
  const { failure } = await runScript(drawPlanned(520000616))
  expect(failure).toBeNull()
})

// `pnpm simulate --moves` runs other seeds.
it("keeps a task that goes to another event while others change them", async () => {
  for (let seed = 1; seed <= SCRIPTS; seed += 1) {
    const { failure } = await runScript(drawMoves(seed))
    expect(failure, `pnpm simulate --moves --seed ${seed}`).toBeNull()
  }
}, 60_000)
