import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univartoisReader } from "./univartois-reader"

const read = (title: string, description = "", location = "") =>
  univartoisReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univartoisReader", () => {
  it("reads the note, the groups and the teachers", () => {
    expect(
      read(
        "TD2 EC 9.S2 Géographie",
        [
          "Apporter un atlas",
          "#TRANSFERE#123456#02/12/2025#",
          "",
          "Planning - L1 Histoire TD2",
          "Semestre 2",
          "Dupont Marie",
          "De La Tour Jean-Paul",
          "Transféré",
        ].join("\n"),
        "C2.0.03,A.1.05 - AMPHI NORD",
      ),
    ).toEqual({
      title: "Géographie",
      location: "C2.0.03, A.1.05 - AMPHI NORD",
      teachers: ["Dupont Marie", "De La Tour Jean-Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["L1 Histoire TD2"],
      notes: ["EC 9.S2", "Apporter un atlas"],
    })
  })

  it("never shows a place, a group or a remark as a teacher", () => {
    const { teachers, notes } = read(
      "Physiologie",
      "Tennis De Table\n\nLicence Pro\nLa Capitainerie\nPréparation Journée",
    )
    expect(teachers).toEqual([])
    expect(notes).toEqual(["Tennis De Table"])
  })

  it.each([
    ["TD Atomistique G2", "Atomistique", ["G2"]],
    ["Groupe 5 TD Droit des sociétés", "Droit des sociétés", ["Groupe 5"]],
    ["TP Formulation (TP1A)", "Formulation", ["TP1A"]],
    ["R2.11 : Droit des contrats", "Droit des contrats", []],
    ["CM Prez SAE BC3", "Prez SAE BC3", []],
    ["Gestion de projet GB", "Gestion de projet GB", []],
    ["SAE 2.04 : Conception", "SAE 2.04 : Conception", []],
    ["Oral 1", "Oral 1", []],
    ["EVALUATION Latin G3", "EVALUATION Latin G3", ["G3"]],
  ])("cleans the title %s", (title, name, groups) => {
    expect(read(title)).toMatchObject({ title: name, groups })
  })

  it("does not add a group that the description already gives", () => {
    expect(read("Anglais - TP1", "\nBUT 1 TP1").groups).toEqual(["BUT 1 TP1"])
  })

  it.each([
    ["DS Mécanique", "", EventType.EXAM],
    ["Contrôle Version", "", EventType.EXAM],
    ["Prévisions - Contrôle TP2", "", EventType.EXAM],
    ["ORAL- DROIT PENAL", "", EventType.EXAM],
    ["Anglais TD1", "Evaluation 1 - 30 minutes\n\nL1 TD1", EventType.EXAM],
    ["DROIT CIVIL CC G5", "", EventType.CLASS],
    ["DROIT CIVIL CT", "", EventType.CLASS],
    ["Contrôle de gestion", "", EventType.CLASS],
    ["Maths Tutorat colle", "", EventType.CLASS],
    ["Rattrapage 11/03 Version", "", EventType.CLASS],
    ["Evaluer la condition physique", "", EventType.CLASS],
    ["Correction DS", "", EventType.CLASS],
    ["CONCOURS-METHODOLOGIE ORAL", "", EventType.CLASS],
  ])("reads the type of %s (%s)", (title, description, type) => {
    expect(read(title, description).type).toBe(type)
  })

  it.each([
    ["CM Semestre 3\nL2 TD1\nL2 TD2", EventType.CM],
    ["L2 TP3\nL2 INFO TP3", EventType.TP],
    ["L2 TD1\nL2 TD2", EventType.CLASS],
  ])("takes the type of the groups only when they agree", (groups, type) => {
    expect(read("Algorithmique", groups).type).toBe(type)
  })

  it("hides the name of a student who has extra time", () => {
    expect(
      read("EVALUATION TT Marie DUPONT", "SURVEILLANT M. MARTIN\n\nL1"),
    ).toEqual({
      title: "EVALUATION",
      location: "",
      teachers: [],
      type: EventType.EXAM,
      labels: ["Tiers temps"],
      groups: ["L1"],
      notes: [],
    })
  })

  it.each([
    ["Contrôle Méthodologie", "", EventType.EXAM, []],
    ["Epreuve Version", "", EventType.EXAM, []],
    ["Optique", "Tiers temps\n\nL1 TD1", EventType.EXAM, []],
    ["Soutenance SAE", "", EventType.CLASS, ["Soutenance"]],
    ["Rattrapage Optique", "", EventType.CLASS, ["Rattrapage"]],
  ])(
    "tells a test from the rest: %s (%s)",
    (title, description, type, labels) =>
      expect(read(title, description)).toMatchObject({ type, labels }),
  )

  it("reads the groups that only say CM, and keeps the CMI", () => {
    const { type, groups } = read("Optique", "\nCM\nL1 CMI\nSemestre 2")
    expect(type).toBe(EventType.CM)
    expect(groups).toEqual(["L1 CMI"])
    expect(read("TD Optique G1", "\nL1 CMI sem1").groups).toEqual([
      "L1 CMI sem1",
      "G1",
    ])
  })

  it("reads a remote class", () => {
    expect(read("Anglais", "", "==> DISTANCIEL <==")).toMatchObject({
      location: "À distance",
      labels: ["À distance"],
    })
    expect(read("Anglais", "", "G109,==> EN PRESENTIEL <==").location).toBe(
      "G109",
    )
  })

  it.each([
    ["Matériaux organiques TD1 (MD)", "Matériaux organiques"],
    ["Prévisions - DM", "Prévisions"],
    ["Prévisions - AB", "Prévisions - AB"],
  ])("removes the initials of the teacher from %s", (title, expected) => {
    expect(read(title, "\n\nL3 A\nDupont Marie").title).toBe(expected)
  })

  it("shows no course and no mark of the planners as a group", () => {
    expect(
      read(
        "CM Droit de la famille",
        "\n\nCM Droit de la famille\nL1 LEA Pop Globale CM*",
      ).groups,
    ).toEqual(["L1 LEA Pop Globale CM"])
  })
})
