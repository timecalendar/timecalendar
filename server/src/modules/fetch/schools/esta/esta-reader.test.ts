import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { estaReader } from "./esta-reader"

const read = (title: string, description = "", location = "", hours = 2) =>
  estaReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date("2027-01-04T08:00:00Z"),
      end: new Date(Date.UTC(2027, 0, 4, 8 + hours)),
    }),
  )

describe("estaReader", () => {
  it("reads the group, the course and the teachers", () => {
    expect(
      read(
        "B3S7 G2 - Comptabilité générale - Salle 11 - ACME - TD",
        "Comptabilité générale - DUPONT Marie, MARTIN Paul - Salle 11 - ACME",
        "Salle 11 - ACME",
      ),
    ).toEqual({
      title: "Comptabilité générale",
      location: "Salle 11 - ACME",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["B3S7 G2"],
      notes: [],
    })
  })

  it("reads an exam and its instructions", () => {
    expect(
      read(
        "B3S7 Droit - Salle 1 - Examens",
        [
          "Droit - Aucun document autorisé",
          "Calculatrice - DUPONT Marie - Salle 1",
        ].join("\n"),
        "Salle 1",
      ),
    ).toMatchObject({
      title: "Droit",
      type: EventType.EXAM,
      teachers: ["DUPONT Marie"],
      notes: ["Aucun document autorisé", "Calculatrice"],
    })
  })

  it("keeps the week of exams as a class", () => {
    expect(read("PARTIELS - Examens", "PARTIELS", "", 96)).toMatchObject({
      title: "PARTIELS",
      type: EventType.CLASS,
    })
    const both = "Partiels / Soutenances"
    expect(read(`B3S7 ${both} - Examens`, both, "", 120).type).toBe(
      EventType.CLASS,
    )
    const resits = "RATTRAPAGES (ou entreprise)"
    expect(read(`B3S7 ${resits} - Examens`, resits, "", 120)).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
  })

  it("keeps a name with dashes", () => {
    expect(read("Férié - Pâques", "Férié - Pâques")).toMatchObject({
      title: "Férié - Pâques",
      teachers: [],
      groups: [],
    })
  })

  it("reads a defence, with two spaces in the title", () => {
    expect(
      read("B3S7 Soutenance  - Soutenances", "Soutenance  - DUPONT Marie"),
    ).toMatchObject({
      title: "Soutenance",
      type: EventType.CLASS,
      groups: ["B3S7"],
      labels: ["Soutenance"],
      notes: [],
    })
  })

  it("marks a test that the kind does not say", () => {
    expect(
      read("B3S9 Placement test Anglais - TD", "Placement test Anglais"),
    ).toMatchObject({
      title: "Placement test Anglais",
      type: EventType.EXAM,
    })
  })

  it("reads the work without a teacher, with an empty field", () => {
    expect(
      read(
        "B3S9 Stratégie - THE",
        "Stratégie - Travail en autonomie -  - DUPONT Marie",
      ),
    ).toMatchObject({
      title: "Stratégie",
      teachers: ["DUPONT Marie"],
      labels: ["En autonomie"],
      notes: ["Travail en autonomie"],
    })
  })

  it("leaves out a kind that says nothing", () => {
    expect(
      read("B9S9 Pitch - Salle 9 - THE", "Pitch - Salle 9", "Salle 9"),
    ).toMatchObject({ title: "Pitch", notes: [] })
  })
})
