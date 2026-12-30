import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { Reading, readWith } from "modules/fetch/readers/school-reader"
import { isPrivateNote } from "modules/fetch/readers/text"

const show = (reading: Reading, title = "ALG1 Algèbre TD gr. 2") =>
  readWith(() => reading)(
    fetcherCalendarEventFactory.build({
      title,
      location: "B12 (30 pl.)",
      description: "what the school wrote",
      teachers: [],
      tags: [],
      fields: {},
    }),
  )

describe("readWith", () => {
  it("puts what was read in the event and keeps what the school wrote", () => {
    const event = show({
      title: "Algèbre",
      location: "B12",
      teachers: ["DUPONT Marie", "DUPONT Marie"],
      type: EventType.TD,
      labels: ["À distance"],
      groups: ["L1 gr. 2"],
      notes: ["Apporter le polycopié"],
    })
    expect(event).toMatchObject({
      title: "Algèbre",
      location: "B12",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      description: "Groupe : L1 gr. 2\nApporter le polycopié",
      source: { title: "ALG1 Algèbre TD gr. 2", location: "B12 (30 pl.)" },
    })
    expect(event.tags.map(({ name }) => name)).toEqual(["TD", "À distance"])
  })

  it("keeps the event of the school when a reader fails", () => {
    const event = readWith(() => {
      throw new Error("strange event")
    })(
      fetcherCalendarEventFactory.build({
        title: "Algèbre",
        description: "TEST est malade\nL1",
      }),
    )
    expect(event.title).toBe("Algèbre")
    expect(event.description).toBe("L1")
  })

  it.each(["", "CM", "S10", "Pas de", "Groupe 2"])(
    "keeps the title of the school when the rules only leave '%s'",
    (title) => {
      expect(show({ title }).title).toBe("ALG1 Algèbre TD gr. 2")
    },
  )

  it.each(["IA", "GC9999", "LV2", "P.O.O."])(
    "keeps the short name '%s' that the rules read",
    (title) => {
      expect(show({ title }).title).toBe(title)
    },
  )

  it("does not repeat in the notes what a label says", () => {
    const { description } = show(
      {
        title: "Algèbre",
        type: EventType.EXAM,
        labels: ["Tiers temps", "Rattrapage"],
        notes: ["TP 11"],
      },
      "Examen session 2 préformative - Algèbre (+1/3 tps)",
    )
    expect(description).toBe("TP 11")
  })

  it("never shows a code or a room as a teacher", () => {
    expect(
      show({ teachers: ["DUPONT Marie", "L3 INFO", "X"] }).teachers,
    ).toEqual(["DUPONT Marie"])
  })

  it("does not say the same thing twice", () => {
    const { description } = show({
      title: "Algèbre",
      location: "B12",
      type: EventType.CM,
      teachers: ["DUPONT Marie"],
      groups: ["L1 A", "L1-A", "Algèbre"],
      notes: [
        "ALGEBRE - CM",
        "Dupont Marie",
        "l1 a",
        "----",
        "12",
        "B12",
        "TD",
      ],
    })
    expect(description).toBe("Groupe : L1 A\nTD")
  })

  it("keeps the details of an exam that left its title", () => {
    const { description } = show(
      { title: "Algèbre", type: EventType.EXAM, notes: [] },
      "Examen oral session 2 - Algèbre (+1/3 tps)",
    )
    expect(description).toBe("oral\nsession 2\n1/3 tps")
  })

  it("does not repeat the oral tag, nor take a list of units for extra time", () => {
    const { description } = show(
      { title: "Sciences", type: EventType.EXAM, labels: ["Oral"], notes: [] },
      "Oral de sciences EE1/3/5",
    )
    expect(description).toBe("")
  })

  it("does not take the name of a teacher for a detail of the exam", () => {
    const { description } = show(
      { title: "Gestion", type: EventType.EXAM, notes: [] },
      "Gestion - PETIT BLANC - EXAMEN",
    )
    expect(description).toBe("")
  })
  it("returns the event untouched on an empty reading, still adding a pre-existing type tag", () => {
    const classEvent = fetcherCalendarEventFactory.build({
      title: "Personal appointment",
      description: "Mme DUPONT est hospitalisée",
      type: EventType.CLASS,
      tags: [],
    })
    expect(readWith(() => ({}))(classEvent)).toBe(classEvent)

    const tdEvent = fetcherCalendarEventFactory.build({
      title: "Personal TD",
      type: EventType.TD,
      tags: [],
    })
    const result = readWith(() => ({}))(tdEvent)
    expect(result.tags.map(({ name }) => name)).toEqual(["TD"])
    expect(result.description).toBe(tdEvent.description)
  })
})

