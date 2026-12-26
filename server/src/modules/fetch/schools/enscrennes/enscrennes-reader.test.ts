import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { enscrennesReader } from "./enscrennes-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  enscrennesReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
    }),
  )

describe("enscrennesReader", () => {
  it("reads the course, the type, the teacher and the groups", () => {
    expect(
      read(
        "UE S5-7 TP Chimie des solutions (Gr3-A)",
        [
          "",
          "S.Gr. TP 3-A / EI1 (FISE)",
          "DUPONT Marie",
          "Pas d'équipement",
          "(Exported :01/09/2026 08:00)",
        ],
        "Salle de TP 12",
      ),
    ).toEqual({
      title: "Chimie des solutions",
      location: "Salle de TP 12",
      teachers: ["DUPONT Marie"],
      type: EventType.TP,
      labels: [],
      groups: ["S.Gr. TP 3-A / EI1 (FISE)"],
      notes: ["UE S5-7"],
    })
  })

  it("never shows a group or a student as a teacher", () => {
    const { teachers, groups, notes } = read("Espagnol AO CP1", [
      "Tronc commun EPA",
      "CITI Alternants",
      "Espagnol1 A",
      "Chem.I.St. 2 (C2) [18]",
      "_MARTIN Paul",
    ])
    expect(teachers).toEqual([])
    expect(groups).toEqual([
      "Tronc commun EPA",
      "CITI Alternants",
      "Espagnol1 A",
      "Chem.I.St. 2 (C2)",
    ])
    expect(notes).toEqual([])
  })

  it("never shows the students of a visit, only a team of teachers", () => {
    const people = "Marie,Paul,Anne,Louis,Jeanne,Luc,Alice,Jean"
      .split(",")
      .map((name) => `DUPONT ${name}`)
    expect(read("Visite de l'usine", people)).toMatchObject({
      teachers: [],
      notes: [],
    })
    expect(read("Présentation", people.slice(1)).teachers).toHaveLength(7)
  })

  it("reads the name of a group behind its code", () => {
    const { groups, notes } = read("Optique", [
      "QT(5R) = ^EPA Num. (non EI)",
      "Chariot de portables",
    ])
    expect(groups).toEqual(["EPA Num. (non EI)"])
    expect(notes).toEqual([])
  })

  it.each([
    ["Soutenance projet EPA", EventType.PROJECT, "Soutenance"],
    ["Communication (Soutenances 2)", EventType.CLASS, "Soutenance"],
    ["Rattrapage Anglais", EventType.CLASS, "Rattrapage"],
  ])("gives %s a label and no exam", (title, type, label) => {
    expect(read(title)).toMatchObject({ type, labels: [label] })
  })

  it.each([
    ["**Ex. UE 7-2", EventType.EXAM],
    ["Examen de Mécanique", EventType.EXAM],
    ["**2ième sessions / 1er semestre", EventType.CLASS],
    ["2ième session Optique", EventType.EXAM],
    ["Evaluation Anglais Gr3+Gr2", EventType.EXAM],
    ["Evaluation des acquis fondamentaux", EventType.EXAM],
    ["Rattrapage TP Chimie", EventType.CLASS],
    ["Consultation examen de Mécanique", EventType.CLASS],
    ["Évaluation des enseignements", EventType.CLASS],
    ["Allemand CP1", EventType.CLASS],
    ["Symétrie moléculaire (CM)", EventType.CM],
    ["Biomolécules (TD Gr2)", EventType.TD],
  ])("reads the type of %s", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it.each([
    ["Visite de la bibliothèque (A1)", "Visite de la bibliothèque"],
    ["Orga AR (TD) (A2)", "Orga AR"],
    ["***Démarche Compétences / Gr 3-B", "Démarche Compétences"],
    ["Ex. UE S5-6 TP", "Ex. UE S5-6 TP"],
    ["***UE 4P/3P", "UE 4P/3P"],
    ["Examen Anglais Gr1+Gr4", "Examen Anglais Gr1+Gr4"],
  ])("reads the title of %s", (title, name) => {
    expect(read(title).title).toBe(name)
  })

  it("keeps a group that only the title gives", () => {
    expect(read("Physique GR1-B", ["EI2"]).groups).toEqual([
      "Groupe 1-B",
      "EI2",
    ])
    expect(read("Physique GR1-B", ["S.Gr. TP 1-B / EI2"]).groups).toEqual([
      "S.Gr. TP 1-B / EI2",
    ])
  })

  it("removes initials only when they are those of the teacher", () => {
    const teacher = ["DUPONT Marie"]
    expect(read("Biologie [MD]", teacher).title).toBe("Biologie")
    expect(read("Biologie [QT]", teacher).title).toBe("Biologie [QT]")
  })
})
