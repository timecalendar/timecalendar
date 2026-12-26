import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univparisciteReader } from "./univpariscite-reader"

const read = (
  title: string,
  lines: string[] = ["L2 INFO"],
  location = "",
  hours = 2,
) =>
  univparisciteReader(
    fetcherCalendarEventFactory.build({
      title,
      start: new Date("2026-10-05T08:00:00Z"),
      end: new Date(Date.UTC(2026, 9, 5, 8 + hours)),
      description: lines.join("\n"),
      location,
    }),
  )

describe("univparisciteReader", () => {
  it("reads a class of ADE", () => {
    expect(
      read(
        "Algorithmique TD04",
        [
          "1700000000000",
          "Algorithmique TD04",
          "Info Edt3",
          "*DUPONT MARIE",
          "info_capacite_30",
        ],
        "B3-03_Blériot,B3-04_Blériot",
      ),
    ).toEqual({
      title: "Algorithmique",
      location: "B3-03, B3-04, Blériot",
      teachers: ["DUPONT MARIE"],
      type: EventType.TD,
      labels: [],
      groups: ["TD04", "Info Edt3"],
      notes: [],
    })
  })

  it("repairs a lost letter and keeps a word whole", () => {
    expect(read("Gestion de l?entreprise TD01").title).toBe(
      "Gestion de l'entreprise",
    )
    expect(read("Mise en ?uvre CM01").title).toBe("Mise en œuvre")
    expect(read("Méthodes de prévisio").title).toBe("Méthodes de prévisio")
  })

  it("does not take a remark for a group", () => {
    expect(
      read("Algorithmique TD04", ["Décalage une heure plus tôt", "L2 INFO"]),
    ).toMatchObject({
      groups: ["TD04", "L2 INFO"],
      notes: ["Décalage une heure plus tôt"],
    })
  })

  it("reads a class of the dental faculty", () => {
    expect(
      read(
        "UE1 4A2 Sg ED1 Examen des photographies",
        ["Série G 4A", "SERVICE SANITAIRE"],
        "S26_Montrouge_31",
      ),
    ).toEqual({
      title: "Examen des photographies",
      location: "S26, Montrouge",
      teachers: [],
      type: EventType.TD,
      labels: [],
      groups: ["Série G 4A"],
      notes: ["UE1 - ED1", "SERVICE SANITAIRE"],
    })
  })

  it("reads a class of the law faculty", () => {
    expect(
      read(
        "TD AB01C234_A - Droit des contrats  avec Marie DUPONT + Paul MARTIN [RATTRAPAGE (MENU 2 et 3  BILI / LAS)] dans G 36 Serrure à carte",
        [
          "TD AB01C234_A - Droit des contrats \\r",
          "Intervenant : Marie DUPONT + Paul MARTIN\\r",
          "Mémo : RATTRAPAGE (MENU 2 et 3\\r",
          "BILI / LAS)",
        ],
        "G 36 Serrure à carte",
      ),
    ).toEqual({
      title: "Droit des contrats",
      location: "G 36",
      teachers: ["Marie DUPONT", "Paul MARTIN"],
      type: EventType.TD,
      labels: ["Rattrapage"],
      groups: ["MENU 2 et 3 BILI / LAS"],
      canceled: false,
      notes: [],
    })
  })

  it("reads an absence and a test of the law faculty", () => {
    const head = "CM AB01C234 - Droit social"
    expect(
      read(`***ABSENCE*** ${head}  avec Marie DUPONT`, [
        "***ABSENCE***\\r",
        `${head} \\r`,
        "Intervenant : Marie DUPONT",
      ]),
    ).toMatchObject({ title: "Droit social", canceled: true })
    expect(
      read(`${head}  [GALOP D'ESSAI]`, [`${head} \\r`, "Mémo : GALOP D'ESSAI"]),
    ).toMatchObject({ type: EventType.EXAM, notes: ["GALOP D'ESSAI"] })
  })

  it.each([
    ["Relation d'aide TD2 / S4 /MD", "Relation d'aide"],
    ["Anglais G4.1 - ZOOM", "Anglais"],
    ["Négociation Groupe BI.2TP.2", "Négociation"],
    ["Management CM01 - M. DUPONT", "Management"],
    ["Etudes Marketing*", "Etudes Marketing"],
    ["DST R1-05 Bases de données", "R1-05 Bases de données"],
    // Two groups: neither goes alone.
    [
      "Montage vidéo GR B_ Anglais Groupe A",
      "Montage vidéo GR B_ Anglais Groupe A",
    ],
    ["Négociation_ Marie DUPONT*", "Négociation"],
    // Only a code would be left, or the end is part of the name.
    ["R3 TD", "R3 TD"],
    ["Chimie organique 2", "Chimie organique 2"],
    ["Groupe d'analyse de la pratique", "Groupe d'analyse de la pratique"],
    ["Management CM01 - Yves MARTIN", "Management CM01 - Yves MARTIN"],
  ])("shows %s as %s", (title, expected) => {
    expect(read(title, ["DUPONT MARIE"]).title).toBe(expected)
  })

  it.each([
    "CHIM ECP",
    "ISIC A",
    "DLPC",
    "CHARGE DE COURS",
    "SERVICE SANITAIRE",
    "RESERVATIONS PONCTUELLES",
    "*LMR NV",
    "MIAGE FA",
    "L1 CUPGE",
    // One word without a mark: a surname or anything else.
    "DUPONT",
  ])("does not show %s as a teacher", (line) => {
    expect(read("Algèbre", [line]).teachers).toEqual([])
  })

  it.each([
    "Algèbre - Examen",
    "Algèbre Cc",
    "Probas - DS - 1/3 temps",
    "Algèbre CC-",
    "Algèbre CC 2",
    "Algèbre temps majoré",
    "Contrôle de gestion - Examen",
    "Eval Sport et société TD01 à TD04",
    "5A2 CSCT ECRIT 1ère session",
  ])("reads %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "Contrôle de gestion TD1",
    "UE6 2A1 CM Examen exo-buccal",
    "UE5 5A2 CM Préparation à l'oral du CSCT",
    "DFASO1 EXAMENS PREMIÈRE SESSION",
    "Méthodologie ( DST- DEASS - DMG ) TD1 / S2",
    "3A - Rattrapage TP",
    "Mécanique 2 TD02 COLLE",
    "Jury 2",
    "SAE Enquête - Soutenances",
    "Algèbre - Rattrapages",
  ])("does not read %s as an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("reads a test without a course only when it is short", () => {
    expect(read("CC BUT 1 FI", [], "B3-03_Blériot").type).toBe(EventType.EXAM)
    expect(read("CC BUT 1 FI").type).toBe(EventType.EXAM)
    expect(read("CC BUT 1 FI", [], "B3-03_Blériot", 10).type).not.toBe(
      EventType.EXAM,
    )
  })

  it("does not show the students of a small group", () => {
    const lines = ["BI 1 TP1", "MARTIN P.", "DURAND Anna", "DUPONT MARIE"]
    expect(read("Négociation Groupe BI.1 TP.1", lines)).toMatchObject({
      teachers: ["DUPONT MARIE"],
      groups: ["BI 1 TP1"],
      notes: [],
    })
    // The dental faculty writes some of its teachers this way.
    expect(
      read("UE4 5A2 SE Sab Cas cliniques", ["Série A 5A", "MARTIN P"]),
    ).toMatchObject({
      title: "Cas cliniques",
      teachers: ["MARTIN P"],
      notes: ["UE4 - SE"],
    })
  })

  it("does not show the number of seats or the same group twice", () => {
    expect(
      read("Études G2", ["BI 2 FI 26-27- Groupe 2", "50 personnes"]).groups,
    ).toEqual(["BI 2 FI 26-27- Groupe 2"])
  })

  it("reads every way to write a room", () => {
    expect(
      read(
        "Algèbre",
        [],
        "281F_Halle (30p),054A_Condorcet-24,704 J_Sts Pères_7ème,Sts Pères - 5 - Cordier - E - 32,salle à trouver",
      ).location,
    ).toBe(
      "281F, Halle / 054A, Condorcet / 704 J (7ème), Cordier E (5ème), Sts Pères / salle à trouver",
    )
  })
})
