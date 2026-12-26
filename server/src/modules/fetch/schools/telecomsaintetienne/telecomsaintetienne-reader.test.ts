import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { telecomsaintetienneReader } from "./telecomsaintetienne-reader"

const read = (title: string, description = "", location = "") =>
  telecomsaintetienneReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("telecomsaintetienneReader", () => {
  it("reads the course, the group and the teachers", () => {
    expect(
      read(
        "TD OPTIQUE GEOMETRIQUE (S5)_TDA2 — IPSI1_A2, NR1_A2",
        "DUPONT MARIE, MARTIN PAUL",
        "TD_A012",
      ),
    ).toEqual({
      title: "OPTIQUE GEOMETRIQUE",
      location: "TD A012",
      teachers: ["DUPONT MARIE", "MARTIN PAUL"],
      type: EventType.TD,
      labels: [],
      groups: ["IPSI1_A2", "NR1_A2"],
      notes: [],
    })
  })

  it("reads an evaluation", () => {
    expect(
      read(
        "CM SYSTEMES DE VISION_CM — IPSI1 [ÉVALUATION]",
        "DUPONT MARIE",
        "AMPHI_J020",
      ),
    ).toMatchObject({
      title: "SYSTEMES DE VISION",
      type: EventType.EXAM,
      groups: ["IPSI1"],
    })
  })

  it("reads extra time", () => {
    expect(read("1/3 temps", "IEID1, DUPONT MARIE")).toMatchObject({
      type: EventType.EXAM,
      labels: ["Tiers temps"],
      groups: ["IEID1"],
    })
  })

  it("shows a whole jury, and a defence is not an exam", () => {
    const jury = [
      "DUPONT MARIE",
      "MARTIN PAUL",
      "DURAND JULIE",
      "BERNARD LUCAS",
      "PETIT EMMA",
      "LEROY HUGO",
      "MOREAU ALICE",
    ]
    expect(read("Soutenance", [...jury, "IEID1"].join(", "))).toMatchObject({
      teachers: jury,
      type: EventType.CLASS,
      labels: ["Soutenance"],
      groups: ["IEID1"],
    })
  })

  it.each([
    ["Epreuve de substitution - Marie Dupont", "Epreuve de substitution"],
    [
      "Rattrapage cours Optique - concerne uniquement DUPONT MARIE",
      "Rattrapage cours Optique",
    ],
  ])("does not name the only student of %s", (title, expected) => {
    expect(read(title, "MARTIN PAUL, IEID1")).toMatchObject({
      title: expected,
      teachers: ["MARTIN PAUL"],
      notes: ["Concerne uniquement l'étudiant convoqué"],
    })
  })

  it("keeps the course of a substitute test", () => {
    const title =
      "Epreuve de substitution Optique concerne uniquement l'étudiant convoqué"
    expect(read(title)).toMatchObject({ title, type: EventType.EXAM })
  })

  it("keeps the course written next to the names", () => {
    expect(
      read("1/3tps evaluation", "PROF1 PROF, IEID1, OPTIQUE (S5)_TD"),
    ).toMatchObject({ teachers: [], groups: ["IEID1"], notes: ["OPTIQUE"] })
  })

  it("keeps a review of skills as a class", () => {
    expect(read("Bilan Compétences", "DUPONT MARIE")).toMatchObject({
      title: "Bilan Compétences",
      type: EventType.CLASS,
    })
  })
})
