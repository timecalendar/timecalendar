import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univeiffelReader } from "./univeiffel-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univeiffelReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
    }),
  )

describe("univeiffelReader", () => {
  it("reads the groups, the course, the teachers and the kind", () => {
    expect(
      read(
        "TD 7 - Comptabilité générale",
        [
          "L1 - TD7",
          "L1 - TD7",
          "Comptabilité générale",
          "DUPONT Marie",
          "LE GRAND MARTIN Jean paul",
          "TD",
        ],
        "3B999 (TD) VP",
      ),
    ).toEqual({
      title: "Comptabilité générale",
      location: "3B999",
      teachers: ["DUPONT Marie", "LE GRAND MARTIN Jean paul"],
      type: EventType.TD,
      labels: [],
      groups: ["L1 - TD7"],
      canceled: false,
      notes: [],
    })
  })

  it("never shows a kind, a course or a planner as a teacher", () => {
    const { teachers, type, notes } = read("Fabrication", [
      "E5GM",
      "UE Projet collectif",
      "MSD - Mécanique",
      "INTERVENANT à préciser",
      "vu avec Mme DUPONT",
      "201 pour 26/27",
      "TP Seul",
    ])
    expect(teachers).toEqual([])
    expect(type).toBe(EventType.TP)
    expect(notes).toEqual(["UE Projet collectif", "MSD - Mécanique"])
  })

  it.each([
    ["S1 CONTROLE A+B R1.02 - Fiscalité", "CONTROLE Fiscalité"],
    ["S2 D+E CONTROLE- R2.01- Economie", "CONTROLE Economie"],
    ["TP noté Cryptographie", "TP noté Cryptographie"],
    ["TP R9.01 Noté", "TP R9.01 Noté"],
    ["Evaluation Anglais", "Evaluation Anglais"],
    ["TOEIC BLANC R5.01 - TDA - Anglais", "TOEIC BLANC R5.01 Anglais"],
    ["Examen GRH", "Examen GRH"],
  ])("marks %s as an exam", (title, expected) => {
    const reading = read(title, ["TD"])
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.title).toBe(expected)
  })

  it.each([
    "TD Contrôle de gestion",
    "CONTROLE DE GESTION",
    "Evaluation des enseignements",
    "EVALUATION DE LA QUALITE",
    "Préparation aux soutenances",
    "Consultation des copies d'examen",
    "Rattrapage Optimisation",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title, ["TD"]).type).toBe(EventType.TD)
  })

  it.each([
    [
      "Vendre & convaincre-MS9-ABC-02",
      ["MS9-ABC-02"],
      "Vendre & convaincre",
      [],
    ],
    ["S3/TD LEA2 E1 Grammaire", ["LEA2 E1"], "Grammaire", []],
    [
      "R2.10 -TP4- Production_MMIm1",
      [],
      "Production",
      ["Module R2.10", "TP 4"],
    ],
    ["Gestion - TD2- S2_MMIm1", [], "Gestion", []],
    ["Programmation en C4", ["E3INFO"], "Programmation en C", ["C4"]],
    ["Signaux et systèmes TDm14", [], "Signaux et systèmes", ["TDm14"]],
    ["TP de chimie", [], "TP de chimie", []],
    ["TP sur projet", [], "TP sur projet", []],
    ["Optique PERS4", ["Autres Examens"], "Optique", ["Travail personnel 4"]],
    ["Optique (CM)", ["CM"], "Optique", []],
    ["Optique (CM)", ["TD"], "Optique (CM)", []],
  ])("cleans the title %s", (title, lines, expected, notes) => {
    const reading = read(title, lines)
    expect(reading.title).toBe(expected)
    expect(reading.notes).toEqual(notes)
  })

  it.each([
    ["2Soutenances option Robot", "TD"],
    ["Fil rouge", "Soutenance"],
    ["SAE_Soutenance_Robot", "EXAMEN"],
  ])("does not mark the defence %s as an exam", (title, kind) => {
    const { type, labels } = read(title, [kind])
    expect(type).toBe(EventType.CLASS)
    expect(new Set(labels)).toEqual(new Set(["Soutenance"]))
  })

  it.each([
    ["R3.11 Droit des contrats tdB", ["TDB"], "Droit des contrats"],
    ["R3.13 Développement - A", ["MMI9 - A"], "Développement"],
    ["Introduction au C", ["MMI9 - C"], "Introduction au C"],
    ["Mixage 3 - TD1 B", ["L3 MMS - TD1 B"], "Mixage 3"],
    ["TPc Mesure des sons", ["E3GM Groupe C"], "Mesure des sons"],
    ["S1/LEA1 A2 : Grammaire", ["LEA1 A2 (A/A)"], "Grammaire"],
    [
      "S3 LCE2 + DU CAPES ITALIEN TD Version",
      ["L2 LLCER - Italien"],
      "Version",
    ],
    ["UE 65 TD LM/PE - LITTERATURE", ["L3 LT - Lettres"], "LITTERATURE"],
    ["R3.03 Analyse TpB", ["TP Bêta"], "Analyse"],
    ["S6/LEA3-AA-AE Marketing", ["LEA3 AA-AE Espagnol GR3"], "Marketing"],
  ])("does not repeat a known group: %s", (title, lines, expected) => {
    const reading = read(title, lines)
    expect(reading.title).toBe(expected)
    expect(reading.groups).toEqual(lines)
  })

  it.each([
    ["TP 4 Labo optique (P. Martin)", "Labo optique", "P. Martin"],
    ["Analyse filmique - CM - P. MARTIN -", "Analyse filmique", "P. MARTIN"],
    ["Audit P.Martin", "Audit", "P.Martin"],
  ])("reads the teacher of the title %s", (original, title, teacher) => {
    expect(read(original)).toMatchObject({ title, teachers: [teacher] })
    expect(read(original, ["DUPONT Marie"]).teachers).toEqual(["DUPONT Marie"])
  })

  it("does not repeat the title in a shorter form", () => {
    expect(
      read("Energie mécanique 1", ["Energie en Méca.", "Energie S1"]).notes,
    ).toEqual([])
    expect(read("Procédés", ["Procédés de fabrication"]).notes).toEqual([
      "Procédés de fabrication",
    ])
  })

  it("keeps a group that only the title gives", () => {
    expect(read("TD Droit du sport G2", ["TD"]).groups).toEqual(["G2"])
    expect(read("TD Droit du sport G2", ["L2 MS G2", "TD"]).groups).toEqual([
      "L2 MS G2",
    ])
  })

  it("marks a class online only when the place says so", () => {
    expect(read("Anglais", [], "Classe virtuelle").labels).toEqual([
      "À distance",
    ])
    expect(read("Anglais - en distanciel").labels).toEqual(["À distance"])
    expect(read("Anglais", [], "Salle / Distanciel").labels).toEqual([])
    expect(read("Anglais - CM - ZOOM")).toMatchObject({
      title: "Anglais",
      labels: ["À distance"],
    })
  })

  it("removes the equipment and the rooms that do not exist", () => {
    expect(
      read(
        "Anglais",
        [],
        "2B999 (40 Places) V.P, Salle fictive, Salle à définir",
      ).location,
    ).toBe("2B999")
    expect(read("Anglais", [], "ERA 999 (yoga)").location).toBe(
      "ERA 999 (yoga)",
    )
  })

  it("cancels a class, but not one moved to another day", () => {
    const canceled = read("*** Séance Annulée *** R3.10 - Culture -TD2-mmim2")
    expect(canceled.canceled).toBe(true)
    expect(canceled.title).toBe("Culture")
    expect(read("*** Séance Reportée *** Culture").canceled).toBe(false)
  })
})
