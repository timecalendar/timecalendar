import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univliegeReader } from "./univliege-reader"

const read = (title: string, description = "", location = "") =>
  univliegeReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univliegeReader", () => {
  it("reads the course, the teachers, the group and the remarks", () => {
    expect(
      read(
        "Physique générale, Partim A (ABCD0001-A-a); TP Ondes / modif horaire ; Travaux pratiques",
        "DUPONT Marie (u123456); DE LA TOUR Paul (c1234567)\nABCD0001-A-a_V-MMV-B1-TA GMV1-G9\nABCDEF009901-START\nRDV devant l'amphi A",
        "B7a A300 (0/5); B4 A604 (0/85)",
      ),
    ).toEqual({
      title: "Physique générale, Partim A",
      location: "B7a A300 (0/5), B4 A604 (0/85)",
      teachers: ["DUPONT Marie", "DE LA TOUR Paul"],
      type: EventType.TP,
      labels: [],
      groups: ["GMV1-G9"],
      notes: [
        "TP Ondes / Horaire modifié",
        "RDV devant l'amphi A",
        "Code : ABCD0001",
      ],
    })
  })

  it("names the courses that share one class", () => {
    const { title, notes } = read(
      "Latin I (ABCD0001-A-a); Latin II (ABCD0002-A-a); Latin II (ABCD0002-B-a); Cours",
    )
    expect(title).toBe("Latin I; Latin II")
    expect(notes).toEqual(["Code : ABCD0001, ABCD0002"])
  })

  it.each([
    ["Cours en ligne", EventType.CM, ["À distance"]],
    ["Répétitions", EventType.TD, []],
    ["Examen oral", EventType.EXAM, ["Oral"]],
    ["Interrogation", EventType.EXAM, []],
  ])("reads the category %s", (category, type, labels) => {
    const reading = read(`Chimie (ABCD0001-A-a); ${category}`)
    expect(reading).toMatchObject({ title: "Chimie", type, labels })
  })

  it("keeps in the notes a category that is not a type", () => {
    const reading = read("Chimie (ABCD0001-A-a); Soutien à la réussite")
    expect(reading.type).toBeUndefined()
    expect(reading.notes).toEqual(["Soutien à la réussite", "Code : ABCD0001"])
  })

  it("reads a cancelled class", () => {
    expect(read("Chimie (ABCD0001-A-a); Activité annulée")).toMatchObject({
      title: "Chimie",
      canceled: true,
    })
  })

  it.each([
    "Consultation copies examen",
    "Correction Interro",
    "Séance de préparation à l'examen",
  ])("does not take %s for an exam", (remark) => {
    const reading = read(`Chimie (ABCD0001-A-a); ${remark}; Cours`)
    expect(reading.type).toBe(EventType.CM)
    expect(reading.notes).toContain(remark)
  })

  it("takes a mock exam for an exam", () => {
    expect(read("Chimie (ABCD0001-A-a); Examen blanc; Cours").type).toBe(
      EventType.EXAM,
    )
  })

  it("does not put on line what happens in a room", () => {
    const category = "Examen écrit en ligne"
    expect(
      read(`Chimie (ABCD0001-A-a); ${category}`, "", "B7a A1 (-1/10)").labels,
    ).toEqual([])
    expect(
      read(`Chimie (ABCD0001-A-a); en présentiel et sur PC; ${category}`)
        .labels,
    ).toEqual([])
  })

  it("does not guess the type of a remedial class", () => {
    const reading = read(
      "Chimie (ABCD0001-A-a); Remédiation Chimie; Remédiation",
    )
    expect(reading.type).toBeUndefined()
    expect(reading.notes).toEqual(["Remédiation Chimie", "Code : ABCD0001"])
  })

  it("keeps the title of an event without a course", () => {
    expect(read("Module guidance; Planifier son blocus; Séminaire").title).toBe(
      "Module guidance; Planifier son blocus",
    )
    expect(read("Proclamation").title).toBe("Proclamation")
  })

  it("forgets the end of a title that was cut", () => {
    const reading = read(
      "Chimie (ABCD0001-A-a); Biologie générale prépa...",
      "ABCD0001-A-a",
    )
    expect(reading.title).toBe("Chimie")
    expect(reading.notes).toEqual(["Code : ABCD0001"])
  })

  it("repairs a letter that Celcat broke", () => {
    expect(
      read("Travaux \uFFFD\uFFFD domicile; Rép\uFFFD\uFFFDtitions"),
    ).toMatchObject({ title: "Travaux à domicile", type: EventType.TD })
  })

  it.each([
    ["INTERRO Chimie; Interrogation", []],
    ["Examen CHIM0001; Examen oral", []],
    ["Examen de 3h; Examen oral", ["Examen de 3h"]],
    ["Séance d'info; Divers", ["Séance d'info"]],
    ["Cours de chimie / modif horiare ; Cours", ["Horaire modifié"]],
  ])("keeps of the remark %s what says something", (remark, notes) => {
    expect(read(`Chimie (CHIM0001-A-a); ${remark}`).notes).toEqual([
      ...notes,
      "Code : CHIM0001",
    ])
  })
})
