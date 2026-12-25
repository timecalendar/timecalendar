import {
  buildSearchDocuments,
  NO_SEARCH_FILTERS,
  searchDocuments,
} from "@/features/search/data"
import i18n from "@/i18n"
import {
  checklistRow,
  sources,
  subjectOverrides,
  syncedRow,
} from "@/test-support/search-fixtures"
import { BASKET, inSeries } from "@/test-support/weekly-series"

import { joinHighlighted, resultRowModel } from "./result-row-model"

const NOW = new Date("2026-12-11T12:00:00.000Z")
const context = {
  t: i18n.t,
  locale: "en" as const,
  zone: "Europe/Paris",
  now: NOW,
  uses24HourClock: true,
}

function firstHit(query: string, input: Parameters<typeof sources>[0] = {}) {
  const results = searchDocuments(buildSearchDocuments(sources(input)), {
    query,
    filters: NO_SEARCH_FILTERS,
    now: NOW,
  })
  const hit = results.sections[0]?.hits[0]
  if (hit === undefined) throw new Error(`no hit for ${query}`)
  return hit
}

beforeAll(async () => {
  await i18n.changeLanguage("en")
})

describe("joinHighlighted", () => {
  it("joins parts and shifts each part's ranges", () => {
    expect(
      joinHighlighted([
        { text: "Amphi", ranges: [{ start: 0, end: 2 }] },
        { text: "Dupré", ranges: [{ start: 1, end: 3 }] },
      ]),
    ).toEqual({
      text: "Amphi, Dupré",
      ranges: [
        { start: 0, end: 2 },
        { start: 8, end: 10 },
      ],
    })
  })
})

describe("resultRowModel", () => {
  it("draws title, time, room, teachers and the relative day", () => {
    const model = resultRowModel(
      firstHit("dupre", {
        syncedRows: [
          syncedRow({
            startsAt: "2026-12-12T08:00:00.000Z",
            endsAt: "2026-12-12T10:00:00.000Z",
          }),
        ],
      }),
      context,
    )
    expect(model).toMatchObject({
      label: "Mathématiques",
      subtitle: "09:00 – 11:00",
      details: ["Amphi B12, Mme Dupré"],
      value: "Tomorrow",
      overline: undefined,
    })
    expect(model.highlights.details).toEqual([[{ start: 15, end: 20 }]])
  })

  it("says how an event repeats before its place, with nothing marked in it", () => {
    const model = resultRowModel(
      firstHit("gym", {
        personalRows: [{ ...BASKET, series: inSeries() }],
      }),
      context,
    )
    expect(model.details).toEqual(["Every Thursday until Dec 17, 2026", "Gym"])
    expect(model.highlights.details).toEqual([[], [{ start: 0, end: 3 }]])
  })

  it("marks exams, shows matched tags and the description excerpt", () => {
    const model = resultRowModel(
      firstHit("groupe", {
        syncedRows: [
          syncedRow({
            type: "exam",
            location: null,
            teachers: "[]",
            tags: '[{"name":"Groupe A","color":"#000000"}]',
            description: "Salle du groupe 3",
            allDay: true,
            startsAt: "2026-12-11T00:00:00.000Z",
            endsAt: "2026-12-12T00:00:00.000Z",
          }),
        ],
      }),
      context,
    )
    expect(model.overline).toEqual({ text: "Exam", tone: "informational" })
    expect(model.subtitle).toBe("All day")
    expect(model.value).toBe("Today")
    expect(model.details).toEqual(["Groupe A", "Salle du groupe 3"])
  })

  it("prefixes matched checklist items and re-bases their ranges", () => {
    const model = resultRowModel(
      firstHit("blouse", {
        syncedRows: [syncedRow()],
        checklistRows: [checklistRow({ content: "Blouse", isChecked: true })],
      }),
      context,
    )
    expect(model.details).toEqual(["Amphi B12, Mme Dupré", "Done: Blouse"])
    expect(model.highlights.details?.[1]).toEqual([{ start: 6, end: 12 }])
  })

  it("counts open tasks when no checklist item matched", () => {
    const model = resultRowModel(
      firstHit("math", {
        syncedRows: [syncedRow()],
        checklistRows: [
          checklistRow(),
          checklistRow({ content: "Calculatrice" }),
        ],
      }),
      context,
    )
    expect(model.details).toContain("2 tasks to do")
  })

  it("falls back to the untitled label without highlighting it", () => {
    const model = resultRowModel(
      firstHit("b12", { syncedRows: [syncedRow({ title: "  " })] }),
      context,
    )
    expect(model.label).toBe("(No title)")
    expect(model.highlights.label).toBeUndefined()
  })

  it("formats a further day as a short weekday", () => {
    const model = resultRowModel(
      firstHit("math", { syncedRows: [syncedRow()] }),
      context,
    )
    expect(model.value).toBe("Mon 14")
  })
})

describe("resultRowModel — decomposed accents", () => {
  const ACUTE = String.fromCodePoint(0x0301)
  const CEDILLA = String.fromCodePoint(0x0327)

  function titleSpans(title: string, query: string) {
    const model = resultRowModel(
      firstHit(query, { syncedRows: [syncedRow({ title })] }),
      context,
    )
    return (model.highlights.label ?? []).map((range) =>
      model.label.slice(range.start, range.end),
    )
  }

  it("keeps a decomposed é inside the highlight", () => {
    expect(titleSpans(`Cafe${ACUTE} litte${ACUTE}raire`, "cafe")).toEqual([
      `Cafe${ACUTE}`,
    ])
  })

  it("keeps a decomposed ç inside the highlight", () => {
    expect(titleSpans(`Franc${CEDILLA}ais e${ACUTE}crit`, "franc")).toEqual([
      `Franc${CEDILLA}`,
    ])
  })

  it("highlights a whole œ for an oe query", () => {
    expect(titleSpans("Œuvres complètes", "oeuvre")).toEqual(["Œuvre"])
  })
})

describe("resultRowModel — renamed subjects", () => {
  const input = {
    syncedRows: [syncedRow({ title: "INF3042_GR2_TD_S1", location: null })],
    subjects: subjectOverrides({
      rawTitle: "INF3042_GR2_TD_S1",
      customTitle: "Algorithmique",
      emoji: "💻",
      note: "Apporter le portable",
    }),
  }

  it("shows the matched feed code under the custom name", () => {
    const model = resultRowModel(firstHit("inf3042", input), context)
    expect(model.label).toBe("💻 Algorithmique")
    expect(model.details[0]).toBe("INF3042_GR2_TD_S1")
    expect(model.highlights.details?.[0]).toEqual([{ start: 0, end: 7 }])
  })

  it("highlights the custom name and hides the code when the name matched", () => {
    const model = resultRowModel(firstHit("algo", input), context)
    expect(model.highlights.label).toEqual([{ start: 3, end: 7 }])
    expect(model.details).not.toContain("INF3042_GR2_TD_S1")
  })

  it("shows the matched subject note", () => {
    const model = resultRowModel(firstHit("portable", input), context)
    expect(model.details).toContain("Apporter le portable")
  })
})
