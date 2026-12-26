import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { polytechsorbonneReader } from "./polytechsorbonne-reader"

const read = (title: string, description = "", location = "") =>
  polytechsorbonneReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("polytechsorbonneReader", () => {
  it("reads the course, the teacher and the group", () => {
    expect(
      read(
        "Algorithmique_Elementaire_TP_B",
        ["1744884546504", "EI3_S6_TP_B_FISA", "DUPONT Marie"].join("\n"),
        "Esclangon 302*",
      ),
    ).toEqual({
      title: "Algorithmique Elementaire",
      location: "Esclangon 302",
      teachers: ["DUPONT Marie"],
      type: EventType.TP,
      labels: [],
      groups: ["EI3 S6 TP B FISA"],
      notes: [],
    })
  })

  it("reads a graded class", () => {
    expect(read("Traitement_du_Signal_CC", "EI3 S6")).toMatchObject({
      title: "Traitement du Signal",
      type: EventType.EXAM,
    })
  })

  it("keeps a subject on tests as a class", () => {
    expect(read("Mesures_et_tests_CM_2", "EI3_S5_CM-TD_2")).toMatchObject({
      title: "Mesures et tests",
      type: EventType.CM,
    })
  })

  it("keeps a slot reserved for defences as a class", () => {
    expect(
      read("Réservé soutenances projets industriels", "ROB5 S9"),
    ).toMatchObject({
      title: "Réservé soutenances projets industriels",
      type: EventType.CLASS,
    })
    expect(read("Optique_soutenances", "MTX4 S7")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("does not take the type of the groups, or a correction for a test", () => {
    expect(read("FISA_Point_Stages", "EI3_S5_TP_B_FISA").type).toBe(
      EventType.CLASS,
    )
    expect(read("correction_CC_C", "EI3 S6").type).toBe(EventType.CLASS)
  })

  it.each([
    ["Optique_TD1", "Optique", ["EI4 S7 SE", "TD1"], []],
    ["Optique_T2_TP", "Optique", ["EI4 S7 SE", "T2"], []],
    ["Optique_CM1", "Optique", ["EI4 S7 SE"], ["CM1"]],
    ["Optique_TD_FISE_Partie_2", "Optique", ["EI4 S7 SE"], ["Partie 2"]],
    ["(APPR_SE) Système_d_images_CM", "Système d'images", ["EI4 S7 SE"], []],
    ["Optique_APPR_MEN_TP*", "Optique APPR MEN", ["EI4 S7 SE"], []],
  ])("cleans the title %s", (title, name, groups, notes) => {
    expect(read(title, "EI4_S7_SE", "Type CC en amphi")).toMatchObject({
      title: name,
      location: "",
      groups,
      notes,
    })
  })

  it("keeps the group of the title when no line gives it", () => {
    expect(read("XAO Gr2 TP", "ROB4 S7")).toMatchObject({
      title: "XAO",
      groups: ["ROB4 S7", "Gr2"],
    })
  })

  it("drops the notes of the people who plan the rooms", () => {
    expect(
      read(
        "Verres_CM-TD",
        ["Réservation couplée n°697720", "Salle proche", "MTX4 S7"].join("\n"),
        "Amphi 24,Type Amphis",
      ),
    ).toMatchObject({
      title: "Verres",
      location: "Amphi 24",
      labels: ["CM-TD"],
      notes: ["Salle proche"],
    })
  })

  it("reads a class without a teacher", () => {
    expect(
      read("Projet industriel_Auton_G1", "MTX4_S7_Gr1\nnon_encadré_MTX"),
    ).toMatchObject({
      title: "Projet industriel",
      type: EventType.PROJECT,
      labels: ["En autonomie"],
      groups: ["MTX4 S7 Gr1"],
      notes: [],
    })
    expect(read("Signal Gr1 & Gr2 Autonomie").title).toBe("Signal Gr1 & Gr2")
  })
})
