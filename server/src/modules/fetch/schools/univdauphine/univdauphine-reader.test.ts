import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univdauphineReader } from "./univdauphine-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univdauphineReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("univdauphineReader", () => {
  it("reads the groups, the teachers and the rooms", () => {
    expect(
      read(
        "Droit des contrats Gr03",
        ["2ABCDE12 Gr03", "Droit des contrats", "DUPONT MARIE", "MARTIN_Paul"],
        "Z 101 (40 places)",
      ),
    ).toEqual({
      title: "Droit des contrats",
      location: "Z 101",
      teachers: ["DUPONT MARIE", "MARTIN Paul"],
      type: EventType.CLASS,
      labels: [],
      groups: ["2ABCDE12 Gr03"],
      notes: [],
    })
  })

  it.each([
    ["EX: Droit des contrats", "Droit des contrats"],
    ["PA - Statistiques", "Statistiques"],
    ["EXAMEN Finance", "Finance"],
    ["Finance - EXAMEN", "Finance"],
    ["Contrôle continu : Finance", "Finance"],
  ])("reads the exam %s", (title, expected) => {
    expect(read(title)).toMatchObject({
      title: expected,
      type: EventType.EXAM,
    })
  })

  it("keeps the number of a test", () => {
    expect(read("CC2 Finance")).toMatchObject({
      title: "Finance",
      type: EventType.EXAM,
      notes: ["CC2"],
    })
  })

  it("does not take a course for an exam", () => {
    for (const title of [
      "Contrôle de gestion",
      "Expertise",
      "PARIS et le droit",
    ])
      expect(read(title)).toMatchObject({ title, type: EventType.CLASS })
  })

  it("labels the defences, the extra time and the remote classes", () => {
    expect(read("EX: Finance - Tiers temps")).toMatchObject({
      title: "Finance",
      labels: ["Tiers temps"],
    })
    expect(read("EX: Soutenances : Mémoire")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("Finance (ONLINE)")).toMatchObject({
      title: "Finance",
      labels: ["À distance"],
    })
  })

  it("removes the kind and the room at the end of the title", () => {
    expect(read("Macroéconomie CM Amphi 9", [], "Amphi 9")).toMatchObject({
      title: "Macroéconomie",
      type: EventType.CM,
      location: "Amphi 9",
    })
    expect(read("Macroéconomie TD Gr 9 et 15")).toMatchObject({
      title: "Macroéconomie",
      type: EventType.TD,
      groups: ["Gr 9 et 15"],
    })
  })

  it("drops the initials of the course and empty words", () => {
    expect(
      read("Histoire de l'économie et du goût GROUPE", [
        "HEG",
        "Options",
        "XYZ",
      ]),
    ).toMatchObject({
      title: "Histoire de l'économie et du goût",
      notes: ["XYZ"],
    })
  })

  it("drops what a teacher asks of the planning office", () => {
    expect(
      read("Finance", ["Merci de prévoir une grande salle", "Cours en anglais"])
        .notes,
    ).toEqual(["Cours en anglais"])
  })
})
