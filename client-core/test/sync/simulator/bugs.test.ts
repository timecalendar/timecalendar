import { describe, expect, it } from "vitest"
import { BLIND_SPOTS } from "./blindSpotCases"
import { findBug, NEW_BUGS, RESEARCH_BUGS } from "./bugs"
import { TYPED_BETWEEN, WRONG_ORDER } from "./joiningCases"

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
  it.each(BLIND_SPOTS)("$one.name: finds $bug", async (spot) => {
    const planted = [...RESEARCH_BUGS, ...NEW_BUGS].find(
      ({ name }) => name === spot.bug,
    )
    if (!planted) throw new Error(`No bug ${spot.bug}`)
    const only = [spot.one.name]
    expect(await findBug(planted, { only })).toEqual(only)
  })

  // `pnpm simulate --bugs all` prints every script that finds each of them.
  it.each([...RESEARCH_BUGS, ...NEW_BUGS])(
    "a script finds $name: $what",
    async (bug) => {
      expect(await findBug(bug)).toHaveLength(1)
    },
    60_000,
  )
})
