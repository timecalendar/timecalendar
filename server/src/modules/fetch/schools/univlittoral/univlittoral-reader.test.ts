import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univlittoralReader } from "./univlittoral-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univlittoralReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("univlittoralReader", () => {
  it("reads the groups and the teachers of a class", () => {
    expect(
      read(
        "R9.06-Physique TP SEE2",
        ["TP BUT1 SEE2", "DUPONT Marie", "Séance au plateau technique"],
        "9999 SALLE DE COURS,B2 118",
      ),
    ).toEqual({
      title: "R9.06-Physique",
      location: "Salle 9999, B2 118",
      teachers: ["DUPONT Marie"],
      type: EventType.TP,
      labels: [],
      groups: ["TP BUT1 SEE2"],
      canceled: false,
      notes: ["Séance au plateau technique"],
    })
  })

  it.each([
    ["(CM) Droit civil: les baux", "Droit civil: les baux", "CM", []],
    ["CM - Droit du Sport", "Droit du Sport", "CM", []],
    ["TD gr4 droit pénal", "Droit pénal", "TD", ["TD gr4"]],
    ["TP1 G2.1 EC4-4 Effort", "EC4-4 Effort", "TP", ["TP1 G2.1"]],
    ["Botanique TD Groupe A", "Botanique", "TD", ["Groupe A"]],
    ["Portugais - Thème Groupe 2", "Portugais - Thème", "CLASS", ["Groupe 2"]],
  ])("cleans the title %s", (title, expected, type, groups) => {
    expect(read(title)).toMatchObject({
      title: expected,
      type: EventType[type as keyof typeof EventType],
      groups,
    })
  })

  it("does not take the initials of a teacher for a type", () => {
    expect(read("SAE9.2 TP SEE2 CM")).toMatchObject({
      title: "SAE9.2",
      type: EventType.TP,
      notes: ["TP SEE2 CM"],
    })
  })

  it.each(["TP : Psychomotricité", "PV : Pratique", "Anglais gpe P. DUPONT"])(
    "keeps the title %s",
    (title) => {
      expect(read(title)).toMatchObject({ title, type: EventType.CLASS })
    },
  )

  it("does not take a group or an event for a teacher", () => {
    const lines = [
      "PROMO L3 ZZ",
      "ENTREPOT NORD",
      "COURIR AVEC ELAN",
      "Jeu de rôles",
    ]
    expect(read("Sport", lines)).toMatchObject({
      teachers: [],
      groups: ["PROMO L3 ZZ"],
      notes: ["ENTREPOT NORD", "COURIR AVEC ELAN", "Jeu de rôles"],
    })
  })

  it.each([
    ["Contrôle 1 R9.12 Anglais", ""],
    ["R9.05-Biologie et écologie DS AB", ""],
    ["Anglais", "Attention : contrôle continu"],
    ["Marketing", "EXAMEN CC1"],
  ])("sees an exam in %s %s", (title, remark) => {
    expect(read(title, [remark])).toMatchObject({
      title,
      type: EventType.EXAM,
    })
  })

  it.each([
    ["Evaluation environnementale des sols", ""],
    ["Controle moteur appliqué à la danse", ""],
    ["Soutenances de projet - Réservation", ""],
    ["Anglais", "Préparation évaluation"],
  ])("sees no exam in %s %s", (title, remark) => {
    expect(read(title, [remark]).type).toBe(EventType.CLASS)
  })

  it("does not take a defence for an exam", () => {
    expect(read("Soutenances FI9")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it.each([
    ["Anglais Groupe 2", "LEA 1 groupe 2 complet", []],
    ["Droit pénal TD GR 1", "Droit L9 Gr 1", []],
    ["EC5-2 Nutrition TD1", "L3 ZZ - Groupe TD 12", ["TD1"]],
    ["TD gr4 Droit civil", "PROMO L1", ["TD gr4"]],
  ])("does not repeat a group: %s, %s", (title, line, groups) => {
    expect(read(title, [line]).groups).toEqual([...groups, line])
  })

  it("drops the initials of a teacher who is named", () => {
    expect(read("Traitement TP SEE2 GT", ["DUPONT Marie"])).toMatchObject({
      groups: ["TP SEE2"],
      notes: [],
    })
  })

  it("reads a remote class and the time for projects", () => {
    expect(read("Algorithmique TP DISTANCIEL")).toMatchObject({
      title: "Algorithmique",
      type: EventType.TP,
      labels: ["À distance"],
    })
    expect(read("Suivi de projet - travail en autonomie")).toMatchObject({
      type: EventType.PROJECT,
      labels: ["En autonomie"],
    })
  })

  it("reads the teacher who signs the title", () => {
    expect(read("EXAMEN Hydrologie (P.Dupont)", ["Promo M2"])).toMatchObject({
      title: "EXAMEN Hydrologie",
      type: EventType.EXAM,
      teachers: ["P. Dupont"],
    })
  })

  it("only keeps the groups that say something", () => {
    expect(
      read("Anglais Groupe 2", ["GROUPE ANGLAIS 2 L1 STAPS", "Semestre 2"]),
    ).toMatchObject({
      groups: ["GROUPE ANGLAIS 2 L1 STAPS"],
      notes: ["Semestre 2"],
    })
    expect(read("Expression TD SEE", ["BUT1 SEE"])).toMatchObject({
      type: EventType.TD,
      groups: ["BUT1 SEE"],
    })
  })
})
