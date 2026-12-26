import { describe, expect, it } from "vitest"
import { add, note, sync, type } from "./cases"
import { noteDiffers, notesOf } from "./notKeptCases"
import { runScript } from "./world"

// The app is killed at each moment of a joining that erases a value which no copy
// holds. `joining.ts` checks that the sheet showed it, or that nothing changed.
describe("a value that no copy will hold, and the app is killed", () => {
  const under = { a: "all", actions: [type(1, "LEA 2", note)] } as const
  it.each([
    { name: "[Add]", answer: {}, joined: "TOM", left: "LEA" },
    {
      name: "[Do not add]",
      answer: { choice: "doNotAdd" },
      joined: "TOM",
      left: "LEA",
    },
    {
      name: "[Add], and it changed under the sheet",
      answer: { under },
      joined: "TOM",
      left: "LEA 2",
    },
  ] as const)("$name", async ({ answer, joined, left }) => {
    const found = new Map<unknown, number>()
    let after = 0
    for (let isKilled = true; isKilled; after += 1) {
      isKilled = false
      const script = noteDiffers({
        before: [add(1, 1), { a: "kill", d: 1, after }],
        answer,
        after: [sync(1)],
      })
      const { failure, end } = await runScript(script, {
        trace: (line) => {
          isKilled ||= line.includes("is killed")
        },
      })
      expect(failure, `killed after ${after} steps`).toBeNull()
      const [text] = (end && notesOf(end, 1)) ?? []
      found.set(text, (found.get(text) ?? 0) + 1)
    }
    expect(after).toBeGreaterThan(20)
    expect(found.get(joined)).toBeGreaterThan(1)
    expect(found.get(left)).toBeGreaterThan(1)
  })
})
