import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univbretagnesudReader } from "./univbretagnesud-reader"

const read = (title: string, description = "", location = "") =>
  univbretagnesudReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univbretagnesudReader", () => {
  it("reads the course, the room, the groups and the teachers", () => {
    expect(
      read(
        "[TD gr1] - Simulation de gestion",
        "M1 GEST (32)\nDupont M.\nDe La Tour Jean-Paul",
        "L-PQT.2.8 Malte (40)",
      ),
    ).toEqual({
      title: "Simulation de gestion",
      location: "Malte (PQT.2.8, Lorient)",
      teachers: ["Dupont M.", "De La Tour Jean-Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["TD gr1", "M1 GEST"],
      notes: [],
    })
  })

  it("never shows a group, an option or a service as a teacher", () => {
    const { teachers } = read(
      "Droit",
      [
        "Parcours Littoral",
        "Option Gestion",
        "Double Licence",
        "Langues Vivantes",
        "Anonyme",
        "Service Planning",
        "LP DPCS - Gr 1",
      ].join("\n"),
    )
    expect(teachers).toEqual([])
    expect(read("Droit", "Dupont Docteur").teachers).toEqual(["Dr Dupont"])
  })

  it.each([
    ["CC1 Droit des affaires", []],
    ["CI Informatique 1/3 Tps", ["Tiers temps"]],
    ["Examen Statistique session 2", ["Rattrapage"]],
    ["CONTROLE COMPTA", []],
    ["BIO 1319 Contrôle", []],
    ["TOIEC BLANC", []],
    ["grand oral", ["Oral"]],
    ["Examen - Droit public - ORAL", ["Oral"]],
    ["[distanciel] Certification finale", ["À distance"]],
  ])("marks %s as an exam", (title, labels) => {
    expect(read(title)).toMatchObject({ type: EventType.EXAM, labels })
  })

  it.each([
    ["INNOVATION CC TD", EventType.TD],
    ["Correction examen Droit", EventType.CLASS],
    ["Préparation aux examens", EventType.CLASS],
    ["Contrôle de gestion CM", EventType.CM],
    ["Contrôle moteur et âges de la vie", EventType.CLASS],
    ["CONTRÔLE DE GESTION SOCIAL", EventType.CLASS],
    ["Soutenance de stage", EventType.CLASS],
    ["Rattrapage S3 VENTE", EventType.CLASS],
    ["Anglais S1 TDC", EventType.CLASS],
  ])("does not mark %s as an exam", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it("moves the code of the course to the notes", () => {
    expect(read("STA2105 Probabilités - CM")).toMatchObject({
      title: "Probabilités",
      type: EventType.CM,
      notes: ["STA2105"],
    })
  })

  it("keeps a title that ends with capitals", () => {
    expect(read("Economie et Société GB").title).toBe("Economie et Société GB")
  })

  it.each([
    ["Anglais TD 2", "Dupont M.", ["TD 2"]],
    ["TD5 Economie S1", "CPGE 1\nN", ["TD5", "CPGE 1", "N"]],
    [
      "Anglais M1 INFO G2",
      "M1-INFO_1\nM1-INFO_2",
      ["G2", "M1-INFO_1", "M1-INFO_2"],
    ],
    ["S3 - TD2 + TD1 Anglais", "L2", ["TD2", "TD1", "L2"]],
    // The description already has it.
    ["[TD3] - Windows", "CDA S7-TD3", ["CDA S7-TD3"]],
    ["TD5 Droit", "G5", ["G5"]],
    ["Comptabilité Gr6", "GEA1 Groupe 6", ["GEA1 Groupe 6"]],
    ["BIM TPA", "GCA S5-TPa1\nGCA S5-TPa2", ["GCA S5-TPa1", "GCA S5-TPa2"]],
    ["Chimie TD G2 (GB) (36)", "PS (5)", ["TD G2", "PS"]],
  ])("keeps the group of the title %s", (title, lines, groups) => {
    expect(read(title, lines).groups).toEqual(groups)
  })

  it.each([
    ["soutenance Marie DUPONT", "soutenance"],
    ["Soutenance Dupont", "Soutenance"],
    ["Aménagement Examens : M. Dupont", "Aménagement Examens"],
    ["Soutenance Projet", "Soutenance Projet"],
  ])("does not name the student in %s", (title, shown) => {
    expect(read(title).title).toBe(shown)
  })

  it("shows the label of a defence and of a second try", () => {
    expect(read("Soutenance de stage").labels).toEqual(["Soutenance"])
    expect(read("Préparation soutenance").labels).toEqual([])
    expect(read("Rattrapage S3 VENTE").labels).toEqual(["Rattrapage"])
  })

  it("leaves no dash where the group was", () => {
    expect(read("Recherche documentaire - G1").title).toBe(
      "Recherche documentaire",
    )
  })

  it.each([
    ["S 207 V-DSEG (54)", "S 207 (DSEG, Vannes)"],
    ["L-LC-Salle 1 (40)", "LC-Salle 1 (Lorient)"],
    ["V-B 122,V-B 123", "B 122 (Vannes), B 123 (Vannes)"],
    ["salle fictive", ""],
  ])("reads the room %s", (location, expected) => {
    expect(read("Droit", "", location).location).toBe(expected)
  })
})
