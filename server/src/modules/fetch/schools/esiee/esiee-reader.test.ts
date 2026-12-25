import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { esieeReader } from "modules/fetch/schools/esiee/esiee-reader"

jest.mock("modules/storage/firestore", () => ({
  appFirestore: {
    get: jest.fn(
      (
        _key: string,
        _initial: object,
        onChange: (units: Record<string, string>) => void,
      ) => {
        onChange({
          "9A-XX1": "Usine logicielle",
          "9A-XX2": "Outils : réseaux",
        })
      },
    ),
  },
}))

const read = (title: string, lines: string[] = [], location = "") =>
  esieeReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
    }),
  )

describe("esieeReader", () => {
  it("reads the unit, the teachers, the groups and the rooms", () => {
    expect(
      read(
        "9A-XX1:TD 4",
        [
          "1626000000000",
          "1I",
          "E3S",
          "9A-XX1",
          "AURION",
          "_pim",
          "DUPONT M.",
          "DE LA TOUR JM.",
        ],
        "0998V+, 0997",
      ),
    ).toEqual({
      title: "Usine logicielle",
      location: "0997, 0998",
      teachers: ["DUPONT M.", "DE LA TOUR JM."],
      type: EventType.TD,
      labels: [],
      groups: ["1I", "E3S"],
      canceled: false,
      notes: ["TD 4", "Module 9A-XX1"],
    })
  })

  it("does not show the people who watch an exam as teachers", () => {
    const reading = read("9A-XX1:CTRL", [
      "DUPONT M.",
      "S-MARTIN P.",
      "surveillant",
    ])
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.teachers).toEqual(["DUPONT M."])
    expect(reading.notes).toEqual([])
  })

  it.each([
    ["9A-XX1:TD", "Usine logicielle", EventType.TD, []],
    ["9A-XX1:TDRm2", "Usine logicielle", EventType.TD, []],
    ["9A-XX1 :COURS", "Usine logicielle", EventType.CM, []],
    ["9A-XX1:COURS/TD", "Usine logicielle", EventType.CLASS, ["CM-TD"]],
    ["9A-XX1:TPs", "Usine logicielle", EventType.TP, []],
    ["9A-XX1:PROJ", "Usine logicielle", EventType.PROJECT, []],
    ["9A-XX1:PERS", "Usine logicielle", EventType.CLASS, ["En autonomie"]],
    ["9A-XX1:SOUT", "Usine logicielle", EventType.CLASS, ["Soutenance"]],
    ["9A-XX1:TP EVAL", "Usine logicielle", EventType.EXAM, []],
    ["9A-XX1:ORAUX", "Usine logicielle", EventType.EXAM, ["Oral"]],
    ["9A-XX2:TD", "Outils : réseaux", EventType.TD, []],
    ["Outils : réseaux - TD", "Outils : réseaux", EventType.TD, []],
    ["ABC-9901:CM", "ABC-9901", EventType.CM, []],
    ["Remise à niveau - TD MATHS", "Remise à niveau - TD MATHS", "td", []],
    ["Réunion de rentrée", "Réunion de rentrée", EventType.CLASS, []],
  ])("reads the kind of %s", (original, title, type, labels) => {
    expect(read(original)).toMatchObject({ title, type, labels })
  })

  it.each([
    "UNITES SEMESTRE 9:EVAL",
    "E9FR:EVALUATION",
    "Usine logicielle - pas-CTRL",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.CLASS)
  })

  it("marks a resit as an exam when somebody watches it", () => {
    expect(read("9A-XX1:RATT", ["DUPONT M."])).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
    expect(read("9A-XX1:RATT", ["S-DUPONT M."])).toMatchObject({
      type: EventType.EXAM,
      labels: ["Rattrapage"],
    })
  })

  it("joins the numbers of the groups and keeps a group of the title", () => {
    expect(
      read("9A-XX1:TD - Groupe A", ["10", "2", "1", "3*", "Liste E9"]),
    ).toMatchObject({
      title: "Usine logicielle",
      groups: ["A", "1 à 3", "10", "Liste E9"],
    })
  })

  it("keeps the number of a class without a teacher", () => {
    expect(read("9A-XX1:PERS2")).toMatchObject({
      title: "Usine logicielle",
      labels: ["En autonomie"],
      notes: ["Séance 2"],
    })
  })

  it("marks a cancelled class", () => {
    const reading = read("9A-XX1:TD", ["annulé"])
    expect(reading.canceled).toBe(true)
    expect(reading.notes).toEqual([])
  })

  it("reads the place", () => {
    expect(read("9A-XX1:TD", [], "Classe virtuelle").labels).toEqual([
      "À distance",
    ])
    expect(
      read("9A-XX1:TD", [], "0995-2, 0995, Salle à définir").location,
    ).toBe("0995")
  })
})
