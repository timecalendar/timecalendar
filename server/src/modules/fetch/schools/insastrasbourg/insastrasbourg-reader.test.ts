import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { insastrasbourgReader } from "./insastrasbourg-reader"

const read = (title: string, description: string[] = [], location = "") =>
  insastrasbourgReader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location,
    }),
  )

describe("insastrasbourgReader", () => {
  it("reads the type, the session, the groups and the teacher", () => {
    expect(
      read(
        "Hydraulique TD Gr1 (9)",
        [
          "1234567890123",
          "GC3-Gr1 (24)",
          "DUPONT Marie",
          "Hydraulique",
          "GC3",
          "MASTER Génie civil",
        ],
        "C117 (39) VP",
      ),
    ).toEqual({
      title: "Hydraulique",
      location: "C117",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["GC3-Gr1"],
      notes: ["Séance 9"],
    })
  })

  it("never shows a student or a club member as a teacher", () => {
    expect(
      read("Hydraulique C", [
        "GC3 (52)",
        "DUPONT Marie",
        "Hydraulique",
        "MARTIN Paul",
      ]).teachers,
    ).toEqual(["DUPONT Marie"])
    expect(
      read("Soirée des clubs", ["BDE 2025 - DUPONT Marie (présidente)"])
        .teachers,
    ).toEqual([])
  })

  it("keeps the people of a meeting out of the teachers", () => {
    const { teachers, notes } = read("Conseil de département", [
      "DUPONT Marie",
      "MARTIN Paul",
      "CONSEILS",
    ])
    expect(teachers).toEqual([])
    expect(notes).toEqual(["Participants : DUPONT Marie, MARTIN Paul"])
  })

  it.each([
    ["Hydraulique C (3)", EventType.CM],
    ["Hydraulique TP GrA1", EventType.TP],
    // "P" is an option here, the type is before it.
    ["Hydraulique TP Gr2 P", EventType.TP],
    ["Hydraulique P Gr2", EventType.PROJECT],
    ["Hydraulique - Contrôle", EventType.EXAM],
    ["Hydraulique - Correction contrôle", EventType.CLASS],
    ["Contrôle qualité", EventType.CLASS],
    ["Contrôle de gestion", EventType.CLASS],
  ])("reads the type of %s", (title, type) => {
    expect(read(title, ["GC3 (52)"]).type).toBe(type)
  })

  it("gives the name of the course for its initials", () => {
    expect(
      read("RDM C (3)", ["GC3 (52)", "Résistance des matériaux", "GC3"]).title,
    ).toBe("Résistance des matériaux")
  })

  it("keeps a title that has no mark", () => {
    expect(read("Accueil des nouveaux élèves", ["STH1A (30)"]).title).toBe(
      "Accueil des nouveaux élèves",
    )
  })

  it("says that some students have more time", () => {
    expect(
      read("Hydraulique - Contrôle (tiers temps)", ["GC3 (52)"]),
    ).toMatchObject({
      title: "Hydraulique",
      type: EventType.EXAM,
      labels: ["Tiers temps"],
    })
  })

  it("cancels the class and hides the sick leave", () => {
    expect(
      read("CM_$_XX_du 01 au 05/01_Hydraulique_GC3", [
        "GC3 (52)",
        "DUPONT Marie",
        "Congé maladie",
      ]),
    ).toEqual({
      title: "Hydraulique",
      teachers: [],
      type: EventType.CLASS,
      groups: ["GC3"],
      canceled: true,
      notes: [],
    })
  })

  it("never falls back on the title of a sick leave", () => {
    expect(
      read("CM_$_XX_du 01 au 05/01_HY TD_GC3 Gr2", ["Congé maladie", "GC3"]),
    ).toMatchObject({
      title: "Cours annulé - HY",
      type: EventType.TD,
      groups: ["GC3 Gr2"],
    })
    expect(
      read("CM_$_XX_du 01 au 05/01_Hydraulique GC3 A2", ["GC3"]),
    ).toMatchObject({ title: "Hydraulique", groups: ["GC3 A2"] })
    expect(read("CM_$_XX", ["Congé maladie"]).title).toBe("Cours annulé")
  })

  it("lists the classes next to a group that is not one", () => {
    expect(
      read("Hydraulique C", ["Syracuse", "DUPONT Marie", "GT2", "GC2"]).groups,
    ).toEqual(["Syracuse", "GT2", "GC2"])
  })

  it("keeps the session and the halves behind an option", () => {
    expect(read("Topographie 3 TP Gr2 P (17')").notes).toEqual(["Séance 17"])
    expect(read("Béton TD ATE A1+A2", ["GC5 ATE (20)"]).groups).toEqual([
      "GC5 ATE",
      "A1+A2",
    ])
  })

  it("does not take the student of a second exam for a teacher", () => {
    const { teachers } = read("Examen de substitution", [
      "DUPONT Marie",
      "MIQ3",
      "MARTIN Paul",
    ])
    expect(teachers).toEqual(["DUPONT Marie"])
  })

  it("reads a third of the time and keeps a word whole", () => {
    expect(read("Optique Contrôle - 1/3")).toMatchObject({
      title: "Optique",
      labels: ["Tiers temps"],
      notes: [],
    })
    expect(read("Présoutenance de projet").title).toBe(
      "Présoutenance de projet",
    )
  })

  it("does not take the 2 of GT2 for the group 2", () => {
    expect(
      read("Hydraulique - Gr2", ["DUPONT Marie", "Hydraulique", "GT2"]).groups,
    ).toEqual(["GT2", "Gr2"])
  })

  it("takes the size out of a group", () => {
    expect(
      read("Hydraulique TP", ["AI2 - Parcours G (5) GrA1"]).groups,
    ).toEqual(["AI2 - Parcours G GrA1"])
  })

  it("does not repeat the name of the course", () => {
    expect(
      read("LV-1 Anglais S2 TD", [
        "GC3 (52)",
        "DUPONT Marie",
        "LV1 Anglais S2",
        "LV1 Anglais S2 (13h30-15h30)",
        "LV1 Anglais S2 STH1B",
        "S1",
        "Langues vivantes",
      ]).notes,
    ).toEqual(["Langues vivantes"])
    expect(read("Hydraulique P Gr3 + 2.2 - Autonomie").notes).toEqual([])
  })

  it.each([
    ["Projet Pont - Soutenances", EventType.PROJECT],
    ["Hydraulique TP Gr1 SOUTENANCES", EventType.CLASS],
  ])("does not read the defence %s as an exam", (title, type) => {
    expect(read(title, ["GC3 (52)"])).toMatchObject({
      type,
      labels: ["Soutenance"],
      notes: [],
    })
  })

  it("does not say that a class in a room is at a distance", () => {
    const labelsIn = (room: string) =>
      read("Optique E-learning", [], room).labels
    expect(labelsIn("C117 (39)")).toEqual([])
    expect(labelsIn("")).toEqual(["À distance"])
  })

  it.each([
    ["C117 (39),C118 (39) VP+Visio", "C117, C118"],
    ["Z - Lycée Voisin (68)", "Lycée Voisin (68)"],
    ["Amphi Nord", "Amphi Nord"],
  ])("reads the room %s", (location, room) => {
    expect(read("Hydraulique C", [], location).location).toBe(room)
  })
})
