import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { institutagromontpellierReader } from "./institutagromontpellier-reader"

const read = (title: string, description = "", location = "") =>
  institutagromontpellierReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("institutagromontpellierReader", () => {
  it("takes the name of the unit when the title is a code", () => {
    expect(
      read(
        "TD_UE 5_Q4",
        [
          "TD 3.2 Etude de cas",
          "Quart 4 [IA1-FISE-Q4]",
          "+IA1-UE5 - UE 5 Entreprise agricole (S6)",
          "+IA1-FISE - Ingénieur en agronomie 1ère année (Etudiants)",
          "DUPONT Marie",
        ].join("\n"),
        "Bat 11 - Salle 104",
      ),
    ).toEqual({
      title: "UE 5 Entreprise agricole",
      location: "Bat 11 - Salle 104",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["Quart 4"],
      notes: ["TD 3.2 Etude de cas"],
    })
  })

  it("keeps a title with words", () => {
    expect(
      read(
        "Visite plateformes",
        ["+IA1-UE5 - UE 5 Entreprise agricole (S6)", "MARTIN Paul"].join("\n"),
      ),
    ).toMatchObject({
      title: "Visite plateformes",
      teachers: ["MARTIN Paul"],
      type: EventType.CLASS,
      notes: ["UE 5 Entreprise agricole"],
    })
  })

  it("does not take a session for a teacher", () => {
    expect(
      read(
        "TD_UE 5_Q4",
        ["TD Concept Aliment", "+IA1-UE5 - UE 5 Entreprise agricole (S6)"].join(
          "\n",
        ),
      ),
    ).toMatchObject({
      teachers: [],
      notes: ["TD Concept Aliment"],
    })
  })

  it("reads an exam", () => {
    expect(
      read("Examen Statistiques", "+IA1-FISE Promo entière"),
    ).toMatchObject({
      type: EventType.EXAM,
      groups: ["IA1-FISE Promo entière"],
    })
  })

  it("keeps the preparation of an exam as a class", () => {
    expect(read("Préparation examen Statistiques")).toMatchObject({
      type: EventType.CLASS,
    })
  })

  it("does not show a list of students as teachers", () => {
    expect(
      read(
        "Oraux de projet",
        [
          "DUPONT Marie",
          "MARTIN Paul",
          "DURAND Julie",
          "BERNARD Lucas",
          "PETIT Emma",
        ].join("\n"),
      ),
    ).toMatchObject({ teachers: [] })
  })

  it("reads a language class", () => {
    expect(
      read("LV2 S6 ESP", "IA1 FISE Espagnol Groupe 2 [IA1-FISE-ESP2]"),
    ).toMatchObject({
      title: "LV2 S6 ESP",
      type: EventType.TD,
      groups: ["IA1 FISE Espagnol Groupe 2"],
    })
  })

  it("names the most precise unit, and not the programme", () => {
    expect(
      read(
        "Atelier Selgen",
        [
          "IA3-APIMET - Option de 3ème année",
          "ME-PH-M2 - Master européen PlantHealth",
          "+D1-I - UE-1-D1 - ECUE-1.2(D1)",
          "IA3-APIMET-UE3 - UE 3 - Conception de solutions",
          "IA3-APIMET-ECUE-3.3 - ECUE 3.3 - Atelier Sélection génomique",
        ].join("\n"),
      ).notes,
    ).toEqual(["ECUE 3.3 - Atelier Sélection génomique"])
  })

  it.each([
    ["Evaluation écrite", EventType.EXAM],
    ["Molecular Evolution (Exam + Feedbacks)", EventType.EXAM],
    ["TOEIC blanc IA2", EventType.EXAM],
    ["TEST LV1 Positionnement Mobilités", EventType.EXAM],
    ["Evaluation des risques biotiques en sélection", EventType.CLASS],
    ["Présentation du Cambridge Advanced", EventType.CLASS],
    ["RATTRAPAGE_UE 5_ECUE2_FISE", EventType.CLASS],
    ["Soutenance du projet", EventType.CLASS],
  ])("tells an exam from what is near one: %s", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it("labels a defence and a resit", () => {
    expect(read("Soutenance du projet").labels).toEqual(["Soutenance"])
    expect(read("RATTRAPAGE_UE 5_ECUE2_FISE").labels).toEqual(["Rattrapage"])
  })

  it("shows five teachers of a class, and never the students of a help class", () => {
    const names = [
      "DUPONT Marie",
      "MARTIN Paul",
      "DURAND Julie",
      "BERNARD Lucas",
      "PETIT Emma",
    ]
    expect(read("UE 4B - D1_TD", names.join("\n")).teachers).toEqual(names)
    expect(read("TD_UE LV1_Cours soutien", names.join("\n")).teachers).toEqual(
      [],
    )
  })

  it("names both courses of a class for two years, once each", () => {
    expect(
      read(
        "TD D3/D4",
        [
          "+UE-4-D4 - UE 4 : Prospective agricole",
          "+UE-4-D3 - UE 4 : Gestion de l'eau",
          "+UE-E-D3 - UE E Gestion de l'eau",
        ].join("\n"),
      ).notes,
    ).toEqual(["UE 4 : Prospective agricole", "UE 4 : Gestion de l'eau"])
  })

  it("shows only the teacher that the title names", () => {
    expect(
      read("LV2 S6 ESP Marie Dupont 9h45", "DUPONT Marie\nMARTIN Paul")
        .teachers,
    ).toEqual(["DUPONT Marie"])
  })
})
