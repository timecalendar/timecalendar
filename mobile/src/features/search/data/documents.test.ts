import {
  checklistRow,
  personalRow,
  sources,
  subjectOverrides,
  syncedRow,
} from "@/test-support/search-fixtures"

import { buildSearchDocuments } from "./documents"
import { NO_SEARCH_FILTERS, searchDocuments } from "./engine"

const NOW = new Date("2026-12-11T12:00:00.000Z")

function hitUids(
  input: Parameters<typeof sources>[0],
  query: string,
): string[] {
  return searchDocuments(buildSearchDocuments(sources(input)), {
    query,
    filters: NO_SEARCH_FILTERS,
    now: NOW,
  }).sections.flatMap((section) => section.hits.map((hit) => hit.document.uid))
}

describe("buildSearchDocuments", () => {
  it("decodes synced events with joined teachers, tags and folded fields", () => {
    const [document] = buildSearchDocuments(
      sources({
        syncedRows: [
          syncedRow({
            teachers: '["Mme Dupré", "M. Lefèvre"]',
            tags: '[{"name":"Groupe A","color":"#000000"}]',
            description: "  Chapitre 3 :\n\n intégrales  ",
          }),
        ],
      }),
    )
    expect(document).toMatchObject({
      uid: "sync-1",
      source: "synced",
      title: "Mathématiques",
      allDay: false,
      fields: {
        title: "Mathématiques",
        location: "Amphi B12",
        teachers: "Mme Dupré, M. Lefèvre",
        tags: "Groupe A",
        description: "Chapitre 3 : intégrales",
      },
      isExam: false,
      openTaskCount: 0,
    })
    expect(document?.folded.teachers?.text).toBe("mme dupre, m. lefevre")
    expect(document?.folded.description?.text).toBe("chapitre 3 : integrales")
  })

  it("leaves empty optional fields unfolded", () => {
    const [document] = buildSearchDocuments(
      sources({
        syncedRows: [syncedRow({ location: null, teachers: "[]" })],
      }),
    )
    expect(document?.fields.location).toBeUndefined()
    expect(document?.folded.location).toBeUndefined()
    expect(document?.folded.teachers).toBeUndefined()
  })

  it("flags exams from the server type", () => {
    const [document] = buildSearchDocuments(
      sources({ syncedRows: [syncedRow({ type: "exam", title: "Maths" })] }),
    )
    expect(document?.isExam).toBe(true)
  })

  it("flags personal exams from keywords", () => {
    const [document] = buildSearchDocuments(
      sources({ personalRows: [personalRow({ title: "Partiel blanc" })] }),
    )
    expect(document).toMatchObject({ source: "personal", isExam: true })
  })

  it("excludes hidden-by-uid and hidden-by-name synced events", () => {
    const documents = buildSearchDocuments(
      sources({
        syncedRows: [
          syncedRow({ uid: "a", title: "Anglais" }),
          syncedRow({ uid: "b", title: "Sport" }),
          syncedRow({ uid: "c", title: "Chimie" }),
        ],
        hidden: { uidHiddenEvents: ["a"], namedHiddenEvents: ["Sport"] },
      }),
    )
    expect(documents.map((document) => document.uid)).toEqual(["c"])
  })

  it("never hides a personal event sharing a hidden course title", () => {
    const documents = buildSearchDocuments(
      sources({
        personalRows: [personalRow({ title: "Sport" })],
        hidden: { uidHiddenEvents: [], namedHiddenEvents: ["Sport"] },
      }),
    )
    expect(documents).toHaveLength(1)
  })

  it("excludes events of hidden calendars and cancelled events", () => {
    const documents = buildSearchDocuments(
      sources({
        syncedRows: [
          syncedRow({ uid: "visible" }),
          syncedRow({ uid: "other", userCalendarId: "cal-2" }),
          syncedRow({ uid: "cancelled", fields: '{"canceled":true}' }),
        ],
      }),
    )
    expect(documents.map((document) => document.uid)).toEqual(["visible"])
  })

  it("drops rows the calendar decoder rejects", () => {
    const documents = buildSearchDocuments(
      sources({ syncedRows: [syncedRow({ startsAt: "not a date" })] }),
    )
    expect(documents).toEqual([])
  })

  it("attaches checklist items in order and counts open tasks", () => {
    const [document] = buildSearchDocuments(
      sources({
        syncedRows: [syncedRow()],
        checklistRows: [
          checklistRow({ content: "Rendre le TP", order: 2 }),
          checklistRow({ content: "Blouse", order: 1, isChecked: true }),
          checklistRow({ content: "Calculatrice", order: 3 }),
          checklistRow({ eventUid: "elsewhere", content: "Autre" }),
        ],
      }),
    )
    expect(document?.checklist.map((item) => item.content)).toEqual([
      "Blouse",
      "Rendre le TP",
      "Calculatrice",
    ])
    expect(document?.checklist[0]?.checked).toBe(true)
    expect(document?.openTaskCount).toBe(2)
  })

  it("keeps date-only events as all-day documents", () => {
    const [document] = buildSearchDocuments(
      sources({
        syncedRows: [
          syncedRow({
            allDay: true,
            startsAt: "2026-12-14T00:00:00.000Z",
            endsAt: "2026-12-15T00:00:00.000Z",
          }),
        ],
      }),
    )
    expect(document?.allDay).toBe(true)
  })
})

