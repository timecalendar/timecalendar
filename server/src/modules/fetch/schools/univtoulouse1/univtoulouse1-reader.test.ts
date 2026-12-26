import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univtoulouse1Reader } from "./univtoulouse1-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univtoulouse1Reader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("univtoulouse1Reader", () => {
  it("reads the course, the kind and the only name", () => {
    expect(
      read(
        "UE Droit des musées-CM",
        ["ABCDE1GC01", "DUPONT MARIE", "Accès par la cour"],
        "ZZ 101",
      ),
    ).toEqual({
      title: "Droit des musées",
      location: "ZZ 101",
      teachers: ["DUPONT MARIE"],
      type: EventType.CM,
      labels: [],
      groups: ["ABCDE1GC01"],
      notes: ["Accès par la cour"],
    })
  })

  it.each([
    ["CM Finances", "Finances", "CM", []],
    ["UE17 Droit fiscal - TD", "Droit fiscal", "TD", ["UE17"]],
    ["UE 07 - Droit fiscal", "Droit fiscal", "CLASS", ["UE 07"]],
    ["CT Droit fiscal", "Droit fiscal", "EXAM", []],
    ["Droit fiscal - oral", "Droit fiscal", "CLASS", ["Matière à l'oral"]],
  ])("cleans the title %s", (title, expected, type, notes) => {
    expect(read(title)).toMatchObject({
      title: expected,
      type: EventType[type as keyof typeof EventType],
      notes,
    })
  })

  it("takes the teacher after the contact of the programme", () => {
    expect(read("CM Finances", ["DUPONT MARIE", "MARTIN PAUL"])).toMatchObject({
      teachers: ["MARTIN PAUL"],
      notes: [],
    })
    expect(
      read("CM Finances", ["DUPONT MARIE", "Non déterminé"]),
    ).toMatchObject({ teachers: [], notes: [] })
  })

  it("does not show the contact, alone in an exam", () => {
    expect(read("EXAMEN Finances", ["DUPONT MARIE"])).toMatchObject({
      teachers: [],
      notes: [],
    })
  })

  it("takes the teacher after the invigilators", () => {
    expect(
      read("EXAMEN Finances", ["DUPONT MARIE", "MARTIN PAUL", "DURAND JULIE"]),
    ).toMatchObject({ teachers: ["DURAND JULIE"], notes: [] })
  })

  it("shows every teacher of several rooms and of an oral exam", () => {
    const names = ["DUPONT MARIE", "MARTIN PAUL"]
    expect(read("TD Anglais", names, "ZZ101,ZZ102").teachers).toEqual(names)
    expect(read("ORAUX - Anglais", names, "ZZ101").teachers).toEqual(names)
  })

  it("keeps the note on the student card, not the one on the car park", () => {
    expect(
      read("UE 07 - Finances", [
        "Accès parking Rempart",
        "Vous devez vous présenter avec votre carte ",
        "étudiante.",
      ]).notes,
    ).toEqual([
      "UE 07",
      "Vous devez vous présenter avec votre carte étudiante.",
    ])
  })

  it("tells an oral exam from a course with an oral exam", () => {
    const event = fetcherCalendarEventFactory.build({
      title: "INTRO AU DROIT oral G2",
      start: new Date("2026-01-05T08:00:00Z"),
      end: new Date("2026-01-05T13:00:00Z"),
    })
    expect(univtoulouse1Reader(event)).toMatchObject({
      type: EventType.EXAM,
      labels: ["Oral"],
      groups: ["G2"],
    })
    const course = { ...event, title: "MAT Droit du travail-oral" }
    course.end = new Date("2026-01-05T09:30:00Z")
    expect(univtoulouse1Reader(course)).toMatchObject({
      title: "Droit du travail",
      type: EventType.CLASS,
      notes: ["Matière à l'oral"],
    })
  })

  it("moves the group of the title with the others", () => {
    expect(read("GP1+2 : TD Anglais", ["ABCDE1GC01"])).toMatchObject({
      title: "Anglais",
      type: EventType.TD,
      groups: ["GP1+2", "ABCDE1GC01"],
    })
    expect(read("Anglais G3")).toMatchObject({
      title: "Anglais",
      groups: ["G3"],
    })
  })

  it("reads an exam in the description and a remote class", () => {
    expect(read("Anglais", ["Epreuve sur ordinateur"]).type).toBe(
      EventType.EXAM,
    )
    expect(read("Anglais", ["Cours en visioconférence"]).labels).toEqual([
      "À distance",
    ])
  })

  it("does not take a catch-up class for an exam", () => {
    expect(read("Rattrapage Anglais")).toMatchObject({
      title: "Rattrapage Anglais",
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
  })
})
