import { describe, expect, it } from "vitest"
import { splitCreation } from "../../../src/sync/engine/rows"
import { iso, NOW, row } from "./device"

const BEHIND = { field: null, reason: "incomplete" } as const
const TOO_LONG = { field: "title", reason: "too_long" } as const

describe("splitCreation", () => {
  // As texts, "00.500Z" comes before "00Z".
  it.each([
    ["later", "2026-10-01T08:00:00.500Z", "2026-10-01T08:00:00Z", ["title"]],
    [
      "earlier",
      "2026-10-01T08:00:00Z",
      "2026-10-01T08:00:00.500Z",
      ["title", "new"],
    ],
  ])(
    "compares times and not texts: the edit is %s",
    (_, edit, created, ids) => {
      const title = row({ id: "title", at: edit })
      const creation = row({ id: "creation", action: "create", at: created })
      const rows = splitCreation([title, creation], creation, () => "new")
      expect(rows.map(({ id }) => id)).toEqual(ids)
    },
  )

  // The device wrote the title again by itself, so that row has no time.
  it.each([
    ["waits", {}, ["new", "since"]],
    ["was refused with it", { refused: [BEHIND] }, ["new", "since"]],
    ["was refused itself", { refused: [TOO_LONG] }, ["since"]],
    ["was accepted", { accepted: 42 }, ["since"]],
    ["was typed", { at: iso(NOW - 60_000) }, ["since"]],
  ] as const)(
    "keeps the time of a typed value, when a later row %s",
    (_, more, ids) => {
      const creation = row({ id: "creation", action: "create" })
      const since = row({ id: "since", at: null, ...more })
      const rows = splitCreation([creation, since], creation, () => "new")
      expect(rows.map(({ id }) => id)).toEqual(ids)
      if (ids.length > 1) expect(rows[0]?.at).toBe(creation.at)
    },
  )

  it("says nothing twice when the creation has no time either", () => {
    const creation = row({ id: "creation", action: "create", at: null })
    const since = row({ id: "since", at: null })
    expect(splitCreation([creation, since], creation, () => "new")).toEqual([
      since,
    ])
  })
})
