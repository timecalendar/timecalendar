import {
  classifyChangedItem,
  describeChangedItem,
  isSameDayTimeChange,
} from "./describe-change"

const event = (overrides: Partial<ReturnType<typeof baseEvent>> = {}) => ({
  ...baseEvent(),
  ...overrides,
})

function baseEvent() {
  return {
    uid: "event",
    title: "Algorithms",
    startsAt: "2026-08-30T10:00:00.000Z",
    endsAt: "2026-08-30T11:00:00.000Z",
    location: "A1" as string | null,
  }
}

describe("describeChangedItem", () => {
  it("lists only a location change", () => {
    expect(describeChangedItem(event(), event({ location: "B2" }))).toEqual([
      { field: "location", from: "A1", to: "B2" },
    ])
  })

  it("ignores whitespace-only location differences and trims rooms", () => {
    expect(
      describeChangedItem(event({ location: "  " }), event({ location: null })),
    ).toEqual([])
    expect(
      describeChangedItem(
        event({ location: " A1 " }),
        event({ location: " B2 " }),
      ),
    ).toEqual([{ field: "location", from: "A1", to: "B2" }])
  })

  it("lists only a time change", () => {
    const result = describeChangedItem(
      event(),
      event({ startsAt: "2026-08-30T12:00:00.000Z" }),
      (start, end) => `${start.getUTCHours()}-${end.getUTCHours()}`,
    )
    expect(result).toEqual([{ field: "time", from: "10-11", to: "12-11" }])
  })

  it("lists a title change", () => {
    expect(describeChangedItem(event(), event({ title: "Databases" }))).toEqual(
      [{ field: "title", from: "Algorithms", to: "Databases" }],
    )
  })

  it("returns no differences for identical versions", () => {
    expect(describeChangedItem(event(), event())).toEqual([])
  })

  it("treats null and a location value as different", () => {
    expect(
      describeChangedItem(event({ location: null }), event({ location: "A1" })),
    ).toEqual([{ field: "location", from: "", to: "A1" }])
  })

  it("drops an unparseable time difference", () => {
    expect(
      describeChangedItem(event(), event({ startsAt: "not-a-date" })),
    ).toEqual([])
  })
})

describe("classifyChangedItem", () => {
  it("distinguishes single-field, added/removed location, and combined updates", () => {
    expect(classifyChangedItem([])).toBe("changed")
    expect(
      classifyChangedItem([{ field: "location", from: "A1", to: "B2" }]),
    ).toBe("location")
    expect(
      classifyChangedItem([{ field: "location", from: "", to: "B2" }]),
    ).toBe("locationAdded")
    expect(
      classifyChangedItem([{ field: "location", from: "A1", to: "" }]),
    ).toBe("locationRemoved")
    expect(
      classifyChangedItem([{ field: "time", from: "10:00", to: "14:00" }]),
    ).toBe("time")
    expect(
      classifyChangedItem([{ field: "title", from: "Old", to: "New" }]),
    ).toBe("title")
    expect(
      classifyChangedItem([
        { field: "time", from: "10:00", to: "14:00" },
        { field: "location", from: "A1", to: "B2" },
      ]),
    ).toBe("timeAndLocation")
    expect(
      classifyChangedItem([
        { field: "time", from: "10:00", to: "14:00" },
        { field: "title", from: "Old", to: "New" },
      ]),
    ).toBe("titleAndTime")
    expect(
      classifyChangedItem([
        { field: "location", from: "A1", to: "B2" },
        { field: "title", from: "Old", to: "New" },
      ]),
    ).toBe("titleAndLocation")
    expect(
      classifyChangedItem([
        { field: "time", from: "10:00", to: "14:00" },
        { field: "location", from: "A1", to: "B2" },
        { field: "title", from: "Old", to: "New" },
      ]),
    ).toBe("multiple")
  })
})

describe("isSameDayTimeChange", () => {
  it("checks same civil day in display zone", () => {
    const prev = event()
    const sameDay = event({
      startsAt: "2026-08-30T14:00:00.000Z",
      endsAt: "2026-08-30T16:00:00.000Z",
    })
    const crossDay = event({
      startsAt: "2026-08-31T14:00:00.000Z",
      endsAt: "2026-08-31T16:00:00.000Z",
    })
    expect(isSameDayTimeChange(prev, sameDay, "UTC")).toBe(true)
    expect(isSameDayTimeChange(prev, crossDay, "UTC")).toBe(false)
    expect(
      isSameDayTimeChange(prev, event({ startsAt: "invalid" }), "UTC"),
    ).toBe(false)
  })
})
