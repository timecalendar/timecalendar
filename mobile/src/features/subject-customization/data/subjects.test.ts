import { buildSubjectList, filterSubjects } from "./subjects"
import type { SubjectOverride } from "./types"

function override(partial: Partial<SubjectOverride>): SubjectOverride {
  return {
    normalizedKey: "k",
    rawTitle: "K",
    customTitle: undefined,
    customColor: undefined,
    emoji: undefined,
    note: undefined,
    updatedAt: new Date("2026-12-11T08:00:00.000Z"),
    ...partial,
  }
}

describe("buildSubjectList", () => {
  it("folds spellings by key, keeping the most frequent title and color", () => {
    const [entry, ...rest] = buildSubjectList(
      [
        { title: "INF3042 ", color: "#111111", occurrences: 1 },
        { title: "INF3042", color: "#222222", occurrences: 5 },
        { title: "inf3042", color: "#222222", occurrences: 2 },
      ],
      [],
    )
    expect(rest).toEqual([])
    expect(entry).toEqual({
      key: "inf3042",
      rawTitle: "INF3042",
      feedColor: "#222222",
      occurrences: 8,
      override: undefined,
      title: "INF3042",
      color: "#222222",
      emoji: undefined,
      note: undefined,
      customized: false,
    })
  })

  // GROUP BY output order is not a contract: on a tie, the shown spelling and
  // color must not flip between two reads of the same feed.
  it("breaks a spelling or color tie the same way whatever the row order", () => {
    const rows = [
      { title: "inf3042", color: "#222222", occurrences: 2 },
      { title: "INF3042", color: "#111111", occurrences: 2 },
    ]
    const forward = buildSubjectList(rows, [])
    expect(buildSubjectList([...rows].reverse(), [])).toEqual(forward)
    expect(forward[0]).toMatchObject({
      rawTitle: "INF3042",
      feedColor: "#111111",
    })
  })

  it("pins customized subjects first, then sorts by effective name", () => {
    const list = buildSubjectList(
      [
        { title: "ZOO2", color: "#111111", occurrences: 1 },
        { title: "ALG10", color: "#111111", occurrences: 1 },
        { title: "ALG9", color: "#111111", occurrences: 1 },
        { title: "MAT101", color: "#111111", occurrences: 1 },
        { title: "   ", color: "#111111", occurrences: 3 },
      ],
      [
        override({
          normalizedKey: "zoo2",
          rawTitle: "ZOO2",
          customTitle: "Biologie",
          customColor: "#2E7D32",
          emoji: "🔬",
          note: "Labo",
        }),
        override({ normalizedKey: "mat101", rawTitle: "MAT101", note: "n" }),
      ],
    )
    expect(list.map((e) => [e.title, e.customized])).toEqual([
      ["Biologie", true],
      ["MAT101", true],
      ["ALG9", false],
      ["ALG10", false],
    ])
    expect(list[0]).toMatchObject({
      color: "#2E7D32",
      emoji: "🔬",
      note: "Labo",
      feedColor: "#111111",
    })
  })

  it("lists an override whose course is no longer synced", () => {
    expect(
      buildSubjectList(
        [],
        [override({ normalizedKey: "old", rawTitle: "OLD", emoji: "📚" })],
      ),
    ).toEqual([
      expect.objectContaining({
        key: "old",
        rawTitle: "OLD",
        title: "OLD",
        feedColor: undefined,
        color: undefined,
        occurrences: 0,
        customized: true,
      }),
    ])
  })
})

describe("filterSubjects", () => {
  const list = buildSubjectList(
    [
      { title: "INF3042_GR2", color: "#111111", occurrences: 1 },
      { title: "MAT101", color: "#111111", occurrences: 1 },
    ],
    [
      override({
        normalizedKey: "inf3042_gr2",
        rawTitle: "INF3042_GR2",
        customTitle: "Modélisation",
        note: "Bâtiment Nautibus",
      }),
    ],
  )

  it("matches name, feed code and note, ignoring case and accents", () => {
    expect(filterSubjects(list, "modelisation").map((e) => e.key)).toEqual([
      "inf3042_gr2",
    ])
    expect(filterSubjects(list, "inf3042").map((e) => e.key)).toEqual([
      "inf3042_gr2",
    ])
    expect(filterSubjects(list, "BATIMENT").map((e) => e.key)).toEqual([
      "inf3042_gr2",
    ])
    expect(filterSubjects(list, "mat").map((e) => e.key)).toEqual(["mat101"])
    // A decomposed accent in the query folds like a composed one.
    expect(
      filterSubjects(list, "Mode\u0301lisation").map((e) => e.key),
    ).toEqual(["inf3042_gr2"])
  })

  it("returns everything for a blank query and nothing for a miss", () => {
    expect(filterSubjects(list, "  ")).toHaveLength(2)
    expect(filterSubjects(list, "physique")).toEqual([])
  })

  it("returns consistent results across repeated searches on the same and copied lists", () => {
    const first = filterSubjects(list, "model")
    const second = filterSubjects(list, "model")
    const third = filterSubjects([...list], "nautibus")
    expect(first.map((e) => e.key)).toEqual(["inf3042_gr2"])
    expect(second.map((e) => e.key)).toEqual(["inf3042_gr2"])
    expect(third.map((e) => e.key)).toEqual(["inf3042_gr2"])
  })
})
