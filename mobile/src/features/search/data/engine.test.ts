import {
  checklistRow,
  personalRow,
  sources,
  subjectOverrides,
  syncedRow,
} from "@/test-support/search-fixtures"

import { buildSearchDocuments, type SearchSources } from "./documents"
import {
  countHiddenPastMatches,
  DEFAULT_SEARCH_FILTERS,
  hasContentFilter,
  isUnfiltered,
  MAX_HITS_PER_GROUP,
  NO_SEARCH_FILTERS,
  type SearchFilters,
  searchDocuments,
  snippetAround,
  toggleSearchFilter,
} from "./engine"

const NOW = new Date("2026-12-11T12:00:00.000Z")

function search(
  input: Partial<SearchSources>,
  query: string,
  filters: SearchFilters = NO_SEARCH_FILTERS,
) {
  return searchDocuments(buildSearchDocuments(sources(input)), {
    query,
    filters,
    now: NOW,
  })
}

function uids(results: ReturnType<typeof search>) {
  return Object.fromEntries(
    results.sections.map((section) => [
      section.group,
      section.hits.map((hit) => hit.document.uid),
    ]),
  )
}

const future = (day: number, hour = 8) =>
  new Date(Date.UTC(2026, 11, day, hour)).toISOString()

describe("filters", () => {
  it("defaults to upcoming only", () => {
    expect(DEFAULT_SEARCH_FILTERS).toEqual({
      upcoming: true,
      exams: false,
      withTasks: false,
      personal: false,
    })
    expect(isUnfiltered(DEFAULT_SEARCH_FILTERS)).toBe(false)
    expect(isUnfiltered(NO_SEARCH_FILTERS)).toBe(true)
  })

  it("toggles one filter without touching the others", () => {
    expect(toggleSearchFilter(DEFAULT_SEARCH_FILTERS, "exams")).toEqual({
      ...DEFAULT_SEARCH_FILTERS,
      exams: true,
    })
    expect(
      toggleSearchFilter(DEFAULT_SEARCH_FILTERS, "upcoming").upcoming,
    ).toBe(false)
  })

  it("treats only content filters as listing on their own", () => {
    expect(hasContentFilter(DEFAULT_SEARCH_FILTERS)).toBe(false)
    expect(hasContentFilter({ ...NO_SEARCH_FILTERS, exams: true })).toBe(true)
    expect(hasContentFilter({ ...NO_SEARCH_FILTERS, withTasks: true })).toBe(
      true,
    )
    expect(hasContentFilter({ ...NO_SEARCH_FILTERS, personal: true })).toBe(
      true,
    )
  })
})

