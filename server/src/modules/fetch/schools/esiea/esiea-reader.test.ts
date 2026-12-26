import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { esieaReader } from "./esiea-reader"

const read = (title: string, description = "", location = "") =>
  esieaReader(
    fetcherCalendarEventFactory.build({
      uid: "Cours-1234-5-GROUPE_1-Index-Education",
      title,
      description,
      location,
    }),
  )

describe("esieaReader", () => {
  it("reads the labelled lines", () => {
    expect(
      read(
        "INF3045 - Réseaux - DUPONT - ING-P-S05-TD-37 - TD - 30",
        [
          "Matière : INF3045 - Réseaux",
          "Enseignant : DUPONT",
          "TD : ING-P-S05-TD-37",
          "Type : TD",
          "Étudiants : 30",
        ].join("\n"),
        "I302",
      ),
    ).toEqual({
      title: "Réseaux",
      location: "I302",
      teachers: ["DUPONT"],
      type: EventType.TD,
      labels: [],
      groups: ["ING-P-S05-TD-37"],
      canceled: false,
      notes: ["Code : INF3045"],
    })
  })

  it("reads an exam in the groups that only exist for the exams", () => {
    expect(
      read(
        "Réseaux - DUPONT - ING-P-S05-FISE-EXAM-GPE-31-A",
        [
          "Matière : Réseaux",
          "Enseignant : DUPONT",
          "TD : ING-P-S05-FISE-EXAM-GPE-31-A",
        ].join("\n"),
        "I302",
      ),
    ).toMatchObject({ title: "Réseaux", type: EventType.EXAM })
  })

  it("reads an exam in the invigilator that stands for a teacher", () => {
    expect(
      read(
        "Réseaux - SURVEILLANT 5A - ING-PARIS-FISA-5A-S09",
        [
          "Matière : Réseaux",
          "Enseignant : SURVEILLANT 5A",
          "TD : ING-PARIS-FISA-5A-S09",
        ].join("\n"),
      ),
    ).toMatchObject({ type: EventType.EXAM, teachers: [] })
  })

  it("does not take a defence for an exam", () => {
    expect(
      read(
        "Projet - ING-P-S05-FISE-EXAM-GPE-31-A",
        [
          "Matière : Projet",
          "TD : ING-P-S05-FISE-EXAM-GPE-31-A",
          "Type : Soutenance",
        ].join("\n"),
        "I302",
      ),
    ).not.toHaveProperty("type", EventType.EXAM)
  })
})
