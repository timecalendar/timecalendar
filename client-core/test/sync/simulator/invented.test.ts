import { describe, expect, it } from "vitest"
import {
  HOLDER,
  HOLDING_CALENDAR,
  INVENTED_FIELD,
  INVENTED_KIND,
  INVENTED_MARK,
  inventNextFormat,
} from "./invented"
import { runCase } from "./runCase"
import { drawHeld, drawSeries } from "./seriesScript"
import { getUnknownCalendarCases, getUnknownCases } from "./unknownCases"
import { runScript } from "./world"

// The version of today, beside one that has names from nowhere. What it keeps for them
// is what it will keep for the next real format.

const SCRIPTS = 200
const versions = inventNextFormat()
const names = { name: "invented", field: INVENTED_FIELD }

describe("what the version of today keeps for the next one", () => {
  it.each([
    ...getUnknownCases({
      ...names,
      kinds: [HOLDER, INVENTED_MARK],
      markKind: INVENTED_KIND,
    }),
    ...getUnknownCalendarCases({ ...names, kind: HOLDING_CALENDAR }),
  ])("$name", async (one) => {
    const { failure, used } = await runCase(one, versions)
    expect(failure).toBeNull()
    expect(used).toEqual(one.accepts)
  })

  it.each([
    { about: "anything", draw: drawSeries },
    { about: "a device left alone with it", draw: drawHeld },
  ])(
    "loses none of it in random scripts about $about",
    async ({ draw }) => {
      let held = 0
      for (let seed = 1; seed <= SCRIPTS; seed += 1) {
        const { failure, end } = await runScript(
          draw(seed, [HOLDER, HOLDING_CALENDAR, INVENTED_MARK]),
          versions,
        )
        expect(failure, `seed ${seed}`).toBeNull()
        held += (end?.accounts ?? [])
          .flat()
          .filter(({ fields }) => INVENTED_FIELD in fields).length
      }
      // Enough of them, or the scripts say nothing.
      expect(held).toBeGreaterThan(SCRIPTS / 2)
    },
    60_000,
  )
})
