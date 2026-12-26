import { expect, it } from "vitest"
import { drawCalendars } from "./script"
import { runScript } from "./world"

// `pnpm simulate --calendars` runs other seeds.
it("keeps a calendar that is added again while the server is restored", async () => {
  for (let seed = 1; seed <= 400; seed += 1) {
    const { failure } = await runScript(drawCalendars(seed))
    expect(failure, `pnpm simulate --calendars --seed ${seed}`).toBeNull()
  }
}, 60_000)
