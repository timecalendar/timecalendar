import { readdirSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { BLIND_SPOTS } from "./blindSpotCases"
import { BOTH_TEXTS_SPOTS } from "./bothTextsCases"
import { findBug, getOrders, NEW_BUGS, RESEARCH_BUGS } from "./bugs"
import { getBugsOf, PARTS } from "./playBugs"
import { TYPED_BETWEEN, WRONG_ORDER } from "./joiningCases"
import { SHOWN_TASK_SPOTS } from "./shownTaskCases"
import { WITH_EVENT_SPOTS } from "./withEventCases"
import { MOVED_LINE_SPOTS } from "./movedTaskCases"
import { runCase } from "./runCase"
import { ACCEPTED_LOSS_SPOTS } from "./acceptedLossCases"
import { SEED_SPOTS } from "./seedCases"
import { LATE_SEED_SPOTS } from "./lateSeedCases"
import { LATER_SEED_SPOTS } from "./laterSeedCases"
import { RESTORED_SEED_SPOTS } from "./restoredSeedCases"
import { COPIED_PHONE_SPOTS } from "./copiedPhoneCases"
import { DELETED_TEXT_SPOTS } from "./deletedTextCases"
import { EXCUSE_SPOTS } from "./excuseCases"
import { FREED_DAY_SPOTS } from "./freedDayCases"
import { NEVER_SET_SPOTS } from "./neverSetCases"
import { SERIES_SPOTS } from "./seriesCases"
import { SERIES_FAMILY_SPOTS } from "./seriesFamilyCases"
import { SERIES_REPAIR_SPOTS } from "./seriesRepairCases"
import { SERIES_SEED_SPOTS } from "./seriesSeedCases"

describe("the bugs planted in the engine and in the model", () => {
  it("are the 54 of the research, and those of newer rules", () => {
    const names = RESEARCH_BUGS.flatMap(({ research }) => research)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toHaveLength(54)
  })

  it("do not hide behind two backups restored in the wrong order", async () => {
    const bug = RESEARCH_BUGS.find(({ name }) => name === "noRepair")
    if (!bug) throw new Error("No such bug")
    const found = await findBug(bug, { isAll: true })
    const scripts = WRONG_ORDER.map(({ name }) => name).filter(
      (name) => name !== TYPED_BETWEEN,
    )
    expect(scripts).toHaveLength(4)
    expect(found).toEqual(expect.arrayContaining(scripts))
  }, 60_000)

  // Another script may find the same bug: this one must find it too.
  const spots = [
    ...ACCEPTED_LOSS_SPOTS,
    ...BLIND_SPOTS,
    ...BOTH_TEXTS_SPOTS,
    ...COPIED_PHONE_SPOTS,
    ...DELETED_TEXT_SPOTS,
    ...SEED_SPOTS,
    ...LATER_SEED_SPOTS,
    ...LATE_SEED_SPOTS,
    ...RESTORED_SEED_SPOTS,
    ...EXCUSE_SPOTS,
    ...FREED_DAY_SPOTS,
    ...WITH_EVENT_SPOTS,
    ...SHOWN_TASK_SPOTS,
    ...MOVED_LINE_SPOTS,
    ...NEVER_SET_SPOTS,
    ...SERIES_SPOTS,
    ...SERIES_FAMILY_SPOTS,
    ...SERIES_REPAIR_SPOTS,
    ...SERIES_SEED_SPOTS,
  ]
  it.each(spots)("$one.name: finds $bug", async (spot) => {
    const planted = [...RESEARCH_BUGS, ...NEW_BUGS].find(
      ({ name }) => name === spot.bug,
    )
    if (!planted) throw new Error(`No bug ${spot.bug}`)
    const only = [spot.one.name]
    expect(await findBug(planted, { only })).toEqual(only)
    // What they show is the bug, not the order.
    for (const order of getOrders(planted))
      expect((await runCase(spot.one, { order })).failure).toBeNull()
  })

  it("are all played, each by one of the files beside this one", () => {
    const files = readdirSync(import.meta.dirname)
    const played = PARTS.flatMap((part) => {
      expect(files).toContain(`bugs${part}.test.ts`)
      return getBugsOf(part)
    })
    expect(new Set(played)).toEqual(new Set([...RESEARCH_BUGS, ...NEW_BUGS]))
    expect(played).toHaveLength(RESEARCH_BUGS.length + NEW_BUGS.length)
  })
})
