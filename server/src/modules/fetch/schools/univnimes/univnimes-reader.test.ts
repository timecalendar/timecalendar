import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univnimesReader } from "./univnimes-reader"

const read = (lines: string[], uid = "Cours-1-1-1-Index-Education") =>
  univnimesReader(
    fetcherCalendarEventFactory.build({
      uid,
      title: "Cours",
      location: "",
      description: lines.join("\n"),
    }),
  )

describe("univnimesReader", () => {
  it("takes the whole name of the course from the groups", () => {
    expect(
      read([
        "Matière : CHIMIE GENERALE ET INORGANIQU",
        "Enseignant : DUPONT Marie",
        "TD : CM : CHIMIE GENERALE ET INORGANIQUE",
      ]),
    ).toMatchObject({
      title: "CHIMIE GENERALE ET INORGANIQUE",
      teachers: ["DUPONT Marie"],
      type: EventType.CM,
      groups: [],
    })
  })

  it("keeps the real groups, and reads their kind", () => {
    expect(read(["Matière : ANGLAIS", "TD : TD GR 1, TD GR 2"])).toMatchObject({
      title: "ANGLAIS",
      type: EventType.TD,
      groups: ["TD GR 1", "TD GR 2"],
    })
  })

  it("does not choose between two kinds", () => {
    expect(
      read(["Matière : ANGLAIS", "TD : TD GR 1, TP GR 2"]).type ??
        EventType.CLASS,
    ).toBe(EventType.CLASS)
  })

  it("names the course of a room for extra time", () => {
    expect(
      read(["Matière : TIERS TEMPS", "TD : CM : DROIT DES CONTRATS"]).title,
    ).toBe("DROIT DES CONTRATS")
  })

  it("keeps a title that the groups do not complete", () => {
    expect(
      read(["Matière : DROIT DES CONTRATS", "TD : CM : CHIMIE"]),
    ).toMatchObject({
      title: "DROIT DES CONTRATS",
      type: EventType.CM,
      notes: ["CHIMIE"],
    })
  })

  it("reads the kind of a make-up class", () => {
    expect(
      read(["Rattrapage : ", "Matière : ANGLAIS", "TD : TD GR 1"]),
    ).toMatchObject({ type: EventType.TD, labels: ["Rattrapage"] })
  })

  it("does not show who opens the papers of an exam", () => {
    expect(
      read([
        "Matière : DROIT CIVIL",
        "TD : CM : DROIT CIVIL",
        "Type : EXAMEN CT",
        "Mémo : Ouverture des sujets Madame Dupont",
      ]).notes,
    ).toEqual(["EXAMEN CT"])
  })

  it("leaves another format as it is", () => {
    expect(read(["TD : CM : CHIMIE"], "ADE123")).toEqual({})
  })
})
