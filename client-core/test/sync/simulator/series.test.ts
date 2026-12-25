import { expect, it } from "vitest"
import { drawSeries } from "./seriesScript"
import { runScript } from "./world"

const SCRIPTS = 400

// `pnpm simulate --series` runs other seeds.
it("keeps repeating events whole, also with the version from before them", async () => {
  const met = { series: 0, changedDates: 0, marks: 0 }
  for (let seed = 1; seed <= SCRIPTS; seed += 1) {
    const { failure, seriesMet } = await runScript(drawSeries(seed))
    expect(failure, `pnpm simulate --series --seed ${seed}`).toBeNull()
    met.series += seriesMet.series
    met.changedDates += seriesMet.changedDates
    met.marks += seriesMet.marks
  }
  // Enough of each, or the rules above say nothing.
  for (const [name, count] of Object.entries(met))
    expect(count, name).toBeGreaterThan(SCRIPTS / 2)
}, 120_000)
