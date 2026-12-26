import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { epitaReader } from "./epita-reader"

const read = (title: string, description = "", location = "", hours = 2) =>
  epitaReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date("2026-10-05T06:00:00Z"),
      end: new Date(Date.UTC(2026, 9, 5, 6 + hours)),
    }),
  )

describe("epitaReader", () => {
  it("reads the kind in the title and keeps the title", () => {
    expect(read("TD Algorithmique", "", "KB403, 0")).toEqual({
      location: "KB403",
      type: EventType.TD,
      labels: [],
    })
  })

  it("reads an exam", () => {
    expect(read("Partiel Physique")).toMatchObject({ type: EventType.EXAM })
  })

  it.each([
    ["Soutenances PFE", ["Soutenance"]],
    ["RATT VERRE", ["Rattrapage"]],
    ["Verre et lumière : Tiers-temps", ["Tiers temps"]],
    ["Conférence Verre", []],
    ["atelier verre", []],
    ["Tutorat Mathématiques", []],
    ["TOEIC", []],
  ])("gives no type to %s", (title, labels) => {
    expect(read(title)).toMatchObject({ type: EventType.CLASS, labels })
  })

  it("reads the retake of an exam", () => {
    expect(read("EXAM RATT VERRE")).toMatchObject({
      type: EventType.EXAM,
      labels: ["Rattrapage"],
    })
  })

  it("takes a whole day of exams for a period", () => {
    expect(read("EXAM", "", "KB105", 4).type).toBe(EventType.EXAM)
    expect(read("EXAMEN 3 SUP", "", "KB105", 11).type).toBe(EventType.CLASS)
    expect(read("MIDTERMS", "", "", 4).type).toBe(EventType.EXAM)
  })

  it("reads a teacher alone on a line", () => {
    expect(read("Physique", "DUPONT Marie\nRetransmission")).toMatchObject({
      teachers: ["DUPONT Marie"],
      notes: ["Retransmission"],
    })
    expect(read("Physique", "Retransmission")).not.toHaveProperty("notes")
  })

  it("keeps a revision as a class", () => {
    expect(read("Révisions partiel")).toMatchObject({ type: EventType.CLASS })
  })

  it("keeps a week of retakes as a class", () => {
    expect(read("RATTRAPAGES S1")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
  })
})
