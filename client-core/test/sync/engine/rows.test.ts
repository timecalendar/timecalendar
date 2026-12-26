import { describe, expect, it } from "vitest"
import { splitCreation } from "../../../src/sync/engine/rows"
import { row } from "./device"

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
})
