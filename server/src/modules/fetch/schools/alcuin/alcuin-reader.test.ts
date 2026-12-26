import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { alcuinReader } from "./alcuin-reader"

const read = (title: string, description = "", location = "") =>
  alcuinReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("alcuinReader", () => {
  it("reads a title that starts with the kind", () => {
    expect(
      read(
        "TD groupe 6 - Anglais 3",
        [
          "Ressources : ",
          " - B12",
          " - B13",
          "",
          "Formateurs : ",
          " - DUPONT Marie",
          " - Intervenant à définir",
          "",
          "Groupes : ",
          " - DELTA2C TD06",
        ].join("\n"),
        ["B12; ", "B13"].join("\n"),
      ),
    ).toEqual({
      title: "Anglais 3",
      location: "B12 / B13",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["DELTA2C TD06"],
      notes: [],
    })
  })

  it("reads a title that ends with the kind and the session", () => {
    expect(
      read(
        "Thermodynamique - FR - TD Gr 03 (35) - S4",
        [
          "Formateurs : ",
          " - martin paul",
          "",
          "Groupes : ",
          " - 1A P2029 TD 3",
        ].join("\n"),
      ),
    ).toEqual({
      title: "Thermodynamique",
      location: "",
      teachers: ["Martin Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["1A P2029 TD 3"],
      notes: ["En français", "Séance 4"],
    })
  })

  it("reads a test", () => {
    expect(
      read(
        "Eval : CT - Session 1 : Acoustique",
        ["Groupes : ", " - GECD1"].join("\n"),
      ),
    ).toMatchObject({
      title: "Acoustique",
      type: EventType.EXAM,
      notes: ["Contrôle terminal", "Session 1"],
    })
  })

  it("reads a test behind its room", () => {
    expect(
      read("AMPHI 2 - Eval : CT - Session 2 : Droit du travail"),
    ).toMatchObject({
      title: "Droit du travail",
      type: EventType.EXAM,
      notes: ["AMPHI 2", "Contrôle terminal", "Session 2"],
    })
  })

  it("keeps a course on evaluation as a class", () => {
    expect(read("CM - Evaluation et mesures des impacts")).toMatchObject({
      title: "Evaluation et mesures des impacts",
      type: EventType.CM,
    })
  })

  it("keeps the survey on the courses as a class", () => {
    expect(read("Evaluation des enseignements - Semestre 5")).toMatchObject({
      title: "Evaluation des enseignements - Semestre 5",
      type: EventType.CLASS,
    })
  })

  it("keeps the preparation of a defence as a class", () => {
    expect(read("Préparation soutenance")).toMatchObject({
      type: EventType.CLASS,
      labels: [],
    })
  })

  it("says in the notes only what the group does not say", () => {
    const groups = "Groupes : \n - SIP P2029 - VOIE B - TD 08"
    expect(read("SIP - FR - TD Gr 08 voie B (30) - S19", groups).notes).toEqual(
      ["En français", "Séance 19"],
    )
    expect(read("SIP - TD Gr 07 (30)", groups).notes).toEqual(["TD Gr 07"])
    expect(read("Projet Groupe 8 - Robotique", groups).notes).toEqual([])
  })

  it("takes groups, headcounts and codes out of the title", () => {
    expect(read("Algorithmique - Voie H Gr 01 (30) - S9")).toMatchObject({
      title: "Algorithmique",
      notes: ["Voie H Gr 01", "Séance 9"],
    })
    expect(read("Gr 01-02 - Energie - CM Energie - S8")).toMatchObject({
      title: "Energie",
      type: EventType.CM,
    })
    expect(
      read("Italien - Cours de Langues Italien LC0508 - S15").title,
    ).toEqual("Italien")
  })

  it("keeps the name of a project", () => {
    expect(read("Projet Urbain - Projet GCE")).toMatchObject({
      title: "Projet Urbain",
      type: EventType.PROJECT,
      notes: ["Projet GCE"],
    })
  })

  it("does not number an event that comes once", () => {
    expect(read("Evènement CS - Alumni - S1")).toMatchObject({
      title: "Evènement CS - Alumni",
      notes: [],
    })
    expect(read("EDP - Exam - S3")).toMatchObject({
      title: "EDP",
      type: EventType.EXAM,
      notes: [],
    })
  })

  it("does not take a defence for an exam", () => {
    expect(read("Soutenance Projet Urbain - Projet GCE")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("shows a room once", () => {
    expect(
      read(
        "Physique",
        "",
        "a.105 - a.109, Eiffel; \na.105, Eiffel; \na.109, Eiffel",
      ).location,
    ).toBe("a.105, Eiffel / a.109, Eiffel")
    expect(
      read("Physique - TP Gr 04 (25) salle MF.010 -Eiffel - S3"),
    ).toMatchObject({ title: "Physique", location: "MF.010, Eiffel" })
  })

  it("marks a presentation on Teams", () => {
    expect(read("Présentation VIA TEAMS des parcours").labels).toEqual([
      "À distance",
    ])
  })
})
