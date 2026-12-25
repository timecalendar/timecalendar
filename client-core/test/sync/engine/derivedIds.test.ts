import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { getDerivedId } from "../../../src/sync/engine"

const EVENT = "3f2504e0-4f89-41d3-9a0c-0305e82c3301"
const CHANGE = "6ba7b810-9dad-41d1-80b4-00c04fd430c8"
const CALENDAR = "7d444840-9dc0-41d1-b245-5ffdce74fad2"

// Two versions of the app are in use at a time. When one of these ids changes, a
// student who restores an item on two devices gets it twice, and one who removed a
// date of a series sees it again.
const VECTORS = [
  {
    name: "an event restored",
    origin: ["restored", "personalEvent", EVENT],
    id: "30c3c11a-b10f-8050-b5b2-e6c830577da8",
  },
  {
    name: "a task restored",
    origin: ["restored", "task", EVENT],
    id: "8a82d2a8-61d8-894b-83bf-a991c54081f3",
  },
  {
    name: "an edit sent again for the calendar that stays",
    origin: ["moved", CHANGE, CALENDAR],
    id: "2d743e94-8cf7-88b5-a06d-38b4cb5fd475",
  },
  {
    name: "a text offered back before a newer one",
    origin: [
      "earlier",
      "personalEvent",
      EVENT,
      '[["title","Dentist"],["time",{"startsAt":1,"endsAt":2}]]',
    ],
    id: "d9fbb166-ced3-8b0b-a421-3833b3e97ef2",
  },
  {
    name: "the mark of a date",
    origin: ["dateMark", EVENT, "2026-10-22"],
    id: "01d47508-9e69-82e6-b459-634695be5464",
  },
  {
    name: "the event that replaces a date",
    origin: ["changedDate", EVENT, "2026-10-22"],
    id: "debdec97-ba7e-8592-84cd-42175b68200c",
  },
] as const

describe("getDerivedId", () => {
  it.each(VECTORS)("never changes: $name", ({ origin, id }) => {
    expect(getDerivedId(...origin)).toBe(id)
  })

  it.each(VECTORS)("starts the SHA-256 of its parts: $name", ({ origin }) => {
    const digest = createHash("sha256")
      .update(["timecalendar-sync", ...origin].join("\n"))
      .digest("hex")
    const digits = getDerivedId(...origin).replaceAll("-", "")
    expect(digits.slice(0, 12)).toBe(digest.slice(0, 12))
    expect(digits.slice(17)).toBe(digest.slice(17, 32))
  })

  it("gives a UUID that the server accepts as the id of a change", () => {
    for (const { origin } of VECTORS)
      expect(getDerivedId(...origin)).toMatch(
        /^[\da-f]{8}-[\da-f]{4}-8[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/u,
      )
  })
})
