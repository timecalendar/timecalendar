import { dateOfSeries, repeat } from "modules/sync/kinds/repeat-checks"
import { readClientCoreJson, requireClientCore } from "test-utils/client-core"

type Example = {
  name: string
  value: unknown
  understood: boolean
  /** Only where an account does not answer as a device: a zone nobody knows. */
  accepted?: boolean
}

const { rule, rules } = readClientCoreJson<{ rule: object; rules: Example[] }>(
  "examples/repeats.json",
)
const { readRepeat } = requireClientCore<{
  readRepeat: (value: unknown, clock: () => object) => object | null
}>("src/events/index.ts")
const { isDateOf } = requireClientCore<{
  isDateOf: (value: unknown) => boolean
}>("test/sync/dateParts.ts")

/** What a device reads when it knows every zone. */
const isRead = (value: unknown) => readRepeat(value, () => ({})) !== null
const isTaken = (value: unknown) => repeat(value).reason === undefined

const REFUSED = { reason: "invalid" }

type Named<T> = readonly (readonly [name: string, one: T])[]

/**
 * By name: one test for each would open the database a hundred times. Each reads a copy,
 * or a value changed in its place would be compared with itself.
 */
const byName = <T>(examples: Named<T>, read: (one: T) => unknown) =>
  Object.fromEntries(
    examples.map(([name, one]) => [name, read(structuredClone(one))]),
  )

describe("the rule of a series", () => {
  it("is taken or refused as in the examples of client-core", () => {
    const examples = rules.map((example) => [example.name, example] as const)
    expect(examples.length).toBeGreaterThan(100)
    // The very value, or nothing: a rule without one of its parts is another rule.
    expect(byName(examples, ({ value }) => repeat(value))).toEqual(
      byName(examples, ({ value, understood, accepted }) =>
        (accepted ?? understood) ? { value } : REFUSED,
      ),
    )
  })

  it("takes a zone that this machine may not know", () => {
    for (const zone of ["US/Eastern", "Europe/Atlantis", "Etc/GMT+12", "UTC"])
      expect(repeat({ ...rule, zone })).toEqual({ value: { ...rule, zone } })
  })

  it("is refused with a part of a newer version", () => {
    expect(isTaken(rule)).toBe(true)
    expect(repeat({ ...rule, except: ["2026-10-22"] })).toEqual(REFUSED)
    expect(repeat({ ...rule, except: null })).toEqual(REFUSED)
    // As many parts as a rule, and one is another.
    const { zone, ...others } = rule as Record<string, unknown>
    expect(repeat({ ...others, place: zone })).toEqual(REFUSED)
  })

  // Never in JSON, but `readRepeat` is asked the same.
  it("is only made of parts of its own", () => {
    const parts: Record<string, unknown> = { ...rule, until: null }
    const { until, ...others } = parts
    const inherited: object = Object.assign(
      Object.create({ until }) as object,
      others,
      { more: 1 },
    )
    const week = [1, 4]
    week.length = 3
    const wrong: Named<unknown> = [
      ["an end that is undefined", { ...parts, until: undefined }],
      ["an end that is inherited", inherited],
      ["a hole in its week", { ...parts, weekdays: week }],
    ]
    expect(isTaken(parts)).toBe(true)
    expect(byName(wrong, isTaken)).toEqual(byName(wrong, () => false))
    expect(byName(wrong, isRead)).toEqual(byName(wrong, () => false))
  })

  // Every part is drawn alone among good and wrong values, so that each limit meets the
  // others: the examples only change one part of a good rule.
  it("is refused exactly when a device cannot read it", () => {
    const days = [
      "1000-01-01",
      "1000-01-02",
      "2024-02-29",
      "2026-02-29",
      "2026-10-15",
      "2026-10-16",
      "2026-10-18",
      "2199-12-31",
      "2200-01-01",
      "9999-12-31",
      "0999-12-31",
      "2026-1-1",
      "2026-10-15T00:00:00Z",
    ]
    const parts: Record<string, readonly unknown[]> = {
      from: [...days, null, 20261015],
      shift: [
        0,
        0,
        0,
        1,
        -1,
        7,
        2_913_000,
        -2_913_000,
        2 ** 53,
        0.5,
        null,
        "0",
      ],
      every: [1, 1, 2, 99, 100, 0, -1, 1.5, "1", null],
      unit: ["week", "week", "week", "day", "month", "year", "hour", null],
      weekdays: [
        null,
        null,
        [4, 5],
        [1, 4],
        [5, 6, 7],
        [1, 2, 3, 4, 5, 6, 7],
        [4],
        [5, 4],
        [4, 4],
        [0, 4],
        [4, 8],
        ["4", "5"],
        [],
        "4,5",
        { 0: 4, 1: 5, length: 2 },
      ],
      until: [...days, null, null, null, 0],
      zone: [
        "Europe/Paris",
        "Europe/Paris",
        "Europe/Paris",
        "US/Eastern",
        "+02:00",
        "europe/paris",
        "europe/Paris",
        "",
        null,
      ],
    }
    // The same draws each time, so that a failure comes back.
    let seed = 1
    const oneOf = (values: readonly unknown[]) => {
      seed = (seed * 48_271) % 2_147_483_647
      return values[seed % values.length]
    }
    const different: object[] = []
    let taken = 0
    for (let drawn = 0; drawn < 60_000; drawn += 1) {
      const value = Object.fromEntries(
        Object.entries(parts).map(([name, values]) => [
          name,
          // Mostly a good value, or nearly every rule would be refused.
          oneOf([values[0], values[0], values[1], oneOf(values)]),
        ]),
      )
      if (drawn % 3 === 0) value.from = oneOf(days.slice(4, 7))
      if (isTaken(value) !== isRead(value)) different.push(value)
      if (isTaken(value)) taken += 1
    }
    expect(different).toEqual([])
    // A test that only refuses proves nothing.
    expect(taken).toBeGreaterThan(5000)
    expect(taken).toBeLessThan(55_000)
  })
})