describe("searchDocuments — matching", () => {
  it("matches accent-insensitively in both directions", () => {
    const rows = {
      syncedRows: [
        syncedRow({
          uid: "maths",
          title: "Mathématiques",
          startsAt: future(14),
          endsAt: future(14, 10),
        }),
      ],
    }
    expect(uids(search(rows, "mathematiques"))).toEqual({ upcoming: ["maths"] })
    expect(uids(search(rows, "MATHÉMATIQUES"))).toEqual({ upcoming: ["maths"] })
    expect(uids(search(rows, "physique"))).toEqual({})
  })

  it("searches rooms, teachers, tags and descriptions", () => {
    const rows = {
      syncedRows: [
        syncedRow({
          uid: "a",
          title: "Cours",
          location: "Bâtiment Érasme 204",
          teachers: '["François Lefèvre"]',
          tags: '[{"name":"Groupe TD3","color":"#000000"}]',
          description: "Prévoir la calculatrice",
          startsAt: future(14),
          endsAt: future(14, 10),
        }),
      ],
    }
    for (const query of ["erasme", "lefevre", "td3", "calculatrice"]) {
      expect(uids(search(rows, query))).toEqual({ upcoming: ["a"] })
    }
  })

  it("requires every token to match somewhere (AND)", () => {
    const rows = {
      syncedRows: [
        syncedRow({
          uid: "a",
          title: "Anglais",
          location: "B12",
          startsAt: future(14),
          endsAt: future(14, 10),
        }),
        syncedRow({
          uid: "b",
          title: "Anglais",
          location: "C40",
          startsAt: future(15),
          endsAt: future(15, 10),
        }),
      ],
    }
    expect(uids(search(rows, "anglais c40"))).toEqual({ upcoming: ["b"] })
    expect(uids(search(rows, "anglais z99"))).toEqual({})
  })

  it("ranks title matches above room and description matches", () => {
    const rows = {
      syncedRows: [
        syncedRow({
          uid: "desc",
          title: "Projet",
          description: "Réseaux avancés",
          startsAt: future(12),
          endsAt: future(12, 10),
        }),
        syncedRow({
          uid: "room",
          title: "TP",
          location: "Salle Réseaux",
          startsAt: future(13),
          endsAt: future(13, 10),
        }),
        syncedRow({
          uid: "inside",
          title: "Interréseaux",
          startsAt: future(14),
          endsAt: future(14, 10),
        }),
        syncedRow({
          uid: "word",
          title: "Cours de réseaux",
          startsAt: future(16),
          endsAt: future(16, 10),
        }),
        syncedRow({
          uid: "start",
          title: "Réseaux",
          startsAt: future(17),
          endsAt: future(17, 10),
        }),
      ],
    }
    expect(uids(search(rows, "reseaux"))).toEqual({
      upcoming: ["start", "word", "inside", "room", "desc"],
    })
  })

  it("orders equal scores by soonest upcoming and latest past", () => {
    const rows = {
      syncedRows: [
        syncedRow({
          uid: "later",
          startsAt: future(20),
          endsAt: future(20, 10),
        }),
        syncedRow({
          uid: "sooner",
          startsAt: future(12),
          endsAt: future(12, 10),
        }),
        syncedRow({ uid: "old", startsAt: future(1), endsAt: future(1, 10) }),
        syncedRow({
          uid: "recent",
          startsAt: future(10),
          endsAt: future(10, 10),
        }),
      ],
    }
    expect(uids(search(rows, "math"))).toEqual({
      upcoming: ["sooner", "later"],
      past: ["recent", "old"],
    })
  })

  it("keeps an ongoing event in the upcoming group", () => {
    const rows = {
      syncedRows: [
        syncedRow({
          uid: "now",
          startsAt: future(11, 11),
          endsAt: future(11, 13),
        }),
      ],
    }
    expect(uids(search(rows, "math", DEFAULT_SEARCH_FILTERS))).toEqual({
      upcoming: ["now"],
    })
  })

  it("returns highlight ranges in display-text coordinates", () => {
    const results = search(
      {
        syncedRows: [
          syncedRow({
            title: "Économie générale",
            location: "Amphi Économie",
            startsAt: future(14),
            endsAt: future(14, 10),
          }),
        ],
      },
      "eco gene",
    )
    const hit = results.sections[0]?.hits[0]
    expect(hit?.highlights.title).toEqual([
      { start: 0, end: 3 },
      { start: 9, end: 13 },
    ])
    expect(hit?.highlights.location).toEqual([{ start: 6, end: 9 }])
  })

  it("merges overlapping token highlights", () => {
    const hit = search(
      {
        syncedRows: [
          syncedRow({ startsAt: future(14), endsAt: future(14, 10) }),
        ],
      },
      "math mathem",
    ).sections[0]?.hits[0]
    expect(hit?.highlights.title).toEqual([{ start: 0, end: 6 }])
  })

  it("returns a description snippet around the first match", () => {
    const description = `${"Introduction générale au module. ".repeat(4)}Lire le chapitre sur les intégrales doubles avant la séance.`
    const hit = search(
      {
        syncedRows: [
          syncedRow({
            title: "Analyse",
            description,
            startsAt: future(14),
            endsAt: future(14, 10),
          }),
        ],
      },
      "integrales",
    ).sections[0]?.hits[0]
    const snippet = hit?.descriptionSnippet
    expect(snippet?.text.startsWith("…")).toBe(true)
    const range = snippet?.ranges[0]
    expect(range && snippet?.text.slice(range.start, range.end)).toBe(
      "intégrales",
    )
  })
})

