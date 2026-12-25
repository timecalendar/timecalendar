import { describe, expect, it } from "vitest"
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

  // `pnpm simulate --bugs all` prints every script that finds each of them.
  it.each([...RESEARCH_BUGS, ...NEW_BUGS])(
    "a script finds $name: $what",
    async (bug) => {
      expect(await findBug(bug)).toHaveLength(1)
    },
    60_000,
  )
})
