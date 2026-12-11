import {
  checklistRow,
  personalRow,
  sources,
  syncedRow,
} from "@/test-support/search-fixtures"

import { buildSearchDocuments } from "./documents"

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
