import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { enibReader } from "./enib-reader"

const read = (title: string, description = "", location = "") =>
  enibReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("enibReader", () => {
  it("reads the kind, the teacher and the group", () => {
    expect(
      read(
        "Labo Traitement d'images",
        [
          "Salle à préciser",
          "Professeur:DUPONT Marie, MARTIN Paul ",
          "Groupe:P7A-E-TIM-3,20261234",
        ].join("\n"),
        "B013",
      ),
    ).toEqual({
      title: "Traitement d'images",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.TP,
      labels: [],
      groups: ["P7A-E-TIM-3"],
      notes: ["Salle à préciser"],
    })
  })

  it("writes a short code in capitals", () => {
    expect(read("CTD mat", "Groupe:S1A-B_MAT")).toMatchObject({
      title: "MAT",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
  })

  it("takes the note for a title when only a room was typed", () => {
    expect(
      read("- Salles", ["DS d'optique", "Groupe:S5A"].join("\n")),
    ).toMatchObject({ title: "DS d'optique", type: EventType.EXAM, notes: [] })
  })

  it("reads a test in the note", () => {
    expect(
      read(
        "Labo Traitement d'images",
        ["Contrôle Labo", "Groupe:P7A-E-TIM-3"].join("\n"),
      ),
    ).toMatchObject({
      title: "Traitement d'images",
      type: EventType.EXAM,
      notes: ["Contrôle Labo"],
    })
  })

  it("keeps a subject on control as a class", () => {
    expect(
      read(
        "CM Contrôle commande des systèmes",
        ["Contrôle par retour d'état", "Groupe:S7A"].join("\n"),
      ),
    ).toMatchObject({
      title: "Contrôle commande des systèmes",
      type: EventType.CM,
    })
  })

  it("keeps the preparation of a retake as a class", () => {
    expect(
      read("CTD Salles", "Préparation au rattrapage Analyse 2"),
    ).toMatchObject({
      title: "Préparation au rattrapage Analyse 2",
      type: EventType.CLASS,
    })
  })

  it.each([
    ["CTD Salles", "Rattrapage Analyse 2", EventType.CLASS, ["Rattrapage"]],
    ["- Réunion", "Analyse - Rattrapage", EventType.CLASS, ["Rattrapage"]],
    ["- Salles", "Soutenances", EventType.CLASS, ["Soutenance"]],
    ["- Salles", "1/3-T", EventType.EXAM, ["Tiers temps"]],
    ["Labo Réunion", "Soutien maths", EventType.CLASS, []],
  ])("tells a test from the rest: %s, %s", (title, note, type, labels) => {
    const reading = read(title, `${note}\nGroupe:S5A`)
    expect(reading.type).toBe(type)
    expect(reading.labels).toEqual(expect.arrayContaining(labels))
  })

  it("moves the remark about the room out of the title", () => {
    expect(
      read("- Salles", "DS d'optique > SALLE VOIR NDS PAR MAIL"),
    ).toMatchObject({
      title: "DS d'optique",
      type: EventType.EXAM,
      notes: ["SALLE VOIR NDS PAR MAIL"],
    })
  })

  it("reads extra time", () => {
    expect(read("- Salles", "DS d'ASA 1/3T")).toMatchObject({
      type: EventType.EXAM,
      labels: ["Tiers temps"],
    })
  })

  it("keeps the word of a meeting that has only a short code", () => {
    expect(read("CTD Réunion", "APP").title).toBe("Réunion APP")
    expect(read("CTD Réunion", "Mathématiques").title).toBe("Mathématiques")
  })

  it("does not repeat the group in the notes", () => {
    expect(read("CTD ang", "S7Eang01\nGroupe:S7E-Ang01").notes).toEqual([])
    expect(read("CTD ang", "S7Eang02\nGroupe:S7E-Ang01").notes).toEqual([
      "S7Eang02",
    ])
  })
})
