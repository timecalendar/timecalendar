import {
  filterByDaysAhead,
  mergeCalendarChanges,
  SerializedCalendarChange,
} from "modules/notification-pipeline/models/merge-calendar-changes"

const event = (uid: string, startsAt: string) => ({
  uid,
  title: `Event ${uid}`,
  location: null,
  startsAt,
  endsAt: startsAt,
})

const emptyChange: SerializedCalendarChange = {
  oldItems: [],
  newItems: [],
  changedItems: [],
}

describe("mergeCalendarChanges", () => {
  it("flattens new/cancelled/edited items with revived dates", () => {
    const merged = mergeCalendarChanges([
      {
        newItems: [event("a", "2026-08-10T08:00:00.000Z")],
        oldItems: [event("b", "2026-08-11T08:00:00.000Z")],
        changedItems: [
          [
            event("c", "2026-08-12T08:00:00.000Z"),
            event("c", "2026-08-12T09:00:00.000Z"),
          ],
        ],
      },
    ])

    expect(merged).toHaveLength(3)
    const byUid = Object.fromEntries(merged.map((m) => [m.event.uid, m]))
    expect(byUid.a.type).toBe("new")
    expect(byUid.b.type).toBe("cancel")
    expect(byUid.c.type).toBe("edit")
    expect(byUid.c.event.startsAt).toEqual(new Date("2026-08-12T09:00:00.000Z"))
  })

  describe("over several refreshes", () => {
    type Class = ReturnType<typeof event>
    const at = (uid: string, hour: string, title = "Lab"): Class => ({
      ...event(uid, `2026-08-10T${hour}:00:00.000Z`),
      title,
    })
    const added = (...newItems: Class[]) => ({ ...emptyChange, newItems })
    const removed = (...oldItems: Class[]) => ({ ...emptyChange, oldItems })
    const moved = (before: Class, after: Class) => ({
      ...emptyChange,
      changedItems: [[before, after]] as [Class, Class][],
    })
    const item = (type: "new" | "cancel" | "edit", { uid, ...of }: Class) => ({
      type,
      event: {
        ...of,
        uid,
        startsAt: new Date(of.startsAt),
        endsAt: new Date(of.endsAt),
      },
    })

    it("tells both when a cancelled class gives its id to another class", () => {
      const lab = at("a", "09")
      const maths = at("a", "15", "Maths")

      expect(mergeCalendarChanges([removed(lab), added(maths)])).toEqual([
        item("cancel", lab),
        item("new", maths),
      ])
    })

    it("tells both when a class moves and its id then goes to another class", () => {
      expect(
        mergeCalendarChanges([
          moved(at("a", "09"), at("a", "10")),
          moved(at("a", "15", "Maths"), at("a", "16", "Maths")),
        ]),
      ).toEqual([
        item("edit", at("a", "10")),
        item("edit", at("a", "16", "Maths")),
      ])
    })

    it("tells only the last place of a class that moves twice", () => {
      expect(
        mergeCalendarChanges([
          moved(at("a", "09"), at("a", "10")),
          moved(at("a", "10"), at("a", "11")),
        ]),
      ).toEqual([item("edit", at("a", "11"))])
    })

    it("follows a class that gets a new id between two moves", () => {
      expect(
        mergeCalendarChanges([
          moved(at("a", "09"), at("a", "10")),
          moved(at("b", "10"), at("b", "09")),
        ]),
      ).toEqual([])
    })

    it("tells nothing when a class moves and comes back", () => {
      const steps = [
        moved(at("a", "09"), at("a", "10")),
        moved(at("a", "10"), at("a", "09")),
      ]

      expect(mergeCalendarChanges(steps)).toEqual([])
      expect(
        mergeCalendarChanges([...steps, moved(at("a", "09"), at("a", "14"))]),
      ).toEqual([item("edit", at("a", "14"))])
    })

    it("tells nothing when a class is added, then removed", () => {
      expect(
        mergeCalendarChanges([added(at("a", "09")), removed(at("a", "09"))]),
      ).toEqual([])
    })

    it("tells the last place of a class added, then moved", () => {
      expect(
        mergeCalendarChanges([
          added(at("a", "09")),
          moved(at("a", "09"), at("a", "10")),
        ]),
      ).toEqual([item("new", at("a", "10"))])
    })

    it("tells nothing when a removed class returns, also with a new id", () => {
      for (const uid of ["a", "b"]) {
        expect(
          mergeCalendarChanges([removed(at("a", "09")), added(at(uid, "09"))]),
        ).toEqual([])
      }
    })

    it("tells the cancellation of the class that the student knew", () => {
      const gone = [moved(at("a", "09"), at("a", "10")), removed(at("a", "10"))]

      expect(mergeCalendarChanges(gone)).toEqual([
        item("cancel", at("a", "09")),
      ])
      expect(mergeCalendarChanges([...gone, added(at("a", "10"))])).toEqual([
        item("edit", at("a", "10")),
      ])
      expect(mergeCalendarChanges([...gone, added(at("a", "09"))])).toEqual([])
    })

    it("follows each of two identical classes by its id", () => {
      expect(
        mergeCalendarChanges([
          added(at("a", "10"), at("b", "10")),
          {
            ...moved(at("b", "10"), at("b", "14")),
            oldItems: [at("a", "10")],
          },
        ]),
      ).toEqual([item("new", at("b", "14"))])
    })

    it("does not join two changes of one refresh", () => {
      const changes: SerializedCalendarChange = {
        ...emptyChange,
        changedItems: [
          [at("a", "09"), at("a", "10")],
          [at("b", "10"), at("b", "11")],
        ],
      }

      expect(mergeCalendarChanges([changes])).toEqual([
        item("edit", at("a", "10")),
        item("edit", at("b", "11")),
      ])
    })
  })
})

describe("filterByDaysAhead", () => {
  const now = new Date("2026-08-07T12:00:00.000Z")

  const itemAt = (startsAt: string) =>
    mergeCalendarChanges([{ ...emptyChange, newItems: [event("x", startsAt)] }])

  it("keeps events starting inside the window", () => {
    const items = itemAt("2026-08-13T12:00:00.000Z")
    expect(filterByDaysAhead(items, 7, now)).toHaveLength(1)
  })

  it("keeps an event starting exactly at the horizon", () => {
    const items = itemAt("2026-08-14T12:00:00.000Z")
    expect(filterByDaysAhead(items, 7, now)).toHaveLength(1)
  })

  it("drops events starting beyond the horizon", () => {
    const items = itemAt("2026-08-14T12:00:00.001Z")
    expect(filterByDaysAhead(items, 7, now)).toHaveLength(0)
  })
})
