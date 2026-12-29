import { describe, expect, it } from "vitest"
import { KNOWN_ALARMS } from "./knownAlarms"
import { describeStory, findSmallestStory, type Story } from "./smallestStory"
import { runScript } from "./world"

const known = (seed: string) => {
  const found = KNOWN_ALARMS.find((one) => one.seed === `--seed ${seed}`)
  if (!found) throw new Error(`No known alarm has the seed ${seed}`)
  return found
}
const findIn = async (seed: string): Promise<Story> => {
  const story = await findSmallestStory(known(seed).script, runScript)
  if (!story) throw new Error(`Seed ${seed} gives no alarm`)
  return story
}
const [clock, restore, copy] = [
  "a changed clock",
  "a restore of the server",
  "a copied phone",
]

describe("the smallest story of an alarm", () => {
  // In each of these another rare thing hides the reason from the judge.
  it.each([
    ["515746838", [clock], "clock"],
    ["515583465", [clock], "clock"],
    ["515473139", [clock], "clock"],
    ["515543116", [restore], "restore"],
    ["515551932", [restore, restore], "restore"],
  ] as const)("%s needs %j, and the judge says %s", async (seed, rare, why) => {
    const story = await findIn(seed)
    expect(story.rare).toEqual(rare)
    expect(story.reasons).toEqual([why])
    expect(story.alarm).toBeNull()
    expect(story.script.actions.length).toBeLessThan(
      known(seed).script.actions.length,
    )
  })

  it("puts another phone in the place of a copy", async () => {
    const story = await findIn("520595475 --series")
    expect(story.rare).toEqual([restore])
    expect(story.script.devices).toBe(3)
  })

  it("does not take a change that left with its phone for the same loss", async () => {
    // Without the restore, the phone removes its data, and its student was told.
    const { reasons, rare } = await findIn("520595475 --series")
    expect(rare).not.toEqual([])
    expect(reasons).not.toContain("removed")
  })

  it("keeps the rare things that are needed", async () => {
    expect((await findIn("514581271")).rare).toEqual([clock, restore, copy])
  })

  it("counts a wait of exactly 30 days as a rare thing", async () => {
    const { rare } = await findIn("1008887334 --lines")
    expect(rare).toEqual(["more than 30 days"])
  })

  it("looks for the same alarm when no value is named", async () => {
    const story = await findIn("515528494")
    expect(story.loss).toBeNull()
    expect(story.rare).toEqual([restore])
    expect(story.alarm).toContain("JOIN: the sheet says")
  })

  it("says nothing of a script without an alarm", async () => {
    const { script } = known("1810586743")
    expect(await findSmallestStory(script, runScript)).toBeNull()
  })

  it("tells the story, its rare things and the reason", async () => {
    const lines = describeStory(await findIn("515583465")).split("\n")
    expect(lines).toContain("Rare things in it: 1: a changed clock")
    expect(lines.at(-1)).toMatch(
      /^What the judge says there: accepted, clock\. D02, 2:/u,
    )
  })

  it("says only what is wrong at the end of an alarm of the calendar", async () => {
    const [seed, restored] = ["910006000 --edits", "1: a restore of the server"]
    const lines = describeStory(await findIn(seed)).split("\n")
    expect(lines).toContain(`Rare things in it: ${restored}`)
    expect(lines.at(-1)).toMatch(/there: the alarm, .* has location "Place 3"/u)
  })
})
