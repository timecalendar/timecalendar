import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univnamurReader } from "./univnamur-reader"

const read = (title: string, description = "", location = "") =>
  univnamurReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univnamurReader", () => {
  it("tells teachers, groups and courses apart in the description", () => {
    expect(
      read(
        "Cytologie",
        "BLOC 1 MEDECINE\nSVET B112 Cytologie générale\nDupont Marie\nDe Backer Paul\n1234567890123",
        "Auditoire PA01 (350 places)",
      ),
    ).toEqual({
      title: "Cytologie",
      location: "Auditoire PA01",
      teachers: ["Dupont Marie", "De Backer Paul"],
      type: undefined,
      labels: [],
      groups: ["BLOC 1 MEDECINE"],
      notes: ["Cytologie générale"],
    })
  })

  it.each(["Biologie Animale", "Chimie Organique", "Salle Polyvalente"])(
    "does not take %s for a teacher",
    (line) => {
      const reading = read("Cours", line)
      expect(reading.teachers).toEqual([])
      expect(reading.notes).toEqual([line])
    },
  )

  it("moves the type, the group and the room out of the title", () => {
    expect(read("TP Histologie groupe VT 5")).toMatchObject({
      title: "Histologie",
      type: EventType.TP,
      groups: ["VT 5"],
    })
    expect(read("TD Physiologie en M41")).toMatchObject({
      title: "Physiologie",
      location: "M41",
      type: EventType.TD,
    })
  })

  it("keeps the programme of a group and the term of a code", () => {
    expect(read("TD Optique Bio 2 - VT 4")).toMatchObject({
      title: "Optique",
      groups: ["Bio 2", "VT 4"],
    })
    expect(read("ABCDM116 Q1 Pharmacologie")).toMatchObject({
      title: "Pharmacologie",
      notes: ["Code : ABCDM116 Q1"],
    })
  })

  it("reads a class that is both a TP and a TD", () => {
    expect(read("TP-TD Statistiques")).toMatchObject({
      title: "Statistiques",
      type: EventType.CLASS,
      labels: ["TD-TP"],
    })
  })

  it("reads an exam", () => {
    expect(read("EXAMEN ORAL - Pharmacologie")).toMatchObject({
      title: "Pharmacologie",
      type: EventType.EXAM,
      labels: ["Oral"],
    })
    expect(read("Interro Chimie").type).toBe(EventType.EXAM)
  })

  it.each([
    "Correction de l'examen",
    "Préparation à l'examen",
    "TP examen clinique",
    "Le test statistique",
  ])("does not take %s for an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("takes the teacher and the course of a title made of a code", () => {
    const course = "ABCDM116 Pharmacologie clinique"
    expect(read("ABCDM116 - Marie Dupont", course)).toMatchObject({
      title: "Pharmacologie clinique",
      teachers: ["Marie Dupont"],
      notes: ["Code : ABCDM116"],
    })
    expect(read("ABCDM116 - Séminaire Sanofi", course)).toMatchObject({
      title: "Pharmacologie clinique - Séminaire Sanofi",
      teachers: [],
    })
  })

  it("keeps a title made of a code when the course is unknown", () => {
    expect(read("ABCDM116 - Marie Dupont")).toMatchObject({
      title: "ABCDM116 - Marie Dupont",
      teachers: ["Marie Dupont"],
    })
  })

  it.each([
    ["TD Chimie groupe VT MD", "Groupe VT MD"],
    ["TD Chimie (VT groupe MD)", "Groupe VT MD"],
    ["TD Chimie groupe MD", "Groupe MD"],
  ])("reads the group of %s", (title, group) => {
    expect(read(title)).toMatchObject({ title: "Chimie", groups: [group] })
  })
})
