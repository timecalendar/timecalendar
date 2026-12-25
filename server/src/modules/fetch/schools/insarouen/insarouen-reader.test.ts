import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { insarouenReader } from "./insarouen-reader"

const read = (title: string, description = "", location = "") =>
  insarouenReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("insarouenReader", () => {
  it("reads the kind, the teacher and the groups", () => {
    expect(
      read(
        "CGC41-NUC3-CM-1",
        ["1719916983787", "CGC41-NUC3-TD-01", "DUPONT Marie", "CGC4"].join(
          "\n",
        ),
        "DU-B-RC-27",
      ),
    ).toEqual({
      teachers: ["DUPONT Marie"],
      type: EventType.CM,
      labels: [],
      groups: ["CGC41-NUC3-TD-01", "CGC4"],
      notes: [],
    })
  })

  it("reads an exam in the code", () => {
    expect(read("ITI41-ML-EXAMEN-SESSION2", "ITI4")).toMatchObject({
      type: EventType.EXAM,
    })
  })

  it("keeps a numbered class with a stray exam line", () => {
    expect(
      read("PF-II32-ANG2-TD-1", ["examens", "PERF-II3"].join("\n")),
    ).toMatchObject({ type: EventType.TD, notes: [] })
  })

  it("does not read evaluation inside another code", () => {
    expect(read("CGC42-EVALECO-TD-1", "CGC42-EVALECO-TD")).toMatchObject({
      type: EventType.TD,
    })
  })

  it("keeps the preparation of a defence as a class", () => {
    expect(
      read("Travail groupe A préparation soutenances", "CGC4"),
    ).toMatchObject({ type: EventType.CLASS, labels: [] })
  })

  it.each([
    ["ABC51-VERRE-PIE-Soutenances verre", EventType.CLASS, ["Soutenance"]],
    ["ABC51-VERRETP-TP-1 soutenances", EventType.TP, ["Soutenance"]],
    ["réservation pour repas soutenances", EventType.CLASS, []],
    ["Rattrapage VERRE1", EventType.CLASS, ["Rattrapage"]],
    ["PF-X31-VERRE-Controle Continu N°2", EventType.EXAM, []],
  ])("tells defences and retakes from tests in %s", (title, type, labels) => {
    expect(read(title, "CGC5")).toMatchObject({ type, labels })
  })

  it("reads a mock exam in the slot of a class", () => {
    expect(read("ABC31-VERRE-TD-1", "examen blanc\nITI3")).toMatchObject({
      type: EventType.EXAM,
      notes: ["examen blanc"],
    })
  })

  it("reads extra time with minutes", () => {
    expect(read("ITI31-ANANUM-TT-30mn", "ITI3")).toMatchObject({
      type: EventType.EXAM,
      labels: ["Tiers temps"],
    })
  })

  it("keeps thermal transfers as a class", () => {
    expect(read("PF-ISP32-TT2-CTD-1", "PERF-ISP3")).toMatchObject({
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
  })

  it.each([
    ["Indiv-pour A. Dupont, P. Martin et L. Petit", "Indiv"],
    ["ZZ51 (Hors les murs pour A. Dupont)", "ZZ51 (Hors les murs", ")"],
    ["session 2 ZZ1 pour Marie Dupont", "session 2 ZZ1"],
    [
      "session de remplacement toeic Marie DUPONT",
      "session de remplacement toeic",
    ],
    ["Examens de remplacement ZZC Marie", "Examens de remplacement ZZC"],
  ])("does not name the students of %s", (title, start, end = "") => {
    expect(read(title).title).toBe(`${start} pour certains étudiants${end}`)
  })

  it("keeps a title that names no student", () => {
    expect(read("Soutien pour M. Dupont").title).toBeUndefined()
    expect(read("session de remplacement Anglais").title).toBeUndefined()
  })
})
