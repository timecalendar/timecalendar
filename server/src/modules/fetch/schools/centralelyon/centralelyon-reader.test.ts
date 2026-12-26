import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { centralelyonReader } from "./centralelyon-reader"

const read = (title: string, description = "", location = "") =>
  centralelyonReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("centralelyonReader", () => {
  it("reads the kind behind the comma and the teacher", () => {
    expect(
      read(
        "Résistance des Matériaux, CM_TD",
        "W1b - SALLE 20, M. Paul MARTIN",
        "W1b - SALLE 20",
      ),
    ).toEqual({
      title: "Résistance des Matériaux",
      location: "W1b - SALLE 20",
      teachers: ["Paul MARTIN"],
      type: EventType.CLASS,
      labels: ["CM-TD"],
      notes: [],
    })
  })

  it("reads an evaluation", () => {
    expect(
      read(
        "EVALUATION Traitement du Signal, TP",
        "W1 - SALLE 104, MME Marie DUPONT",
        "W1 - SALLE 104",
      ),
    ).toMatchObject({
      title: "Traitement du Signal",
      type: EventType.EXAM,
      labels: [],
      notes: ["Évaluation (TP)"],
    })
  })

  it.each([
    ["Enquête découverte, SOUT", ["Soutenance"], []],
    ["EVALUATION Conception, REST", [], ["Évaluation (Restitution)"]],
    ["Conférences UE PRO, CONF", [], []],
    ["Méthanisation, VIS", [], ["Visite"]],
  ])("reads %s as a class without a type", (title, labels, notes) => {
    expect(read(title)).toMatchObject({
      type: EventType.CLASS,
      labels,
      notes,
    })
  })

  it.each([
    ["EXT_ECAM - ECAM _ SALLE LG101E_ECAM", "ECAM - SALLE LG101E"],
    ["W1b - SALLE 11_W1Bis", "W1b - SALLE 11"],
    ["D5 - Box 5202_D5_2e Étage", "D5 - Box 5202, 2e Étage"],
    ["E6 - 1ETG _TP_2", "E6 - 1ETG TP 2"],
  ])("cleans the room %s", (room, location) => {
    expect(read("Chimie, TD", "", room).location).toBe(location)
  })

  it("keeps the class where students rate the courses", () => {
    expect(
      read(
        "EVALUATION CLIC des enseignements, CM",
        "W1 - AMPHI 2,",
        "W1 - AMPHI 2",
      ),
    ).toMatchObject({
      title: "EVALUATION CLIC des enseignements",
      type: EventType.CM,
    })
  })

  it("shows no placeholder as a teacher", () => {
    expect(
      read("Anglais, TD", "W1 - SALLE 104, Intervenant_Ext", "W1 - SALLE 104"),
    ).toMatchObject({ teachers: [], notes: [] })
  })

  it("reads personal work without a room", () => {
    expect(read("Projet d'études, AUTON", "- ,", " - ")).toMatchObject({
      title: "Projet d'études",
      location: "",
      labels: ["En autonomie"],
      notes: [],
    })
  })

  it("keeps a comma that belongs to the name", () => {
    expect(read("Matériaux, structures et procédés, TD")).toMatchObject({
      title: "Matériaux, structures et procédés",
      type: EventType.TD,
    })
  })

  it("reads a design office", () => {
    expect(read("Conception mécanique, BE")).toMatchObject({
      title: "Conception mécanique",
      type: EventType.CLASS,
      notes: ["Bureau d'étude"],
    })
  })
})
