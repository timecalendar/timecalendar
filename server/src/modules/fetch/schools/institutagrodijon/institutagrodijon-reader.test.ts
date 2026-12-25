import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { institutagrodijonReader } from "./institutagrodijon-reader"

const read = (
  title: string,
  description = "",
  location = "DEM_100",
  hours = 2,
) => {
  const start = new Date("2026-01-05T08:00:00Z")
  const end = new Date(start.getTime() + hours * 3_600_000)
  return institutagrodijonReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start,
      end,
    }),
  )
}

describe("institutagrodijonReader", () => {
  it("reads the groups and the teacher, and drops the stamp", () => {
    expect(
      read(
        "Statistiques",
        '1679917140001\n1A_TC_5\nFoodPack\n"DE LA RUE Jean-Paul "\nMARTIN  Anne',
        "DEM_405,DEM_102",
      ),
    ).toEqual({
      title: "Statistiques",
      location: "DEM_102, DEM_405",
      teachers: ["DE LA RUE Jean-Paul", "MARTIN Anne"],
      type: EventType.CLASS,
      labels: [],
      groups: ["1A_TC_5", "FoodPack"],
      notes: [],
    })
  })

  it.each(["Intervenant Extérieur", "VISITE Usine", "Prévoir une blouse"])(
    "leaves %s in the notes",
    (line) => {
      const reading = read("Marketing", line)
      expect(reading.teachers).toEqual([])
      expect(reading.groups).toEqual([])
      expect(reading.notes).toEqual([line])
    },
  )

  it.each([
    ["TD BBM-104", "BBM-104", EventType.TD],
    ["CM MIC-101 2h", "MIC-101", EventType.CM],
    ["Sécurité Chimique TP", "Sécurité Chimique", EventType.TP],
    ["UE4 Module 2 (L)", "UE4 Module 2", EventType.CM],
    ["UE4 - Practical - Room TP Formu", undefined, EventType.TP],
    ["UE 2 Mod 2 (L+T)", undefined, EventType.CLASS],
    ["PROC'IDé **", "PROC'IDé", EventType.CLASS],
    ["TP", undefined, EventType.TP],
  ])("reads the type of %s", (title, name, type) => {
    const reading = read(title)
    expect(reading.title).toBe(name ?? title)
    expect(reading.type).toBe(type)
  })

  it("moves the codes of a title to the notes, once", () => {
    const biology = read("TP BIF-101 gr 16b", "CyPI 2A_16b_Agro")
    expect(biology.title).toBe("BIF-101")
    expect(biology.notes).toEqual([])

    const farm = read("UE10 - Systèmes d'élevage")
    expect(farm.title).toBe("Systèmes d'élevage")
    expect(farm.notes).toEqual(["UE10"])
    expect(read("8.2 - Bases de données").notes).toEqual([])
  })

  it.each([
    "CC BC-103",
    "Evaluations S5",
    "Evaluations 2ème session S7",
    "Contrôle module Viticulture",
    "Unit 3 Module 2 FINAL ASSESSMENT",
    "Test Anglais",
    "Session 2 statistiques",
  ])("sees an exam in %s", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "Contrôle de Gestion",
    "Alimentation et Evaluation des Risques",
    "Evaluation Sensorielle",
    "Visite DS Smith",
    "prépa TOEIC",
    "Epreuve des 24 heures - Restitution",
  ])("sees no exam in %s", (title) => {
    const reading = read(title)
    expect(reading.title).toBe(title)
    expect(reading.type).toBe(EventType.CLASS)
  })

  it("tells the projects from the courses about projects", () => {
    expect(read("Pr C FoodPack").type).toBe(EventType.PROJECT)
    expect(read("UE7 - Projet d'ingénieur - Marketing").type).toBe(
      EventType.PROJECT,
    )
    expect(read("Project management").type).toBe(EventType.CLASS)
    expect(read("Gestion de Projet").type).toBe(EventType.CLASS)
  })

  it("does not take a defence or a whole week of tests for an exam", () => {
    const defence = read("Final oral defense")
    expect(defence.type).toBe(EventType.CLASS)
    expect(defence.labels).toEqual(["Soutenance"])
    expect(read("Evaluations S5", "", "DEM_100", 10).type).toBe(EventType.CLASS)
  })

  it("does not name the student of a defence", () => {
    const reading = read("Soutenance - Marie DUPONT - 105 Demeter")
    expect(reading.title).toBe("Soutenance - 105 Demeter")
    expect(reading.teachers).toEqual([])
  })

  it.each([
    ["M. DUPONT - Emballage", ["M. DUPONT"], "Emballage"],
    ["DUPONT M. - Emballage", ["DUPONT M."], "Emballage"],
    ["M4 - Emballage - Marie DUPONT", ["Marie DUPONT"], "M4 - Emballage"],
    ["Vins rouges (M. Dupont, Maison Rouge)", ["M. Dupont"], undefined],
    [
      "UE4 Mod2 (L) - M. Dupont & P. Martin",
      ["M. Dupont", "P. Martin"],
      undefined,
    ],
    [
      "UE4 Mod2 (P) - Ch.Dupont - Room Zola",
      ["Ch.Dupont"],
      "UE4 Mod2 - Room Zola",
    ],
    ["UE 3 Mod 2 - M. Dupont (L)", ["M. Dupont"], "UE 3 Mod 2"],
    ["Élevage - Marie DUPONT (INRAE)", ["Marie DUPONT"], undefined],
    ["Anglais (Marie Dupont)", ["Marie Dupont"], "Anglais"],
    ["Cosmétique (Maison Rouge)", [], undefined],
    ["Langue - Sauf M. DUPONT", [], undefined],
    ["Dominante IDE", [], undefined],
    ["Procédés - ENILEA Poligny", [], undefined],
    ["Travail - Module SIQO", [], undefined],
    ["Travail - Intervention INAO", [], undefined],
  ])("reads the teachers written in %s", (title, teachers, name) => {
    const reading = read(title)
    expect(reading.teachers).toEqual(teachers)
    if (name) expect(reading.title).toBe(name)
  })

  it("moves the room at the end of a title to the empty place", () => {
    const title = "UE4 Mod3 (L) - Room EPC02"
    const moved = read(title, "", "")
    expect(moved.title).toBe("UE4 Mod3")
    expect(moved.location).toBe("EPC02")
    expect(read(title).location).toBe("DEM_100")
  })

  it("adds a label to the work done alone or online", () => {
    expect(read("Travail personnel").labels).toEqual(["En autonomie"])
    expect(read("Langue vivante (en distanciel)").labels).toEqual([
      "À distance",
    ])
  })
})