describe("searchDocuments — checklist", () => {
  const withChecklist = {
    syncedRows: [
      syncedRow({
        uid: "course",
        title: "Chimie",
        startsAt: future(14),
        endsAt: future(14, 10),
      }),
    ],
    checklistRows: [
      checklistRow({
        eventUid: "course",
        content: "Apporter la blouse",
        order: 1,
      }),
      checklistRow({
        eventUid: "course",
        content: "Blouse de rechange",
        order: 2,
        isChecked: true,
      }),
      checklistRow({
        eventUid: "course",
        content: "Lunettes blouse",
        order: 3,
      }),
    ],
  }

  it("groups events only found through a checklist item under tasks", () => {
    const results = search(withChecklist, "blouse")
    expect(uids(results)).toEqual({ tasks: ["course"] })
    const hit = results.sections[0]?.hits[0]
    expect(hit?.checklistMatches).toEqual([
      {
        text: "Apporter la blouse",
        ranges: [{ start: 12, end: 18 }],
        checked: false,
      },
      {
        text: "Blouse de rechange",
        ranges: [{ start: 0, end: 6 }],
        checked: true,
      },
    ])
  })

  it("keeps an event in its time group when the checklist only adds to a field match", () => {
    expect(uids(search(withChecklist, "chimie blouse"))).toEqual({
      tasks: ["course"],
    })
    expect(uids(search(withChecklist, "chimie"))).toEqual({
      upcoming: ["course"],
    })
  })

  it("sorts the tasks group upcoming first", () => {
    const results = search(
      {
        syncedRows: [
          syncedRow({
            uid: "past",
            title: "A",
            startsAt: future(2),
            endsAt: future(2, 10),
          }),
          syncedRow({
            uid: "next",
            title: "B",
            startsAt: future(20),
            endsAt: future(20, 10),
          }),
          syncedRow({
            uid: "soon",
            title: "C",
            startsAt: future(13),
            endsAt: future(13, 10),
          }),
        ],
        checklistRows: [
          checklistRow({ eventUid: "past", content: "rendu" }),
          checklistRow({ eventUid: "next", content: "rendu" }),
          checklistRow({ eventUid: "soon", content: "rendu" }),
        ],
      },
      "rendu",
    )
    expect(uids(results)).toEqual({ tasks: ["soon", "next", "past"] })
  })
})

describe("searchDocuments — smart filters", () => {
  const mixed: Partial<SearchSources> = {
    syncedRows: [
      syncedRow({
        uid: "exam-past",
        title: "Partiel d'analyse",
        startsAt: future(2),
        endsAt: future(2, 10),
      }),
      syncedRow({
        uid: "exam-next",
        title: "Analyse",
        type: "exam",
        startsAt: future(18),
        endsAt: future(18, 10),
      }),
      syncedRow({
        uid: "course-next",
        title: "Analyse",
        startsAt: future(14),
        endsAt: future(14, 10),
      }),
    ],
    personalRows: [
      personalRow({
        uid: "mine",
        title: "Révisions analyse",
        startsAt: future(15),
        endsAt: future(15, 10),
      }),
    ],
    checklistRows: [
      checklistRow({
        eventUid: "course-next",
        content: "Exercices",
        isChecked: false,
      }),
      checklistRow({
        eventUid: "exam-next",
        content: "Fiche",
        isChecked: true,
      }),
    ],
  }

  it("lists everything with no filter", () => {
    expect(uids(search(mixed, "analyse"))).toEqual({
      upcoming: ["course-next", "exam-next", "mine"],
      past: ["exam-past"],
    })
  })

  it("upcoming hides past events", () => {
    expect(uids(search(mixed, "analyse", DEFAULT_SEARCH_FILTERS))).toEqual({
      upcoming: ["course-next", "exam-next", "mine"],
    })
  })

  it("exams keeps typed and keyword exams", () => {
    expect(
      uids(search(mixed, "analyse", { ...NO_SEARCH_FILTERS, exams: true })),
    ).toEqual({ upcoming: ["exam-next"], past: ["exam-past"] })
  })

  it("combines filters with AND", () => {
    expect(
      uids(search(mixed, "", { ...DEFAULT_SEARCH_FILTERS, exams: true })),
    ).toEqual({ upcoming: ["exam-next"] })
  })

  it("with tasks keeps events with an unchecked item only", () => {
    expect(
      uids(search(mixed, "", { ...NO_SEARCH_FILTERS, withTasks: true })),
    ).toEqual({ upcoming: ["course-next"] })
  })

  it("personal keeps personal events only", () => {
    expect(
      uids(search(mixed, "", { ...NO_SEARCH_FILTERS, personal: true })),
    ).toEqual({ upcoming: ["mine"] })
  })

  it("lists by date with no highlights for an empty query", () => {
    const results = search(mixed, "  ", DEFAULT_SEARCH_FILTERS)
    expect(uids(results)).toEqual({
      upcoming: ["course-next", "mine", "exam-next"],
    })
    expect(results.total).toBe(3)
    expect(results.sections[0]?.hits[0]?.highlights).toEqual({})
  })

  it("caps each group", () => {
    const many = Array.from({ length: MAX_HITS_PER_GROUP + 5 }, (_, index) =>
      syncedRow({
        uid: `u${index}`,
        startsAt: future(20),
        endsAt: future(20, 10),
      }),
    )
    expect(search({ syncedRows: many }, "math").total).toBe(MAX_HITS_PER_GROUP)
  })
})