describe("the name of a date", () => {
  const name = { event: "e1", day: "2026-10-22" }

  const good: Named<unknown> = [
    ["a day of a series", name],
    ["the longest id", { ...name, event: "é".repeat(256) }],
    // An id is kept as it came: another form of it would be another event.
    ["an id with an accent of its own", { ...name, event: "e\u0301" }],
    ["an id with spaces around it", { ...name, event: " e1 " }],
    ["the first day", { ...name, day: "1000-01-01" }],
    ["the last day", { ...name, day: "9999-12-31" }],
    ["29 February", { ...name, day: "2028-02-29" }],
  ]

  it("is stored as it came", () => {
    expect(byName(good, dateOfSeries)).toEqual(
      byName(good, (value) => ({ value })),
    )
    expect(byName(good, isDateOf)).toEqual(byName(good, () => true))
  })

  const wrong: Named<unknown> = [
    ["nothing", null],
    ["a text", "e1 2026-10-22"],
    ["a list", ["e1", "2026-10-22"]],
    ["no event", { day: name.day }],
    ["no day", { event: name.event }],
    ["a part of a newer version", { ...name, hour: 8 }],
    ["a part of a newer version that is empty", { ...name, hour: null }],
    ["another part instead of the day", { event: "e1", date: "2026-10-22" }],
    ["an empty id", { ...name, event: "" }],
    ["an id too long", { ...name, event: "é".repeat(257) }],
    ["an id that Postgres refuses", { ...name, event: "e\0" }],
    ["an id with half an emoji", { ...name, event: "e\ud83d" }],
    ["an event that is a number", { ...name, event: 1 }],
    ["30 February", { ...name, day: "2027-02-30" }],
    ["29 February of a year without one", { ...name, day: "2027-02-29" }],
    ["an instant", { ...name, day: "2026-10-22T08:00:00Z" }],
    ["a year of three digits", { ...name, day: "0999-10-22" }],
    ["a day that is a number", { ...name, day: 20261022 }],
    ["a day with a line break", { ...name, day: "2026-10-22\n" }],
  ]

  it("is refused in any other form", () => {
    expect(byName(wrong, dateOfSeries)).toEqual(byName(wrong, () => REFUSED))
    expect(byName(wrong, isDateOf)).toEqual(byName(wrong, () => false))
  })
})
