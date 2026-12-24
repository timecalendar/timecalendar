import { describe, expect, it } from "vitest"
import type { WorkspaceEvent } from "../types"
import {
  createEventSearch,
  searchEvents,
  SEARCH_RESULT_LIMIT,
  upcomingEvents,
} from "./searchEvents"

const NOW = new Date("2026-12-11T12:00:00.000Z")

let counter = 0
function makeEvent(overrides: Partial<WorkspaceEvent> = {}): WorkspaceEvent {
  counter += 1
  const start = overrides.start ?? "2026-12-14T08:00:00.000Z"
  return {
    uid: `ev-${counter}`,
    key: `cal:ev-${counter}:${start}`,
    title: "Cours",
    start,
    end:
      overrides.end ?? new Date(Date.parse(start) + 90 * 60_000).toISOString(),
    allDay: false,
    type: "cm",
    color: "#3B82F6",
    location: null,
    description: null,
    teachers: [],
    tags: [],
    canceled: false,
    calendarId: "cal",
    calendarName: "L3 Informatique",
    calendarColor: "#E91E63",
    ...overrides,
  }
}

const algo = makeEvent({
  title: "Algorithmique avancée",
  location: "Amphi A",
  teachers: ["M. Durand"],
})
const bdd = makeEvent({
  title: "Bases de données",
  location: "Salle B204",
  teachers: ["Mme Leroy"],
  start: "2026-12-15T10:00:00.000Z",
})
const english = makeEvent({
  title: "Anglais",
  location: "Salle C12",
  teachers: ["Mrs. Smith"],
  tags: [{ name: "Groupe TD2", color: "#10B981" }],
  start: "2026-12-16T13:00:00.000Z",
})
const pastAlgo = makeEvent({
  title: "Algorithmique avancée",
  location: "Amphi A",
  teachers: ["M. Durand"],
  start: "2026-12-07T08:00:00.000Z",
})
const nextAlgo = makeEvent({
  title: "Algorithmique avancée",
  location: "Amphi A",
  teachers: ["M. Durand"],
  start: "2026-12-21T08:00:00.000Z",
})
const events = [pastAlgo, algo, bdd, english, nextAlgo]

const titles = (list: WorkspaceEvent[]) => list.map((event) => event.title)