describe("snippetAround", () => {
  it("returns short text unchanged", () => {
    expect(snippetAround("court", [{ start: 0, end: 5 }])).toEqual({
      text: "court",
      ranges: [{ start: 0, end: 5 }],
    })
  })

  it("returns text unchanged without a range", () => {
    const text = "x".repeat(200)
    expect(snippetAround(text, []).text).toBe(text)
  })

  it("trims both ends with ellipses and shifts the ranges", () => {
    const text = `${"a ".repeat(60)}cible${" b".repeat(60)}`
    const start = text.indexOf("cible")
    const snippet = snippetAround(text, [{ start, end: start + 5 }])
    expect(snippet.text.startsWith("…")).toBe(true)
    expect(snippet.text.endsWith("…")).toBe(true)
    const [range] = snippet.ranges
    expect(range && snippet.text.slice(range.start, range.end)).toBe("cible")
  })

  it("keeps a match at the very start without a leading ellipsis", () => {
    const text = `cible${" mot".repeat(40)}`
    const snippet = snippetAround(text, [{ start: 0, end: 5 }])
    expect(snippet.text.startsWith("cible")).toBe(true)
    expect(snippet.text.endsWith("…")).toBe(true)
  })

  it("drops ranges outside the window", () => {
    const text = `cible${" mot".repeat(60)} cible`
    const snippet = snippetAround(text, [
      { start: 0, end: 5 },
      { start: text.length - 5, end: text.length },
    ])
    expect(snippet.ranges).toEqual([{ start: 0, end: 5 }])
  })
})

describe("countHiddenPastMatches", () => {
  const rows: Partial<SearchSources> = {
    syncedRows: [
      syncedRow({ uid: "past-1", startsAt: future(2), endsAt: future(2, 10) }),
      syncedRow({ uid: "past-2", startsAt: future(3), endsAt: future(3, 10) }),
      syncedRow({ uid: "next", startsAt: future(14), endsAt: future(14, 10) }),
      syncedRow({
        uid: "other",
        title: "Chimie",
        startsAt: future(1),
        endsAt: future(1, 10),
      }),
    ],
  }
  const documents = buildSearchDocuments(sources(rows))

  it("counts the past matches Upcoming hides", () => {
    expect(
      countHiddenPastMatches(documents, {
        query: "math",
        filters: DEFAULT_SEARCH_FILTERS,
        now: NOW,
      }),
    ).toBe(2)
  })

  it("keeps the other filters", () => {
    expect(
      countHiddenPastMatches(documents, {
        query: "math",
        filters: { ...DEFAULT_SEARCH_FILTERS, exams: true },
        now: NOW,
      }),
    ).toBe(0)
  })

  it("counts every past event for an empty query", () => {
    expect(
      countHiddenPastMatches(documents, {
        query: "",
        filters: DEFAULT_SEARCH_FILTERS,
        now: NOW,
      }),
    ).toBe(3)
  })

  it("is zero when Upcoming is off", () => {
    expect(
      countHiddenPastMatches(documents, {
        query: "math",
        filters: NO_SEARCH_FILTERS,
        now: NOW,
      }),
    ).toBe(0)
  })
})

describe("snippetAround — character boundaries", () => {
  const ACUTE = String.fromCodePoint(0x0301)

  it("never starts a snippet on a combining mark", () => {
    // Put the lead cut exactly on the mark after "e": text[24] is the mark.
    const text = `${"x".repeat(23)}e${ACUTE}${"y".repeat(20)}cible${"z".repeat(80)}`
    const start = text.indexOf("cible")
    const snippet = snippetAround(text, [{ start, end: start + 5 }])
    expect(snippet.text.charCodeAt(1)).not.toBe(0x0301)
    const [range] = snippet.ranges
    expect(range && snippet.text.slice(range.start, range.end)).toBe("cible")
  })

  it("never ends a snippet inside a surrogate pair", () => {
    const emoji = String.fromCodePoint(0x1f600)
    const text = `cible${"a".repeat(84)}${emoji}${"b".repeat(40)}`
    const snippet = snippetAround(text, [{ start: 0, end: 5 }])
    const body = snippet.text.slice(0, -1)
    expect(body.endsWith(emoji)).toBe(true)
  })
})

