import { expect, it } from "vitest"
import { drawOffers } from "./script"
import { runScript } from "./world"

const SCRIPTS = 400

// `pnpm simulate --offers` runs other seeds.
it("keeps or ends what a device offers, when its account ends or changes", async () => {
  const met = { kept: 0, ended: 0 }
  for (let seed = 1; seed <= SCRIPTS; seed += 1) {
    const { failure, offersMet } = await runScript(drawOffers(seed))
    expect(failure, `pnpm simulate --offers --seed ${seed}`).toBeNull()
    met.kept += offersMet.kept
    met.ended += offersMet.ended
  }
  expect(met.kept).toBeGreaterThan(SCRIPTS / 4)
  expect(met.ended).toBeGreaterThan(SCRIPTS / 4)
}, 60_000)
