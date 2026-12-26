import { describe, expect, it } from "vitest"
import { type Bug, plant } from "./bugs"
import {
  HOLDER,
  HOLDING_CALENDAR,
  INVENTED_FIELD,
  INVENTED_KIND,
  INVENTED_MARK,
  inventNextFormat,
  loadToday,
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

const calendarCases = getUnknownCalendarCases({
  ...names,
  kind: HOLDING_CALENDAR,
})

describe("what the version of today keeps for the next one", () => {
  it.each([
    ...getUnknownCases({
      ...names,
      kinds: [HOLDER, INVENTED_MARK],
      markKind: INVENTED_KIND,
    }),
    ...calendarCases,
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

// No kind of today shows it: only here has a calendar a name that nobody knows.
const CALENDAR_OFFERED: Bug = {
  name: "calendarOffered",
  what: "a deleted calendar is offered back, and it can never come back",
  research: [],
  patches: [
    [
      "src/sync/engine/earlierOffers.ts",
      "  if (texts.length === 0) return []\n",
      "",
    ],
  ],
}

it(`a script finds ${CALENDAR_OFFERED.name}: ${CALENDAR_OFFERED.what}`, async () => {
  const { plugin, check } = plant(CALENDAR_OFFERED)
  const broken = loadToday([plugin])
  await broken
  check()
  const failures: string[] = []
  for (const one of calendarCases) {
    const getOldApp = () => broken
    const { failure } = await runCase(one, { ...versions, getOldApp })
    if (failure?.name === "Violation") failures.push(one.name)
  }
  expect(failures).toEqual([
    "invented: a value of a calendar waits, and the calendar is deleted",
  ])
})
