import { describe, expect, it } from "vitest"
import { type Kept, type Shown, whatToShow } from "./whatToShow"

const KEPT = {
  nothing: null,
  "an account that was joined": { person: "first", isJoined: true },
  "an account that was not": { person: "first", isJoined: false },
} satisfies Record<string, Kept | null>

const SIGNED_IN = {
  nobody: null,
  "its student": "first",
  "somebody else": "second",
}

type Row = [keyof typeof KEPT, keyof typeof SIGNED_IN, Shown]

describe("whatToShow", () => {
  it.each<Row>([
    ["nothing", "nobody", "local"],
    ["nothing", "somebody else", "new"],
    ["an account that was joined", "nobody", "kept"],
    ["an account that was joined", "its student", "kept"],
    ["an account that was joined", "somebody else", "question"],
    ["an account that was not", "nobody", "local"],
    ["an account that was not", "its student", "kept"],
    ["an account that was not", "somebody else", "new"],
  ])("keeps %s, signed in: %s: %s", (kept, signedIn, shown) => {
    expect(whatToShow(KEPT[kept], SIGNED_IN[signedIn])).toBe(shown)
  })
})