describe("a full-year timetable", () => {
  // 40 courses × 50 weeks: a heavy but real student year, with rooms, two
  // teachers, tags, a description, a checklist on every 10th event, a few
  // renamed subjects, and corrupt JSON in every 25th row's teachers, tags and
  // fields columns (a half-written sync, a schema drift).
  const COURSES = 40
  const WEEKS = 50

  function timetable(weeks: number) {
    const syncedRows = []
    const checklistRows = []
    for (let week = 0; week < weeks; week += 1) {
      for (let course = 0; course < COURSES; course += 1) {
        const index = week * COURSES + course
        const uid = `ev-${index}`
        const start = new Date(
          Date.UTC(2026, 8, 7 + week * 7 + (course % 5), 7 + (course % 9)),
        )
        const corrupt = index % 25 === 0
        syncedRows.push(
          syncedRow({
            uid,
            title: `INF${3000 + course}_GR${course % 3}_TD_S${(week % 2) + 1}`,
            startsAt: start.toISOString(),
            endsAt: new Date(start.getTime() + 90 * 60_000).toISOString(),
            location: `Bâtiment ${course % 6} – Salle ${100 + course}`,
            teachers: corrupt
              ? '["Mme Dupré", '
              : `["Mme Lefèvre ${course}", "M. Martin ${course % 7}"]`,
            tags: corrupt
              ? "not json"
              : `[{"name":"Groupe ${course % 3}","color":"#000000"}]`,
            fields: corrupt ? "{canceled:" : null,
            description: `Séance ${week + 1} : chapitre ${course}, exercices et corrections.`,
          }),
        )
        if (index % 10 === 0) {
          checklistRows.push(
            checklistRow({ eventUid: uid, content: `Rendre le TP ${index}` }),
          )
        }
      }
    }
    return {
      syncedRows,
      checklistRows,
      personalRows: [personalRow()],
      subjects: subjectOverrides(
        { rawTitle: "INF3007_GR1_TD_S1", customTitle: "Algorithmique" },
        { rawTitle: "INF3012_GR0_TD_S1", customTitle: "Réseaux", emoji: "💻" },
      ),
    }
  }

  function fastest(run: () => void): number {
    let best = Number.POSITIVE_INFINITY
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const started = performance.now()
      run()
      best = Math.min(best, performance.now() - started)
    }
    return best
  }

  it("indexes every row, degrading corrupt JSON to empty fields", () => {
    const documents = buildSearchDocuments(sources(timetable(WEEKS)))
    expect(documents).toHaveLength(COURSES * WEEKS + 1)
    const corrupt = documents.find((document) => document.uid === "ev-0")
    // A broken `fields` column is not read as a cancellation.
    expect(corrupt?.fields.teachers).toBeUndefined()
    expect(corrupt?.fields.tags).toBeUndefined()
    expect(corrupt?.fields.title).toBe("INF3000_GR0_TD_S1")
  })

  it("finds renamed subjects by name and code among 2,000 events", () => {
    const documents = buildSearchDocuments(sources(timetable(WEEKS)))
    const request = { filters: NO_SEARCH_FILTERS, now: NOW }
    const byName = searchDocuments(documents, { ...request, query: "algo" })
    const byCode = searchDocuments(documents, { ...request, query: "inf3007" })
    // Course 7 is titled "…_S1" on the 25 even weeks only.
    expect(byName.total).toBe(25)
    expect(byCode.total).toBe(WEEKS)
    expect(byName.sections[0]?.hits[0]?.document.title).toBe("Algorithmique")
  })

  it("builds and answers each keystroke fast, scaling linearly", () => {
    const year = sources(timetable(WEEKS))
    const twoYears = sources(timetable(WEEKS * 2))
    const build = fastest(() => buildSearchDocuments(year))
    const buildDouble = fastest(() => buildSearchDocuments(twoYears))

    const documents = buildSearchDocuments(year)
    const keystrokes = ["s", "sa", "sal", "salle", "salle 1", "salle 12"]
    const typing = fastest(() => {
      for (const query of keystrokes) {
        searchDocuments(documents, {
          query,
          filters: DEFAULT_SEARCH_FILTERS,
          now: NOW,
        })
      }
    })

    // Generous ceilings (CI machines are slow); a quadratic join or a refold
    // per keystroke would blow through them by an order of magnitude.
    expect(build).toBeLessThan(1500)
    expect(typing / keystrokes.length).toBeLessThan(100)
    // Twice the rows, about twice the time: far from the ×4 of a quadratic.
    expect(buildDouble / build).toBeLessThan(3.2)
  })
})