describe("searchEvents", () => {
  it("matches titles fuzzily and without accents", () => {
    expect(titles(searchEvents(events, "algorithmique", NOW))).toEqual([
      "Algorithmique avancée",
      "Algorithmique avancée",
      "Algorithmique avancée",
    ])
    expect(titles(searchEvents(events, "avancee", NOW))[0]).toBe(
      "Algorithmique avancée",
    )
    expect(titles(searchEvents(events, "algoritmique", NOW))[0]).toBe(
      "Algorithmique avancée",
    )
  })

  it("matches rooms", () => {
    expect(searchEvents(events, "B204", NOW)).toEqual([bdd])
  })

  it("matches teachers", () => {
    expect(searchEvents(events, "leroy", NOW)).toEqual([bdd])
    expect(searchEvents(events, "smith", NOW)).toEqual([english])
  })

  it("matches tag names and calendar names", () => {
    expect(searchEvents(events, "TD2", NOW)).toEqual([english])
    const other = makeEvent({ title: "Sport", calendarName: "Option Rugby" })
    expect(searchEvents([...events, other], "rugby", NOW)).toEqual([other])
  })

  it("lists equally relevant occurrences upcoming first, then past", () => {
    expect(searchEvents(events, "algorithmique", NOW)).toEqual([
      algo,
      nextAlgo,
      pastAlgo,
    ])
  })

  it("keeps upcoming occurrences first when other fields nudge the scores", () => {
    // The past occurrence also matches in its description and room, so it
    // scores slightly better: it is still the same course, listed after.
    const past = makeEvent({
      title: "Algorithmique avancée",
      location: "Labo algo",
      description: "Algorithmes de tri",
      start: "2026-12-07T08:00:00.000Z",
    })
    const upcoming = makeEvent({
      title: "Algorithmique avancée",
      location: "Amphi A",
      start: "2026-12-14T08:00:00.000Z",
    })
    const later = makeEvent({
      title: "Algorithmique avancée",
      location: "Amphi B",
      start: "2026-12-18T08:00:00.000Z",
    })
    expect(searchEvents([past, later, upcoming], "algo", NOW)).toEqual([
      upcoming,
      later,
      past,
    ])
  })

  it("lists upcoming sessions of related courses before past ones", () => {
    const pastLecture = makeEvent({
      title: "Algorithmique avancée",
      start: "2026-12-10T08:00:00.000Z",
    })
    const nextTutorial = makeEvent({
      title: "Algorithmique · TD groupe A",
      start: "2026-12-15T10:00:00.000Z",
    })
    const nextLecture = makeEvent({
      title: "Algorithmique avancée",
      start: "2026-12-17T08:00:00.000Z",
    })
    // Upcoming sessions first, even of a less relevant course, then the past.
    expect(
      searchEvents([pastLecture, nextTutorial, nextLecture], "algo", NOW),
    ).toEqual([nextLecture, nextTutorial, pastLecture])
    // A precise query ranks the exact course first.
    expect(
      searchEvents(
        [pastLecture, nextTutorial, nextLecture],
        "algorithmique avancee",
        NOW,
      )[0],
    ).toBe(nextLecture)
  })

  it("returns nothing for an unrelated query", () => {
    expect(searchEvents(events, "zzqxw", NOW)).toEqual([])
  })

  it("returns the upcoming courses, soonest first, for an empty query", () => {
    expect(searchEvents(events, "", NOW)).toEqual([
      algo,
      bdd,
      english,
      nextAlgo,
    ])
    expect(searchEvents(events, "   ", NOW)).toEqual([
      algo,
      bdd,
      english,
      nextAlgo,
    ])
  })

  it("keeps an ongoing course among the upcoming ones", () => {
    const ongoing = makeEvent({
      title: "TP Réseaux",
      start: "2026-12-11T11:00:00.000Z",
      end: "2026-12-11T13:00:00.000Z",
    })
    expect(upcomingEvents([algo, ongoing], NOW)).toEqual([ongoing, algo])
  })

  it("handles no events at all", () => {
    expect(searchEvents([], "algo", NOW)).toEqual([])
    expect(searchEvents([], "", NOW)).toEqual([])
  })

  it(`returns at most ${SEARCH_RESULT_LIMIT} results across distinct courses`, () => {
    const many = Array.from({ length: 120 }, (_, index) =>
      makeEvent({
        title: `Mathématiques ${index + 1}`,
        start: new Date(NOW.getTime() + (index + 1) * 3_600_000).toISOString(),
      }),
    )
    const search = createEventSearch(many)
    for (const query of ["math", ""]) {
      const { first, rest } = search(query, NOW)
      expect(first).toHaveLength(SEARCH_RESULT_LIMIT)
      expect([...first, ...rest]).toHaveLength(120)
      expect(new Set([...first, ...rest])).toEqual(new Set(many))
    }
    expect(search("", NOW).first[0]).toBe(many[0])
  })

  it("caps occurrences per course so one weekly lecture cannot crowd out other courses", () => {
    const repeated = Array.from({ length: 20 }, (_, index) =>
      makeEvent({
        title: "Algorithmique CM",
        start: new Date(NOW.getTime() + (index + 1) * 86_400_000).toISOString(),
      }),
    )
    const other = makeEvent({
      title: "Algorithmique · TP",
      start: new Date(NOW.getTime() + 30 * 86_400_000).toISOString(),
    })
    const results = searchEvents([...repeated, other], "algo", NOW)
    expect(results.filter((e) => e.title === "Algorithmique CM")).toHaveLength(
      4,
    )
    expect(results).toContain(other)
  })
})

describe("long titles", () => {
  it("does not take two long titles that look the same for one course", () => {
    const start = `Droit ${"public, ".repeat(40)}`
    const shown = `${start.slice(0, 299)}…`
    const session = (originalTitle: string, day: number) =>
      makeEvent({
        title: shown,
        originalTitle,
        start: `2026-12-${day}T08:00:00.000Z`,
      })
    // Enough lectures to fill the places of one course.
    const lectures = Array.from({ length: 14 }, (_, day) =>
      session(`${start}CM`, 12 + day),
    )
    const tutorial = session(`${start}TD`, 28)
    expect(searchEvents([...lectures, tutorial], "droit", NOW)).toContain(
      tutorial,
    )
  })
})
