import { isExamCalendarEvent } from "./exam-detection"

// The titles, types and marks themselves are in the shared table of examples
// (shared-rules.test.ts). This file covers what the phone's domain event adds.

describe("isExamCalendarEvent", () => {
  const event = (
    source: "synced" | "personal",
    title: string | undefined,
    tags: string[] = [],
  ) => ({ identity: { source, uid: "shared-uid" }, title, tags })

  it("reads the server type of a synced uid", () => {
    expect(
      isExamCalendarEvent(event("synced", "BDD"), new Set(["shared-uid"])),
    ).toBe(true)
  })

  it("never lends a synced uid's type to a personal event", () => {
    expect(
      isExamCalendarEvent(event("personal", "BDD"), new Set(["shared-uid"])),
    ).toBe(false)
  })

  it("still detects keywords without a type", () => {
    expect(isExamCalendarEvent(event("personal", "DS1"), new Set())).toBe(true)
    expect(isExamCalendarEvent(event("synced", undefined), new Set())).toBe(
      false,
    )
  })

  it("still detects an exam a subject override renamed", () => {
    expect(
      isExamCalendarEvent(
        {
          identity: { source: "synced", uid: "u1" },
          title: "Algorithmique",
          originalTitle: "Partiel INF3042",
          tags: [],
        },
        new Set(),
      ),
    ).toBe(true)
  })
})
