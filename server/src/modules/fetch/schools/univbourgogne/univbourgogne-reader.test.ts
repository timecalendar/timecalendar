import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univbourgogneReader } from "./univbourgogne-reader"

const read = (title: string, description = "", location = "") =>
  univbourgogneReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univbourgogneReader", () => {
  it("reads the remarks, the groups and the teachers", () => {
    expect(
      read(
        "UE4 Géologie TD2",
        "Apporter la carte\n!L2 SVTE!\nTD2\nDUPONT MARIE\nMARTIN PAUL",
        "GR02 (64),GR06 (p.32)",
      ),
    ).toEqual({
      title: "Géologie",
      location: "GR02, GR06",
      teachers: ["DUPONT MARIE", "MARTIN PAUL"],
      type: EventType.TD,
      labels: [],
      groups: ["L2 SVTE", "TD2"],
      notes: ["UE4", "Apporter la carte"],
    })
  })

  it.each([
    ["Algorithmique", "IT3-TD1", EventType.TD],
    ["Algorithmique", "L3 ES TP-X2", EventType.CLASS],
    ["Chimie", "TD_4/6", EventType.TD],
    ["Projet tuteuré", "", EventType.PROJECT],
    ["Anglais (C)", "", EventType.CLASS],
    ["Optique (+salle TP 123A)", "", EventType.CLASS],
    ["Optique", "MDD3-TDB", EventType.CLASS],
    ["Optique", "GM-S1-CM", EventType.CLASS],
  ])("reads the type of %s with the line %s", (title, line, type) => {
    expect(read(title, line).type).toBe(type)
  })

  it.each(["Réunion salle TP 123A", "SAE 2.01 Site web", "Computer Vision"])(
    "keeps the title %s",
    (title) => {
      const reading = read(title)
      expect(reading.title).toBe(title)
      expect(reading.labels).toEqual([])
    },
  )

  it.each([
    ["CT Optique", ""],
    ["Droit civil - Partiel", ""],
    ["Physiologie", "Exam_Évaluation CC n°1"],
    ["CCI - GEN-999", ""],
    ["2ème chance Oraux Lettres", ""],
    ["R3.02 IE1/3 DDS", ""],
    ["Preparation Concours - Ecrit 1 Blanc", ""],
    ["Optique", "Contrôle continu"],
    ["Optique", "+1/3 temps"],
  ])("sees an exam in %s %s", (title, line) => {
    expect(read(title, line).type).toBe(EventType.EXAM)
  })

  it.each([
    "Semaine d'examens",
    "Préparation examen",
    "Simulations d'oraux",
    "Correction du partiel",
    "Contrôle de gestion",
    "Evaluation des entreprises",
    "Eval aptitudes motrices",
    "Organisation stage sportif oraux",
    "Soutenances de stage",
    "Rattrapage Optique",
    "Program TD IE1",
  ])("sees no exam in %s", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it.each([
    ["Soutenances de stage", ["Soutenance"]],
    ["Rattrapage Optique", ["Rattrapage"]],
    ["2ème chance Oraux Lettres", ["Rattrapage", "Oral"]],
  ])("labels %s", (title, labels) => {
    expect(read(title).labels).toEqual(labels)
  })

  it.each([
    "PASS Mineure Droit",
    "GM 2A S4",
    "AC 31 S5",
    "Mat-Gpe3",
    "BDIA TP2-FI",
    "M1 JPP Processuel : procédures amiables",
  ])("reads the group %s", (line) => {
    expect(read("Optique", line).groups).toEqual([line])
  })

  it.each([
    ["ITC313_TD1: Optique", "", "Optique", ["TD1"]],
    ["R1.15 Optique GrF", "ISAT-3A-GrF", "Optique", ["R1.15"]],
    ["TP-G 1A Optique", "", "TP-G 1A Optique", []],
    ["Optique S. Durand", "DURAND SOPHIE", "Optique", []],
    ["Optique", "UE Optique\nVisio-conférence", "Optique", []],
    ["Natation F+G", "L2 F\nL2 G", "Natation", []],
    ["Optique G2", "PC2-Groupe 2", "Optique", []],
    ["Optique GPË 2", "L3 ES TD2 (Y1-Y2)", "Optique", []],
    ["Projet Durand GPE 2", "L3 ES TD2\nDURAND SOPHIE", "Projet", []],
    ["Optique 2", "L3 ES TD2", "Optique 2", []],
    ["Vitamine D", "L2 F", "Vitamine D", []],
    ["TD4 TD Optique", "Groupe TD4", "Optique", []],
    ["Optique S Durand exposés", "DURAND SOPHIE", "Optique exposés", []],
  ])("shows %s with %j as %s", (title, description, name, notes) => {
    const reading = read(title, description)
    expect(reading.title).toBe(name)
    expect(reading.notes).toEqual(notes)
  })

  it.each([
    ["Optique S.Durand", "L2 F", "Optique", ["S. Durand"]],
    ["Optique TD - S. Durand", "L2 F", "Optique", ["S. Durand"]],
    ["Optique (S Durand)", "", "Optique", ["S Durand"]],
    ["Bloc B Optique", "", "Bloc B Optique", []],
    ["Optique", "+ Sophie DURAND", "Optique", ["Sophie DURAND"]],
  ])("finds the teacher of %s %j", (title, line, name, teachers) => {
    const reading = read(title, line)
    expect(reading.title).toBe(name)
    expect(reading.teachers).toEqual(teachers)
  })

  it("cancels the class only when the class itself is cancelled", () => {
    const canceled = read("ANNULÉ Optique")
    expect(canceled.title).toBe("Optique")
    expect(canceled.canceled).toBe(true)

    const line = "Les cours sont annulés en raison de la neige"
    const kept = read("Optique", line)
    expect(kept.canceled).toBeUndefined()
    expect(kept.notes).toEqual([line])
  })

  it("prefers a real room to a waiting one", () => {
    expect(read("Optique", "", "Salle en attente A->B").location).toBe(
      "Salle en attente",
    )
    expect(read("Optique", "", "SALLE TAMPON,GR02 (64)").location).toBe("GR02")
    expect(read("Optique", "", "Salle en attente").location).toBe(
      "Salle en attente",
    )
  })
})
