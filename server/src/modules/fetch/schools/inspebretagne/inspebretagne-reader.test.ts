import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { inspebretagneReader } from "./inspebretagne-reader"

const read = (
  title: string,
  form: { teachers?: string; students?: string; others?: string[] } = {},
  location = "",
) =>
  inspebretagneReader(
    fetcherCalendarEventFactory.build({
      title,
      description: [
        `Salle : ${location}`,
        `Enseignants : ${form.teachers ?? ""}`,
        `Cours : ${title}`,
        `Etudiants : ${form.students ?? ""}`,
        "Groupes : ",
        "Modules : ",
        ...(form.others ?? []),
      ].join("\n"),
      location,
      allDay: false,
      start: new Date("2026-10-05T06:00:00Z"),
      end: new Date("2026-10-05T08:00:00Z"),
    }),
  )

describe("inspebretagneReader", () => {
  it("reads the whole form", () => {
    expect(
      read(
        "UE1 EC2 - TD Didactique des sciences",
        {
          teachers: "DUPONT Marie MARTIN Paul",
          students: "M1 MEEF PE TD 1",
          others: ["Apporter une blouse"],
        },
        "Salle C24 (cap.40) Salle B01 (cap.40) ",
      ),
    ).toEqual({
      title: "Didactique des sciences",
      location: "Salle C24, Salle B01",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      canceled: false,
      groups: ["M1 MEEF PE TD 1"],
      notes: ["UE1 EC2", "Apporter une blouse"],
    })
  })

  it("splits joined teachers at the next surname only", () => {
    expect(
      read("Cours", {
        teachers:
          "DE LA TOUR Anne-Marie -- DUPONT MARTIN Jean Paul - LEGRAND Lou",
      }).teachers,
    ).toEqual([
      "DE LA TOUR Anne-Marie",
      "DUPONT MARTIN Jean Paul",
      "LEGRAND Lou",
    ])
  })

  it("never shows a status or a course as a teacher", () => {
    const { teachers, notes } = read("Cours", {
      teachers: "03 - PEMF PE Stagiaires DU Criminologie",
    })
    expect(teachers).toEqual([])
    expect(notes).toEqual(["PE Stagiaires", "DU Criminologie"])
  })

  it.each([
    ["CC M1 TD - gr. TD 1a : TD : Évaluer", "Évaluer", EventType.TD],
    ["CC M1 - CM Laïcité", "Laïcité", EventType.CM],
    ["Lecture en CM2", "Lecture en CM2", EventType.CLASS],
    ["Préparation à l'écrit", "Préparation à l'écrit", EventType.CLASS],
    ["Concevoir une évaluation", "Concevoir une évaluation", EventType.CLASS],
    ["Consultation des copies", "Consultation des copies", EventType.CLASS],
  ])("sees a common course, not an exam, in %s", (title, shown, type) => {
    const reading = read(title)
    expect([reading.title, reading.type]).toEqual([shown, type])
  })

  it.each([
    ["Examen écrit - Didactique", []],
    ["Oraux blancs", ["Oral"]],
    ["Contrôle continu session 2", ["Rattrapage"]],
  ])("sees the exam in %s", (title, labels) => {
    const reading = read(title)
    expect([reading.title, reading.type]).toEqual([title, EventType.EXAM])
    expect(reading.labels).toEqual(labels)
  })

  it("does not see a defence as an exam", () => {
    expect(read("Soutenance de mémoire")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("says which one of the listed groups comes", () => {
    const { title, groups } = read("UE1/EC1 - TP2A Musique S7)", {
      students: "TP2A TP2B",
    })
    expect([title, groups]).toEqual(["Musique", ["TP2A TP2B", "TP2A"]])
  })

  it("removes the group that the form gives too", () => {
    const { title, groups, notes } = read("UE1 EC1 Arts TP2 A1", {
      students: "L1 PE Gr. A1",
    })
    expect([title, groups]).toEqual(["Arts", ["L1 PE Gr. A1"]])
    expect(notes).toEqual(["UE1 EC1", "TP2"])
  })

  it("does not read the number of a class as another group", () => {
    const class3 = read("TD3 B Histoire", { students: "M2 PE TD B" })
    expect(class3).toMatchObject({ groups: ["M2 PE TD B"], notes: ["TD3"] })
    expect(read("TD3 B Histoire", { students: "M2 PE" }).groups).toEqual([
      "M2 PE",
      "TD3 B",
    ])
  })

  it("removes the quotes around a room, not in its name", () => {
    expect(read("Cours", {}, '"Salle A12"').location).toBe("Salle A12")
    expect(read("Cours", {}, 'Amphi "Dupont"').location).toBe('Amphi "Dupont"')
  })

  it("says which rooms a wheelchair cannot reach", () => {
    const { location, notes } = read(
      "Cours",
      {},
      "Salle B21 (cap.38) inaccess. PMR Salle B02 (cap.39)",
    )
    expect(location).toBe("Salle B21, Salle B02")
    expect(notes).toEqual(["Salle B21 : non accessible PMR"])
  })

  it("keeps a room that holds the word of another one", () => {
    expect(read("Cours", {}, "Amphi A 103").location).toBe("Amphi A 103")
  })
})
