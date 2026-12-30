import type { ActivityLog } from "@/features/activity/data"

import { buildActivitySections, filterActivitySections } from "./activity-items"

const event = (uid: string) => ({
  uid,
  title: uid,
  startsAt: "2026-08-30T10:00:00.000Z",
  endsAt: "2026-08-30T11:00:00.000Z",
  location: null,
})

const log = (
  id: string,
  createdAt: string,
  change: ActivityLog["change"],
): ActivityLog => ({
  id,
  calendarId: "cal",
  calendarName: "Calendar",
  change,
  createdAt: new Date(createdAt),
  updatedAt: new Date(createdAt),
})

describe("buildActivitySections", () => {
  it("orders groups newest first and children new, changed, cancelled", () => {
    const sections = buildActivitySections([
      log("older", "2026-08-29T10:00:00Z", {
        oldItems: [event("cancelled")],
        newItems: [event("new")],
        changedItems: [
          { previousItem: event("previous"), newItem: event("changed") },
        ],
      }),
      log("newer", "2026-08-30T10:00:00Z", {
        oldItems: [],
        newItems: [event("newest")],
        changedItems: [],
      }),
    ])
    expect(sections.map((section) => section.log.id)).toEqual([
      "newer",
      "older",
    ])
    expect(sections[1]?.data.map((item) => item.kind)).toEqual([
      "new",
      "changed",
      "cancelled",
    ])
  })

  it("maps newItems to new and oldItems to cancelled", () => {
    const [section] = buildActivitySections([
      log("log", "2026-08-30T10:00:00Z", {
        oldItems: [event("old")],
        newItems: [event("new")],
        changedItems: [],
      }),
    ])
    expect(section?.data[0]).toMatchObject({ kind: "new" })
    expect(section?.data[1]).toMatchObject({ kind: "cancelled" })
  })

  it("keeps equal-timestamp fragments in source traversal order", () => {
    const sourceId = "3f1d9a20-1f1e-4a5b-9c7d-8e2b6a4c1d05"
    const createdAt = "2026-08-30T10:00:00Z"
    const fragment = (id: string, uid: string) =>
      log(id, createdAt, {
        oldItems: [],
        newItems: [event(uid)],
        changedItems: [],
      })

    const sections = buildActivitySections([
      fragment("3f1d9a20-1f1e-4a5b-9c7d-8e2b6a4c1d04z1ffffffffffffd", "third"),
      fragment(sourceId, "first"),
      fragment("3f1d9a20-1f1e-4a5b-9c7d-8e2b6a4c1d04z1ffffffffffffe", "second"),
    ])

    expect(
      sections.flatMap((section) =>
        section.log.change.newItems.map(({ uid }) => uid),
      ),
    ).toEqual(["first", "second", "third"])
  })

  it("omits an all-empty change payload", () => {
    expect(
      buildActivitySections([
        log("empty", "2026-08-30T10:00:00Z", {
          oldItems: [],
          newItems: [],
          changedItems: [],
        }),
      ]),
    ).toEqual([])
  })

  it("keeps keys unique when two logs touch the same event", () => {
    const sections = buildActivitySections([
      log("one", "2026-08-30T10:00:00Z", {
        oldItems: [],
        newItems: [event("same")],
        changedItems: [],
      }),
      log("two", "2026-08-29T10:00:00Z", {
        oldItems: [],
        newItems: [event("same")],
        changedItems: [],
      }),
    ])
    const keys = sections.flatMap((section) =>
      section.data.map((item) => item.key),
    )
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe("filterActivitySections", () => {
  const sections = buildActivitySections([
    log("a", "2026-08-30T10:00:00Z", {
      newItems: [event("Algebra")],
      changedItems: [
        {
          previousItem: { ...event("Physics"), location: "Lab 1" },
          newItem: { ...event("Physics"), location: "Lab 2" },
        },
      ],
      oldItems: [],
    }),
    log("b", "2026-08-29T10:00:00Z", {
      newItems: [],
      changedItems: [],
      oldItems: [event("History")],
    }),
  ])

  it("keeps everything for the all filter and an empty query", () => {
    expect(filterActivitySections(sections, "all", "  ")).toEqual(sections)
  })

  it("keeps one kind and drops the groups it empties", () => {
    const cancelled = filterActivitySections(sections, "cancelled", "")
    expect(cancelled.map((section) => section.log.id)).toEqual(["b"])
    expect(cancelled[0]?.data.map((item) => item.kind)).toEqual(["cancelled"])
  })

  it("matches titles and old or new locations, case-insensitively", () => {
    const byTitle = filterActivitySections(sections, "all", "ALG")
    expect(
      byTitle.flatMap((section) => section.data.map((i) => i.key)),
    ).toEqual(["a:new:Algebra"])
    const byOldLocation = filterActivitySections(sections, "all", "lab 1")
    expect(byOldLocation[0]?.data.map((item) => item.kind)).toEqual(["changed"])
    expect(filterActivitySections(sections, "new", "physics")).toEqual([])
  })

  it("does not match across field boundaries and handles repeated queries consistently", () => {
    expect(filterActivitySections(sections, "all", "physics lab 1")).toEqual([])
    expect(filterActivitySections(sections, "all", "physics\0lab 1")).toEqual(
      [],
    )
    expect(
      filterActivitySections(sections, "all", "lab 2")[0]?.data.map(
        (i) => i.key,
      ),
    ).toEqual(["a:changed:Physics"])
    expect(
      filterActivitySections(sections, "all", "history")[0]?.data.map(
        (i) => i.key,
      ),
    ).toEqual(["b:cancelled:History"])
  })
})
