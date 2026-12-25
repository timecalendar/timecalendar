import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { insatoulouseReader } from "./insatoulouse-reader"

const read = (title: string, description = "", location = "") =>
  insatoulouseReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("insatoulouseReader", () => {
  it("removes the kind, the code and the seats", () => {
    expect(
      read(
        "TD A Algèbre I2MAAL10",
        ["TD", "1763540130528"].join("\n"),
        "GM 116 (B11) 52 Pl 8 Pc",
      ),
    ).toEqual({
      title: "Algèbre",
      location: "GM 116 (B11)",
      teachers: [],
      type: EventType.TD,
      labels: [],
      groups: ["TD A"],
      notes: [],
    })
  })

  it("keeps a title that ends with two halves of a class", () => {
    expect(
      read(
        "RSE TD A et B",
        "",
        "GP3E 242-244 (B33) 48 Pl,GP3E 228 (B33) 24 Pl",
      ),
    ).toMatchObject({
      title: "RSE TD A et B",
      location: "GP3E 242-244 (B33), GP3E 228 (B33)",
    })
  })

  it("reads a formative test", () => {
    expect(
      read(
        "Génie des réactions",
        ["Eval Formative", ""].join("\n"),
        "Salle Examen (B48) 152 Pl",
      ),
    ).toMatchObject({
      type: EventType.EXAM,
      location: "Salle Examen (B48)",
      notes: ["Évaluation formative"],
    })
  })

  it("reads a graded test with extra time", () => {
    expect(read("1/3 temps Exam Graphes")).toMatchObject({
      type: EventType.EXAM,
      labels: ["Tiers temps"],
    })
  })

  it("keeps a course on evaluation", () => {
    expect(
      read("Evaluation de performances", ["CM", ""].join("\n")),
    ).toMatchObject({ title: "Evaluation de performances", type: EventType.CM })
  })

  it("keeps the number of a practical class in the notes", () => {
    expect(read("Réseaux - TP2", ["TP", ""].join("\n"))).toMatchObject({
      title: "Réseaux",
      type: EventType.TP,
      notes: ["TP 2"],
    })
  })

  it("reads the number of the class before its half", () => {
    expect(read("TD6 A Signal I2MASI10", "TD")).toMatchObject({
      title: "Signal",
      groups: ["TD A"],
      notes: ["TD 6"],
    })
  })

  it("reads the kind of a title that keeps it", () => {
    expect(read("TP vibrations - MFJA 301")).toMatchObject({
      title: "TP vibrations - MFJA 301",
      type: EventType.TP,
    })
    expect(read("Présentation TP3").type).toEqual(EventType.CLASS)
  })

  it.each(["EVALUATION DECHETS", "RSE EVAL", "Test LV1 4GM", "1/3 temps"])(
    "reads %s as an exam",
    (title) => {
      expect(read(title).type).toEqual(EventType.EXAM)
    },
  )

  it("does not read a defence as an exam", () => {
    expect(read("Soutenance Stage Ouvrier")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("reads a teacher that the title marks", () => {
    expect(read("Electrochimie (visio Marie DUPONT)")).toMatchObject({
      title: "Electrochimie",
      teachers: ["Marie DUPONT"],
      labels: ["À distance"],
    })
    expect(read("Filtration M. DUPONT")).toMatchObject({
      title: "Filtration",
      teachers: ["M. DUPONT"],
    })
    expect(read("Visite Département GEI").teachers).toEqual([])
  })

  it("removes the seats of a room without a unit", () => {
    expect(read("Optique", "", "STPI TP2 (F) 24").location).toEqual(
      "STPI TP2 (F)",
    )
  })
})
