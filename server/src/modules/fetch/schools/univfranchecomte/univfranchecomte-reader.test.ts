import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univfranchecomteReader } from "./univfranchecomte-reader"

const read = (title: string, description = "", location = "") =>
  univfranchecomteReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univfranchecomteReader", () => {
  it("reads remarks, groups, teachers and the type on the last line", () => {
    expect(
      read(
        "UE2.3.2 Audition : Sémiologie des pathologies",
        "Voies visuelles\nCCO1 - Promotion\nLD2*\nLD2**\nDUPONT MARIE\nDE LA TOUR JEAN-PAUL\nCM",
        "Amphi Dalloz (120 places),* Amphi Croisot",
      ),
    ).toEqual({
      title: "Audition : Sémiologie des pathologies",
      location: "Amphi Dalloz, Amphi Croisot",
      teachers: ["DUPONT MARIE", "DE LA TOUR JEAN-PAUL"],
      type: EventType.CM,
      labels: [],
      groups: ["CCO1 - Promotion", "LD2"],
      notes: ["Voies visuelles", "Code : UE2.3.2"],
    })
  })

  it("reads a teacher written before the groups", () => {
    const { teachers, groups } = read(
      "Mathématiques",
      "DUPONT MARIE\nM2 PE MEEF TP, Lons\nTP",
    )
    expect(teachers).toEqual(["DUPONT MARIE"])
    expect(groups).toEqual(["M2 PE MEEF TP, Lons"])
  })

  it.each([
    "PREPARATION CONCOURS EXTERNES",
    "BBCP CDV",
    "LP DSMS",
    "TD PASS",
    "NUTRITION MINERALE",
    "EXAMEN OBLIGATOIRE",
    "DU Médiation Socio-culturelle",
    "Parcours ESE",
    "Classe Mobile",
    "Formateur non encore défini",
  ])("does not take %s for a teacher", (line) => {
    expect(read("Biologie", `${line}\nTD`).teachers).toEqual([])
  })

  it.each([
    ["TUTORAT Droit pénal (DUPONT Marie)", "TUTORAT Droit pénal"],
    ["Topographie (MARTIN PAUL)", "Topographie"],
    ["Géomatique BERNARD Luc GEOTEC TP", "Géomatique GEOTEC"],
    ["L. BERNARD - UE5 EC2 S10 TP - Numérique", "Numérique"],
    ["L. BERNARD (PEMF) - UE2 EC3 FRANCAIS", "FRANCAIS"],
  ])("takes the teacher out of the title %s", (title, expected) => {
    expect(read(title, "BERNARD LUC\nTD").title).toBe(expected)
  })

  it.each([
    [
      "P3/CCO1 - UE Système nerveux - EC Anatomie",
      "Système nerveux - Anatomie",
    ],
    ["1UE75 : EC1-Statistiques appliquées", "Statistiques appliquées"],
    ["UE1- Droit des obligations", "Droit des obligations"],
    ["R312 | Développement Front", "Développement Front"],
    ["TD P3C-Physique", "Physique"],
    ["Fabrication mécanique - CM - AB", "Fabrication mécanique"],
    ["Fabrication mécanique TD", "Fabrication mécanique"],
  ])("cleans the title %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it.each([
    "UE3.1.1",
    "UE2.2 - CHU",
    "CCO1 - Examens",
    "SAE 301 | Projet",
    "SAÉ S1: 3 et 4 (2 groupes)",
    "Théorie des nombres A",
    "Création et design interactif (UI)",
  ])("keeps the title %s", (title) => {
    expect(read(title).title).toBe(title)
  })

  it("keeps the number of the group that was in the title", () => {
    expect(read("Automatismes TP5-A", "S1-C1\nTP")).toMatchObject({
      title: "Automatismes",
      groups: ["S1-C1"],
      notes: ["TP5-A"],
    })
  })

  it.each([
    ["CCF LD2 - Droit pénal 1h", "TD", []],
    ["1/3 tps CCI - Droit pénal 30 min", "TD", ["Tiers temps"]],
    ["SECONDE CHANCE - Biochimie", "Examen", ["Rattrapage"]],
    ["Vibrations - CC", "TP", []],
    ["TOEIC Blanc", "", []],
    ["P3 - Examen - UE Préparation au concours Session 2", "", []],
    ["CCF-Anglais (oral 10 minutes)", "Examen", ["Oral"]],
    ["CCO2 - Examens - Emargement", "Examen", []],
    ["Chimie", "Contrôle continu\nTD", []],
  ])("reads the exam %s", (title, description, labels) => {
    const reading = read(title, description)
    expect(reading).toMatchObject({ type: EventType.EXAM, labels })
  })

  it.each([
    // Days in the company, that ADE has under "Examen".
    ["Alternance", "Examen"],
    ["Consultation de copies CCI Pénal", "TD"],
    ["correction Galop d'essai", "Examen"],
    ["Période d'examens (semestre 2)", ""],
    ["Bilan, évaluation langage oral", "TD"],
    ["Soirée-débat : Contrôle coercitif", ""],
    ["Entraînements aux oraux", "TD"],
    ["CC5 TP1 ESE", "TP"],
    ["UE6.3 Stages", "Soutenance"],
    ["Présentation alternance", "DS_S5_Bat_bec_tp\nTD"],
  ])("does not take %s for an exam", (title, description) => {
    expect(read(title, description).type).not.toBe(EventType.EXAM)
  })

  it("takes the group of the test for an exam", () => {
    expect(read("Mathématiques 2", "DS_S3_Alt\nTD")).toMatchObject({
      type: EventType.EXAM,
      groups: ["S3 Alt"],
    })
  })

  it("does not take a defence for an exam", () => {
    expect(read("UE6.2 Stages - Soutenances", "CM")).toMatchObject({
      type: EventType.CM,
      labels: ["Soutenance"],
    })
    expect(read("Soutenances de projets")).toMatchObject({
      type: EventType.PROJECT,
      labels: ["Soutenance"],
    })
  })

  it.each([
    ["Rattrapage Physique", ["Rattrapage"]],
    ["TUTORAT Droit pénal : révision 2nde chance", []],
    ["Réunion Seconde Chance", []],
  ])("reads the labels of the class %s", (title, labels) => {
    expect(read(title, "TD")).toMatchObject({ type: EventType.TD, labels })
  })

  it("reads a surname that ends with a point", () => {
    expect(read("Lecture", "DUPONT-MARTIN. MARIE\nTD").teachers).toEqual([
      "DUPONT-MARTIN MARIE",
    ])
  })

  it("reads a teacher who is only at the end of the title", () => {
    expect(read("Techniques de forage - DUPONT Marie TD")).toMatchObject({
      title: "Techniques de forage",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
    })
    expect(read("Anglais - TOEIC Blanc").teachers).toEqual([])
  })

  it("shows a group that is written in two ways once", () => {
    expect(read("Espagnol", "TD 03\nTD03\nTD").groups).toEqual(["TD 03"])
  })

  it("takes the faculty out of the title", () => {
    expect(
      read("Phonétique - UFR LETTRES (mutualisé CCO1)", "TD"),
    ).toMatchObject({
      title: "Phonétique (mutualisé CCO1)",
      notes: ["UFR LETTRES"],
    })
  })

  it("reads what follows the name of a teacher", () => {
    const lecture = "Marie DUC - Amphi NORD\nCM"
    expect(read("Phonétique", lecture)).toMatchObject({
      teachers: ["Marie DUC"],
      location: "Amphi NORD",
      notes: [],
    })
    expect(read("Phonétique", lecture, "B12")).toMatchObject({
      location: "B12",
      notes: ["Amphi NORD"],
    })
    expect(read("Phonétique", "Marie DUPONT - P6\nTD").notes).toEqual([])
  })

  it("reads the classes at a distance and without a teacher", () => {
    expect(
      read("Espagnol S9", "TD 01\nTD", "Moodle enseignement à distance").labels,
    ).toEqual(["À distance"])
    expect(read("P3 - UE Santé publique - Distanciel", "CM")).toMatchObject({
      title: "Santé publique",
      labels: ["À distance"],
    })
    expect(read("autonomie encadrée").labels).toEqual(["En autonomie"])
  })
})
