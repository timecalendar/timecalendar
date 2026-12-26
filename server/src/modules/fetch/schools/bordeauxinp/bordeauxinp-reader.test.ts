import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { bordeauxinpReader } from "./bordeauxinp-reader"

const read = (title: string, lines: string[] = [], location = "", hours = 2) =>
  bordeauxinpReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      start: new Date("2026-10-05T06:00:00Z"),
      end: new Date(Date.UTC(2026, 9, 5, 6 + hours)),
    }),
  )

describe("bordeauxinpReader", () => {
  it("reads the resources of a class in their order", () => {
    expect(
      read(
        "Thermodynamique du solide",
        [
          "PCP6-THABC",
          "CM",
          "CGP-1A-TC",
          "AGB-1A-Gr C",
          "Thermodynamique du solide",
          "DUPONT Marie",
          "LE GOFF-MARTIN Jean Paul",
          "*",
        ],
        "EA- (AMPHI E),PA-C0 (AMPHI 3),*",
      ),
    ).toEqual({
      title: "Thermodynamique du solide",
      location: "AMPHI E (EA), PA-C0 (AMPHI 3)",
      teachers: ["DUPONT Marie", "LE GOFF-MARTIN Jean Paul"],
      type: EventType.CM,
      labels: [],
      groups: ["CGP-1A-TC", "AGB-1A-Gr C"],
      canceled: false,
      notes: [],
    })
  })

  it("does not show an integrated course as a lecture", () => {
    expect(read("Compilation", ["EIN7-ABCD1", "CI", "I2 G4"])).toMatchObject({
      type: EventType.CLASS,
      labels: ["CM-TD"],
      groups: ["I2 G4"],
      notes: [],
    })
  })

  it("never shows a group, a course or a doubtful name as a teacher", () => {
    const { teachers, groups, notes } = read("Atelier", [
      "EIN7-ABCD1",
      "TD",
      "3A GR SYSTEMES COGNITIFS",
      "Atelier",
      "DSP Biomolécules",
      "GA Espagnol",
      "Projet Barrage",
      "Intervenant indéterminé",
    ])
    expect(teachers).toEqual([])
    expect(groups).toEqual(["3A GR SYSTEMES COGNITIFS"])
    expect(notes).toEqual(["DSP Biomolécules", "GA Espagnol", "Projet Barrage"])
  })

  it("does not show the students added to a class", () => {
    const { teachers, notes } = read("Compilation", [
      "EIN7-ABCD1",
      "TD",
      "Compilation",
      "Dupont Marie",
      "MARTIN Jean-paul",
      "Durand Paul_Emile",
    ])
    expect(teachers).toEqual(["MARTIN Jean-paul"])
    expect(notes).toEqual([])
    expect(read("Rattrapage", ["Autonomie", "Dupont Marie"]).notes).toEqual([])
    expect(read("Chimie", ["Dupont Marie", "CM"]).notes).toEqual([
      "Dupont Marie",
    ])
  })

  it("does not repeat the name of the course, nor a placeholder", () => {
    expect(
      read("Structure et propriétés des matériaux", [
        "M1",
        "Structures et propriétés des matériaux",
        "Encadrants TER M1",
        "Reunion",
      ]).notes,
    ).toEqual([])
  })

  it("keeps the group of a resource made for meetings", () => {
    expect(
      read("Forum", ["E1 - Réunions", "R2_Réunion", "T1 manifestation"]).groups,
    ).toEqual(["E1", "R2", "T1"])
  })

  it("reads the speaker that the office added above the class", () => {
    const lines = ["BIO9-ABCD", "CM", "3A FISE", "Mesures RF"]
    expect(read("Atelier", ["Marie DUPONT", ...lines])).toMatchObject({
      teachers: ["Marie DUPONT"],
      groups: ["3A FISE"],
      notes: ["Mesures RF"],
    })
    expect(
      read("Atelier", ["Marie DUPONT", ...lines, "DUPONT Marie"]).teachers,
    ).toEqual(["DUPONT Marie"])
    expect(
      read("Atelier", ["Mme Martin (Acme)", "RSE-Mme Dupont"]).teachers,
    ).toEqual(["Mme Martin", "Mme Dupont"])
    expect(read("Atelier", ["CTF Cyber Campus"]).teachers).toEqual([])
    const extraTime = read("Atelier - 1/3 temps", ["Marie DUPONT"])
    expect([extraTime.teachers, extraTime.notes]).toEqual([[], []])
  })

  it("does not name the students who have extra time", () => {
    expect(
      read("Physique 1/3 temps", [
        "EEL7-ABCD1",
        "Examen",
        "Physique",
        "Dupont Marie",
        "MARTIN Paul",
      ]),
    ).toMatchObject({
      teachers: ["MARTIN Paul"],
      type: EventType.EXAM,
      labels: ["Tiers temps"],
      notes: [],
    })
  })

  it("lets a remark above the module make the class an exam", () => {
    expect(
      read("Compilation", ["EXAMEN", "EIN7-ABCD1", "CI", "I2"]),
    ).toMatchObject({ type: EventType.EXAM, labels: [], groups: ["I2"] })
    expect(read("Chimie", ["EXAMEN - 40 minutes", "CM"])).toMatchObject({
      type: EventType.EXAM,
      notes: ["EXAMEN - 40 minutes"],
    })
    expect(read("Compilation", ["Examen (seconde session)"]).labels).toEqual([
      "Rattrapage",
    ])
  })

  it("takes a whole day of exams for a period", () => {
    expect(read("Examens S7", [], "EA-S101").type).toBe(EventType.EXAM)
    expect(read("Examens S7").type).toBe(EventType.EXAM)
    expect(read("Examens S7", [], "EA-S101", 10).type).toBe(EventType.CLASS)
    expect(read("EXAMENS S6 résa salles", [], "EA-S101", 10).type).toBe(
      EventType.CLASS,
    )
  })

  it("labels a defence, which is not an exam", () => {
    expect(read("Projet barrage", ["Soutenance", "M2"])).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("débrief soutenances Projets S9").labels).toEqual([])
    expect(read("Forum des métiers").labels).toEqual([])
  })

  it.each([
    "Anglais contrôle continu",
    "Contrôle commande",
    "Correction DS - Géologie",
    "Préparation à la soutenance projet",
    "Consultation copies DS",
    "DSP sur composant programmable",
    "Période d'examen",
    "Rattrapage S7",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.CLASS)
  })

  it("trusts a title that says TP over the resource", () => {
    const { type, title } = read("TP Colloïdes", ["PCP7-TPABC", "TD"])
    expect(type).toBe(EventType.TP)
    expect(title).toBe("TP Colloïdes")
  })

  it("reads a cancelled class, not a word that looks like it", () => {
    expect(read("Physique", ["ANNULÉ", "CM"]).canceled).toBe(true)
    expect(read("ANNULEE - Conférence")).toMatchObject({
      title: "Conférence",
      canceled: true,
    })
    expect(read("Polynômes annulateurs").canceled).toBe(false)
  })
})
