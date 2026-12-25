import { expect, it } from "vitest"
import { drawLines } from "./script"
import { runScript } from "./world"

const SCRIPTS = 400

// `pnpm simulate --lines` runs other seeds.
it("keeps each text that the student asks for from a line, open or closed", async () => {
  for (let seed = 1; seed <= SCRIPTS; seed += 1) {
    const { failure } = await runScript(drawLines(seed))
    expect(failure, `pnpm simulate --lines --seed ${seed}`).toBeNull()
  }
}, 60_000)
