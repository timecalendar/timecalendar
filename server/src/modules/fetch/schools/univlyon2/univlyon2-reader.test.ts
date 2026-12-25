import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univlyon2Reader } from "./univlyon2-reader"

const read = (title: string, description: string[] = [], location = "") =>
  univlyon2Reader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location,
    }),
  )

describe("univlyon2Reader", () => {
  it("reads the course, the group, the teachers and the rooms", () => {
    expect(
      read(
        "Droit constitutionnel - TD003",
        ["Droit constitutionnel - TD003", "DUPONT MARIE", "MARTIN PAUL"],
        "C.102,A.101",
      ),
    ).toEqual({
      title: "Droit constitutionnel",
      location: "A.101, C.102",
      teachers: ["DUPONT MARIE", "MARTIN PAUL"],
      type: EventType.TD,
      labels: [],
      groups: ["TD003"],
      notes: [],
    })
  })

  it("shows only names as teachers", () => {
    const { teachers, notes } = read("Sociologie - CM", [
      "Sociologie - CM",
      "COURS REPORTE",
      "DUPONT MARIE",
    ])
    expect(teachers).toEqual([])
    expect(notes).toEqual(["COURS REPORTE", "DUPONT MARIE"])
  })

  it("does not show the people who attend a training as teachers", () => {
    const people = ["DUPONT A", "MARTIN B", "DURAND C", "PETIT D"]
    expect(
      read("Outils numériques", ["Formation", ...people]).teachers,
    ).toEqual([])
  })

  it("does not show the code of a degree as a group", () => {
    const { groups, teachers } = read("Droit des biens - CM001", [
      "Droit des biens - CM001",
      "9XYZ01 - RE001",
      "DUPONT MARIE",
    ])
    expect(groups).toEqual(["CM001"])
    expect(teachers).toEqual(["DUPONT MARIE"])
  })

  it("keeps the kind of an event that is not a class", () => {
    const talks = "Rencontres - Tables rondes"
    expect(read("Data day", ["9XYZ01 - RE001", talks]).notes).toEqual([talks])
    expect(read("Zotero", ["9XYZ01 - RE001", "Atelier"]).notes).toEqual([
      "Atelier",
    ])
    expect(read("Droit - QCM", ["Droit - CM001", "Examen"])).toMatchObject({
      type: EventType.EXAM,
      notes: ["QCM"],
    })
  })

  it("reads the teacher written above the course", () => {
    expect(
      read("Temps de travail - TD001", [
        "Marie DUPONT",
        "Temps de travail - TD001",
      ]),
    ).toMatchObject({ teachers: ["Marie DUPONT"], notes: [] })
  })

  it("does not mark the defence of a report as an exam", () => {
    expect(
      read("Atelier radio - TP001", [
        "Soutenances",
        "Atelier radio - TP001",
        "Examen",
      ]),
    ).toMatchObject({ type: EventType.TP, labels: ["Soutenance"] })
  })

  it.each([
    ["Statistiques - TD001", ["Statistiques - TD001", "Examen"]],
    ["Statistiques - TD001", ["Contrôle continu - CC"]],
    ["CC - Statistiques", []],
  ])("marks a graded test: %s %j", (title, description) => {
    const reading = read(title, description)
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.title).toBe("Statistiques")
  })

  it("does not mark what is around an exam", () => {
    expect(read("Correction examen de droit").type).toBe(EventType.CLASS)
    expect(read("Contrôle de gestion - CM").type).toBe(EventType.CM)
  })

  it("joins the versions of one sports class", () => {
    const { title, groups } = read("Badminton NN - TD012", [
      "Badminton NN - TD012",
      "Badminton NO - TD012",
    ])
    expect(title).toBe("Badminton")
    expect(groups).toEqual(["TD012", "TD012"])
    expect(read("Badminton NN - TD012").title).toBe("Badminton NN")
  })

  it("puts the level of a language in the notes", () => {
    const { title, notes } = read(
      "Espagnol [niveau visé B1] prérequis A2 - TD001",
    )
    expect(title).toBe("Espagnol")
    expect(notes).toEqual(["Niveau visé B1, prérequis A2"])
  })

  it("knows a class without a room, and one online", () => {
    expect(read("Histoire - CM", [], "- Demande de salle -").location).toBe("")
    expect(read("Histoire - CM", [], "ZOOM").labels).toEqual(["À distance"])
    expect(read("Histoire - CM", ["VISIO (A confirmer)"]).labels).toEqual([])
  })

  it("does not repeat a course that has another prefix or a plural", () => {
    expect(
      read("Grec débutants 1 - TD001", [
        "Grec débutants 1 - TD001",
        "EO - Grec débutant 1 - TD001",
        "Grec débutant 1 - TD001",
      ]).notes,
    ).toEqual([])
  })

  it("writes the level of a second course like the first", () => {
    expect(
      read("Grec objectif B2 [niveau visé B2] prérequis B1 - TD301", [
        "Grec objectif C1 [niveau visé C1] prérequis B2 - TD401",
      ]).notes,
    ).toEqual([
      "Niveau visé B2, prérequis B1",
      "Grec objectif C1, niveau visé C1, prérequis B2",
    ])
  })
})
