import { describe, expect, it } from "vitest"
import { findBug, NEW_BUGS, RESEARCH_BUGS } from "./bugs"

describe("the bugs planted in the engine and in the model", () => {
  it("are the 54 of the research, and those of newer rules", () => {
    const names = RESEARCH_BUGS.flatMap(({ research }) => research)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toHaveLength(54)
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
