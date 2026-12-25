import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { efreiReader } from "./efrei-reader"

const read = (title: string, description = "", location = "") =>
  efreiReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("efreiReader", () => {
  it("reads the labelled lines", () => {
    expect(
      read(
        "Outils mathématiques",
        [
          "Code module: ST2OMI",
          "Enseignant(s): DUPONT Marie, MARTIN Paul",
          "Groupes(s): I2_ES2, I2_ES1",
          "Modalité : Présentiel",
          "Activité: CTD",
        ].join("\n"),
        "Efrei Bat. C C001",
      ),
    ).toEqual({
      title: "Outils mathématiques",
      location: "Bat. C C001",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.CLASS,
      labels: ["CM-TD"],
      groups: ["I2_ES2", "I2_ES1"],
      notes: [],
    })
  })

  it("reads a written exam and what is allowed", () => {
    expect(
      read(
        "Systèmes Temps-Réel",
        [
          "Groupes(s): I2_ES2",
          "Modalité : Présentiel",
          "Activité: DE",
          "Support(s) autorisé(s):",
          "Calculatrice",
        ].join("\n"),
        "Efrei Bat. C C001",
      ),
    ).toMatchObject({
      type: EventType.EXAM,
      labels: [],
      notes: ["Supports autorisés : Calculatrice"],
    })
  })

  it("reads the older page", () => {
    expect(
      read(
        "Cloud Computing (CTD Grp.PAR1)",
        "DUPONT Marie",
        "Efrei Bat. EXT VISIO",
      ),
    ).toEqual({
      title: "Cloud Computing",
      location: "Visio",
      teachers: ["DUPONT Marie"],
      type: EventType.CLASS,
      labels: ["CM-TD", "À distance"],
      groups: ["PAR1"],
      notes: [],
    })
  })

  it("keeps a remark out of the teachers", () => {
    expect(
      read("Bases de données (TP)", "Apporter un ordinateur"),
    ).toMatchObject({
      title: "Bases de données",
      type: EventType.TP,
      teachers: [],
      notes: ["Apporter un ordinateur"],
    })
  })

  it("shows personal work, which has no tag of its own", () => {
    expect(read("Verre et lumière", "Activité: TPA")).toMatchObject({
      type: EventType.CLASS,
      notes: ["Travail personnel"],
    })
  })

  it("does not take a defence for an exam", () => {
    expect(read("Soutenance verre", "Activité: CTD")).toMatchObject({
      type: EventType.CLASS,
      labels: ["CM-TD", "Soutenance"],
    })
  })

  it("splits two teachers on one line", () => {
    expect(
      read("Réseaux (TD Grp.PAR1)", "DUPONT Marie/MARTIN Paul"),
    ).toMatchObject({ teachers: ["DUPONT Marie", "MARTIN Paul"], notes: [] })
  })

  it("keeps a course on tests as a class", () => {
    expect(
      read("Audit de sécurité & Tests d'Intrusion (CTD Grp.PAR1)"),
    ).toMatchObject({
      title: "Audit de sécurité & Tests d'Intrusion",
      type: EventType.CLASS,
    })
  })

  it("shows no room when the class is online and on site", () => {
    expect(
      read(
        "Réseaux",
        ["Modalité : Comodal", "Activité: CM"].join("\n"),
        "Comodal",
      ),
    ).toMatchObject({ location: "", type: EventType.CM, notes: ["Comodal"] })
  })
})
