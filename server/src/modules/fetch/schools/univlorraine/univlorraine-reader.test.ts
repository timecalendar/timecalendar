import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univlorraineReader } from "./univlorraine-reader"

const read = (title: string, description = "", location = "") =>
  univlorraineReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univlorraineReader", () => {
  it("reads the group and the teacher among the lines of ADE", () => {
    expect(
      read(
        "TD 3 EMME: Mécanique des fluides II",
        "TD 3 EMME\nTD 3 EMME\nTP groupe 05 (EMME)\nCM Responsabilité globale\nChariot 03\nDUPONT Marie",
        "Haute Malgrange_F 113,Technopole_BN3-010 (36pl)",
      ),
    ).toEqual({
      title: "Mécanique des fluides II",
      location: "Haute Malgrange - F 113, Technopole - BN3-010",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["TD 3 EMME", "TP groupe 05 (EMME)"],
      canceled: false,
      notes: [],
    })
  })

  it.each([
    "GC Promo",
    "NPA Promo",
    "TD Marketing",
    "LP MGC Contrôle de gestion (FI)",
    "SEMESTRE 7 MECANIQUE",
    "Archis",
    "Projets étudiants",
    "Enseignant 1",
  ])("does not take %s for a teacher", (line) => {
    expect(read("Anglais", line).teachers).toEqual([])
  })

  it.each([
    ["CM UE 712 Réseaux", "Réseaux", "UE 712", EventType.CM],
    ["TP : 807.1 Contrôle qualité", "Contrôle qualité", "807.1", EventType.TP],
    ["TPL UE 904 Anglais", "Anglais", "UE 904", EventType.TP],
    [
      "CM M.IS 714 Interv. en ergonomie : de la théorie aux outils",
      "Interv. en ergonomie : de la théorie aux outils",
      "M.IS 714",
      EventType.CM,
    ],
    [
      "R1.02 TD Droit des affaires",
      "Droit des affaires",
      "R1.02",
      EventType.TD,
    ],
    ["PRJ UE 716 Intégration 2", "Intégration 2", "UE 716", EventType.PROJECT],
  ])("reads the code of %s", (title, name, code, type) => {
    expect(read(title)).toMatchObject({
      title: name,
      type,
      notes: [`Code : ${code}`],
    })
  })

  it.each([
    ["Probabilités et Statistiques - CM", "Probabilités et Statistiques"],
    ["Analyse Numérique 2 - TP G1D.2", "Analyse Numérique 2"],
    ["CM Automatique : systèmes continus", "Automatique : systèmes continus"],
    [".TP 09 M3: Conception & fabrication I", "Conception & fabrication I"],
    ["SAE 1.3 TP Construire une posture", "SAE 1.3 Construire une posture"],
  ])("cleans the title %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it.each([
    "5.4.M1 TD4 MSS",
    "5.3.M2 - EXAMEN MCT TD4",
    "D.S Chimie n°2",
    "DS 30 mn +CM Physique quantique",
    "Course en cours, pas de DS, pas de TP",
    "Tutorat Mathématiques 2A",
  ])("keeps the title %s", (title) => {
    expect(read(title, "DUPONT Marie").title).toBe(title)
  })

  it("removes the initials of the teacher, and only them", () => {
    const title = "ME711 - Enseigner le français - MDU"
    expect(read(title, "DUPONT Marie").title).toBe("Enseigner le français")
    expect(read(title, "MARTIN Paul").title).toBe("Enseigner le français - MDU")
    expect(read("CM Cartographie SIG", "DUPONT Marie").title).toBe(
      "Cartographie SIG",
    )
  })

  it("keeps the group that ADE does not have", () => {
    expect(read("Thermodynamique TD G1D.2", "1A G1D.2").notes).toEqual([])
    expect(read("Thermodynamique TD G1D.2").notes).toEqual(["TD G1D.2"])
  })

  it.each([
    ["PARTIEL - UE 713 Réseaux (+1/3 tps)", "Réseaux", []],
    ["DS 2 1h30 Francophone: Optique", "Optique", []],
    ["EXAMEN_TD groupe 5: Intro IA", "Intro IA", []],
    ["Thermodynamique - EXAMEN", "Thermodynamique", []],
    ["TD 2 EMME: Anglais TEST", "Anglais", []],
    ["R1.06 Examen Fiscalité", "Fiscalité", []],
    [
      "EXAM (1/3 temps) UE702 EC2 Cartographie",
      "Cartographie",
      ["Tiers temps"],
    ],
    ["SAE 1.2 ORAUX Comptabilité", "SAE 1.2 Comptabilité", ["Oral"]],
    [
      "5.2.M2 - RATTRAPAGES Tiers temps inclus",
      "5.2.M2 - RATTRAPAGES Tiers temps inclus",
      ["Rattrapage"],
    ],
    ["TOEIC", "TOEIC", []],
  ])("reads the exam %s", (title, expected, labels) => {
    expect(read(title)).toMatchObject({
      title: expected,
      type: EventType.EXAM,
      labels,
    })
  })

  it.each([
    ["SOUTENANCES PROJETS S7", EventType.PROJECT, "Soutenance"],
    ["TD 3 EMME: SOUTENANCE Culture", EventType.CLASS, "Soutenance"],
    ["RATTRAPAGES 1A S6", EventType.CLASS, "Rattrapage"],
  ])("gives %s a label and no exam", (title, type, label) => {
    expect(read(title)).toMatchObject({ type, labels: [label] })
  })

  it.each([
    ["Examen écrit Métrologie", "Examen écrit"],
    ["Epreuve Supplémentaire: Optique", "Epreuve Supplémentaire"],
    ["Optique - Test de novembre", "Test de novembre"],
  ])("keeps what the exam is in %s", (title, note) => {
    expect(read(title, "CM M3").notes).toEqual([note])
  })

  it("does not repeat the group or the course of the exam", () => {
    const { groups, notes } = read(
      "DS M3: Optique",
      "CM M3\nTD UE702 EC2 Du concept au plan",
    )
    expect(groups).toEqual(["CM M3"])
    expect(notes).toEqual([])
  })

  it.each([
    "Course en cours, pas de DS, pas de TP",
    "CM 1h30 (apres exam) Physique quantique",
    "Test de positionnement",
    "Test Anglais",
    "CM : 807.1 Contrôle qualité",
    "Réunion obligatoire Evaluation des enseignements",
    "5.3.M2 REVISIONS ANAT",
    "R1.13 Expression orale",
    "CM Maintenance (évalué par QCM)",
    "Rattrapage TD Optique",
  ])("does not take %s for an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it.each([
    "ANNULÉ TD1 UE 714 Logique",
    "SÉANCE ANNULÉE TD1 UE 714 Logique",
    "TD1 UE 714 Logique ANNULÉ",
  ])("reads the cancelled class %s", (title) => {
    expect(read(title)).toMatchObject({ title: "Logique", canceled: true })
  })

  it("reads the classes at a distance and the mixed ones", () => {
    expect(read("CM Optique", "", "En direct à distance").labels).toEqual([
      "À distance",
    ])
    expect(
      read("DUPONT  groupe 2 CM/td: Développement durable", "DUPONT Marie"),
    ).toMatchObject({
      title: "Développement durable",
      type: EventType.CLASS,
      labels: ["CM-TD"],
      notes: ["groupe 2 CM/td"],
    })
  })

  it("drops the messages of the planners", () => {
    const { notes, teachers } = read(
      "DS Optique",
      [
        "DUPONT Marie",
        "initialement prévu le 5 novembre à 10h00",
        "MARTIN Absent (mail du 28 mars)",
        "- Le 10 Nov, Paul Martin <paul@example.org> a écrit :",
        "Bonjour,",
        "Nous allons déplacer le DS.",
        "Paul",
      ].join("\n"),
    )
    expect(teachers).toEqual(["DUPONT Marie"])
    expect(notes).toEqual([])
  })
})
