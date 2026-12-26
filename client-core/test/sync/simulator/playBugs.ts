import { expect, it } from "vitest"
import { findBug, NEW_BUGS, RESEARCH_BUGS } from "./bugs"

// Vitest plays the files side by side, and the tests of one file one by one. So the
// planted bugs are in several files: `bugs1.test.ts` and those that follow.

export const PARTS = [1, 2, 3, 4] as const
type Part = (typeof PARTS)[number]

export const getBugsOf = (part: Part) =>
  [...RESEARCH_BUGS, ...NEW_BUGS].filter(
    (_, index) => index % PARTS.length === part - 1,
  )

/** `pnpm simulate --bugs all` prints every script that finds each of them. */
export const playBugs = (part: Part) =>
  it.each(getBugsOf(part))(
    "a script finds $name: $what",
    async (bug) => {
      expect(await findBug(bug)).toHaveLength(1)
    },
    60_000,
  )