describe("readWith on what no school means", () => {
  it.each(["Examen - TEST malade", "Examen - Absence : maladie"])(
    "never adds the note '%s' to the name of a class",
    (title) => {
      expect(show({ title }, "Examen").title).toBe("Examen")
    },
  )

  const typeOf = (title: string) =>
    readWith(() => ({ type: EventType.EXAM }))(
      fetcherCalendarEventFactory.build({ title }),
    ).type

  it.each([
    ["Correction du partiel", EventType.CLASS],
    ["TD Correction examen", EventType.TD],
    ["TD Examen clinique du patient", EventType.TD],
    ["Sémiologie - Terrain 4 - EXAMEN NEUROLOGIQUE", EventType.CLASS],
    ["Examen de la femme enceinte- TP", EventType.TP],
    ["Examen Physique", EventType.EXAM],
    ["Examen Clinique de l'agir et genre", EventType.EXAM],
    ["Examen Neuropsy de l'enfant S6", EventType.EXAM],
    ["CC 1h30 et correction", EventType.EXAM],
  ])("%s is a %s", (title, type) => {
    expect(typeOf(title)).toBe(type)
  })

  it("never names a class after the illness of somebody", () => {
    const note = "Mme DUPONT est hospitalisée"
    const event = fetcherCalendarEventFactory.build({ title: "CM" })
    expect(
      readWith(() => ({ title: note, notes: [note] }))(event),
    ).toMatchObject({ title: "CM", description: "" })
  })

  it("hides the illness of somebody in a description that it did not read", () => {
    const event = fetcherCalendarEventFactory.build({
      title: "TD Algorithmique",
      description: "Mme DUPONT est hospitalisée\nCours reporté au 12/10",
    })
    expect(readWith(() => ({ location: "A1" }))(event).description).toBe(
      "Cours reporté au 12/10",
    )
    // Not an event of the school: a personal calendar stays as it is.
    expect(readWith(() => ({}))(event).description).toBe(event.description)
  })

  it("keeps a note in another alphabet", () => {
    expect(
      readWith(() => ({ notes: ["Travail à faire :", "请带课本", "12"] }))(
        fetcherCalendarEventFactory.build({ title: "Chinois" }),
      ).description,
    ).toBe("Travail à faire :\n请带课本")
  })

  it("never shows a place or a group as a teacher, but a surname can be Salle", () => {
    expect(
      readWith(() => ({
        teachers: ["AMPHI Curie", "Groupe Bleu", "SALLE Marie"],
      }))(fetcherCalendarEventFactory.build()).teachers,
    ).toEqual(["SALLE Marie"])
  })
})

describe("isPrivateNote", () => {
  it.each([
    "Congé maladie",
    "DUPONT malade",
    "Absence : maladie",
    "Mme Dupont est hospitalisée",
    "Étudiants en situation de handicap",
  ])("hides %s", (line) => {
    expect(isPrivateNote(line)).toBe(true)
  })

  it.each([
    "Maladie veineuse thromboembolique",
    "Examen du malade",
    "Maladies auto-inflammatoires",
    "Sociologie du handicap",
    "Relation de soin avec un patient en situation de handicap",
  ])("keeps %s, a subject of study", (line) => {
    expect(isPrivateNote(line)).toBe(false)
  })
})
