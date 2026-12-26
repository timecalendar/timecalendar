import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { aimairaReader } from "./aimaira-reader"

const read = (title: string, description = "", location = "") =>
  aimairaReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("aimairaReader", () => {
  it("reads the course, the kind and the teachers", () => {
    expect(
      read(
        "ING2_S08_GB2 - Usinage | Travaux dirigés | DUPONT Marie, MARTIN Paul",
        "",
        "A310 (écran fixe), Amphi_A222",
      ),
    ).toEqual({
      title: "Usinage",
      location: "A310, Amphi A222",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      groups: [],
      canceled: false,
      notes: [],
    })
  })

  it("keeps the number of a language", () => {
    expect(read("LV2 - Allemand | TD | DUPONT Marie")).toMatchObject({
      title: "LV2 - Allemand",
    })
  })

  it("cancels a class", () => {
    expect(
      read("(annulé) S05 - Mécanique | Cours magistraux | MARTIN Paul"),
    ).toMatchObject({ title: "Mécanique", type: EventType.CM, canceled: true })
  })

  it("shows no company as a teacher", () => {
    expect(
      read("Atelier | TP | ACME Organisme, INTERVENANTS Multiples"),
    ).toMatchObject({ teachers: [], type: EventType.TP })
  })

  it("reads an exam in the description, without who gets extra time", () => {
    expect(
      read(
        "3.S2.Marketing | PRESENTIEL |",
        [
          "<p><strong>PARTIEL</strong></p>",
          "<p>Mat&eacute;riel autoris&eacute; : aucun<br />",
          "Tiers-temps :&nbsp;DUPONT Marie</p>",
        ].join("\n"),
        "302",
      ),
    ).toMatchObject({
      title: "Marketing",
      type: EventType.EXAM,
      notes: ["PARTIEL", "Matériel autorisé : aucun"],
    })
  })

  it("keeps the rehearsal of a defence as a class", () => {
    expect(
      read("Projet | TD | MARTIN Paul", "Soutenance blanche"),
    ).toMatchObject({
      type: EventType.TD,
      labels: [],
      notes: ["Soutenance blanche"],
    })
  })

  it("reads an online class", () => {
    expect(read("Anglais | E-learning | DUPONT Marie")).toMatchObject({
      type: EventType.CLASS,
      labels: ["À distance"],
    })
  })

  it.each([
    ["ING3_S09_A4 Calcul de structures", "Calcul de structures"],
    ["S07_LV2 Anglais", "LV2 Anglais"],
    ["S07_# Projet", "Projet"],
    ["B2_GI_Eco-conception", "Eco-conception"],
    ["B3EIR- Droit", "Droit"],
    ["- Education financière", "Education financière"],
    ["26-27 - Anglais - S2", "Anglais - S2"],
    ["Intelligences_Multiples", "Intelligences Multiples"],
  ])("takes the codes out of %s", (name, title) => {
    expect(read(`${name} | TD | DUPONT Marie`).title).toBe(title)
  })

  it("keeps the group of a title", () => {
    expect(read("LV1 Anglais Gr.14 | TD | DUPONT Marie")).toMatchObject({
      title: "LV1 Anglais",
      groups: ["Gr.14"],
    })
  })

  it("keeps what the kind of an exam says", () => {
    expect(read("Chimie | EXAMEN ORAL | DUPONT Marie")).toMatchObject({
      type: EventType.EXAM,
      labels: ["Oral"],
    })
    expect(read("Chimie | EXAMEN DE TP | DUPONT Marie")).toMatchObject({
      type: EventType.EXAM,
      notes: ["EXAMEN DE TP"],
    })
  })

  it.each([
    ["Projet | SOUTENANCE | DUPONT Marie", ["Soutenance"]],
    ["RATTRAPAGES | | ", ["Rattrapage"]],
  ])("does not take %s for an exam", (title, labels) => {
    expect(read(title)).toMatchObject({ type: EventType.CLASS, labels })
  })

  it("does not take a period of exams for a test", () => {
    const event = (hours: number) =>
      aimairaReader(
        fetcherCalendarEventFactory.build({
          title: "PARTIELS | | ",
          description: "",
          start: new Date("2026-01-05T08:00:00Z"),
          end: new Date(Date.parse("2026-01-05T08:00:00Z") + hours * 3_600_000),
        }),
      )
    expect(event(2).type).toBe(EventType.EXAM)
    expect(event(10).type).toBe(EventType.CLASS)
  })

  it("does not take a service for a person", () => {
    expect(read("Thèse | TD | AUTONOMIE Travaux Dirigés")).toMatchObject({
      teachers: [],
      labels: ["En autonomie"],
    })
    expect(read("Anglais | TD | PLATEFORME Online").teachers).toEqual([])
    expect(read("Anglais | TD | DUPONT -MARTIN Marie").teachers).toEqual([
      "DUPONT-MARTIN Marie",
    ])
  })

  it("does not repeat the teacher in the notes", () => {
    expect(
      read("Chimie | TD | DUPONT Marie", "Marie DUPONT\nSalle 2\\, 3").notes,
    ).toEqual(["Salle 2, 3"])
  })

  it("does not name who sits a remedial test", () => {
    expect(
      read(
        "Audio | PRESENTIEL |",
        "<p>DUPONT Marie</p>\n<p>MARTINPaul</p>\n<p>Epreuve de rattrapage</p>",
      ).notes,
    ).toEqual(["Epreuve de rattrapage"])
    expect(
      read("Audio | PRESENTIEL |", "<p>MARTINPaul</p>\n<p>Groupe 1</p>").notes,
    ).toEqual(["MARTIN Paul", "Groupe 1"])
  })

  it("keeps the middle of a title with more parts", () => {
    expect(read("Marie DUPONT Founder | ACME Studio |  | ")).toMatchObject({
      title: "Marie DUPONT Founder",
      notes: ["ACME Studio"],
    })
  })

  it("hides the speaker who stands for nobody", () => {
    expect(read("Conférence | | DUMBLEDORE Albus").teachers).toEqual([])
  })
})