describe("subject overrides", () => {
  const feedCode = "INF3042_GR2_TD_S1"
  const renamed = subjectOverrides({
    rawTitle: feedCode,
    customTitle: "Algorithmique",
    emoji: "💻",
    customColor: "#aa00ff",
    note: "Salle machine, apporter le portable",
  })
  const rows = [
    syncedRow({ uid: "td", title: feedCode, color: "#112233" }),
    syncedRow({ uid: "other", title: "Anglais" }),
  ]

  it("shows a renamed subject with its emoji, custom name and color", () => {
    const [document] = buildSearchDocuments(
      sources({ syncedRows: rows.slice(0, 1), subjects: renamed }),
    )
    expect(document).toMatchObject({
      title: "💻 Algorithmique",
      color: "#AA00FF",
      fields: { title: "💻 Algorithmique", originalTitle: feedCode },
    })
  })

  it("finds a renamed subject by its custom name, its feed code and its note", () => {
    const input = { syncedRows: rows, subjects: renamed }
    expect(hitUids(input, "algorithmique")).toEqual(["td"])
    expect(hitUids(input, "INF3042")).toEqual(["td"])
    expect(hitUids(input, "portable")).toEqual(["td"])
    // Every token must match somewhere: custom name AND feed code together.
    expect(hitUids(input, "algo gr2")).toEqual(["td"])
  })

  it("reverts to the feed title and color once the override is deleted", () => {
    const input = { syncedRows: rows, subjects: new Map() }
    expect(hitUids(input, "algorithmique")).toEqual([])
    expect(hitUids(input, "INF3042")).toEqual(["td"])
    const [document] = buildSearchDocuments(sources(input))
    expect(document).toMatchObject({
      title: feedCode,
      color: "#112233",
      fields: { title: feedCode, originalTitle: undefined, note: undefined },
    })
  })

  it("leaves a personal event titled like the course untouched", () => {
    const [document] = buildSearchDocuments(
      sources({
        personalRows: [personalRow({ title: feedCode, color: "#334455" })],
        subjects: renamed,
      }),
    )
    expect(document).toMatchObject({ title: feedCode, color: "#334455" })
  })

  it("keeps hiding by the FEED title after the subject is renamed", () => {
    const hiddenByFeedTitle = buildSearchDocuments(
      sources({
        syncedRows: rows,
        subjects: renamed,
        hidden: { uidHiddenEvents: [], namedHiddenEvents: [feedCode] },
      }),
    )
    expect(hiddenByFeedTitle.map((document) => document.uid)).toEqual(["other"])
    // The custom name is not what the user hid: it hides nothing.
    const hiddenByCustomName = buildSearchDocuments(
      sources({
        syncedRows: rows,
        subjects: renamed,
        hidden: {
          uidHiddenEvents: [],
          namedHiddenEvents: ["💻 Algorithmique", "Algorithmique"],
        },
      }),
    )
    expect(hiddenByCustomName).toHaveLength(2)
  })

  it("keeps a renamed exam an exam", () => {
    const [document] = buildSearchDocuments(
      sources({
        syncedRows: [syncedRow({ title: "Partiel INF3042" })],
        subjects: subjectOverrides({
          rawTitle: "Partiel INF3042",
          customTitle: "Algorithmique",
        }),
      }),
    )
    expect(document).toMatchObject({ title: "Algorithmique", isExam: true })
  })
})
