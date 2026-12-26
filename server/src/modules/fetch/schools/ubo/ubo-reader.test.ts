import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { uboReader } from "./ubo-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  uboReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      allDay: false,
      start: new Date("2026-10-23T08:00:00Z"),
      end: new Date("2026-10-23T10:00:00Z"),
    }),
  )

describe("uboReader", () => {
  it("reads the course, the type, the group, the teacher and the rooms", () => {
    expect(
      read(
        "UE1.1 EC1 TD2 Droit du travail",
        ["L2 Droit TD 02", "DUPONT Marie", "Apporter le code"],
        "Salle B02 (cap.39),Amphi 1 (Segalen, Brest)",
      ),
    ).toEqual({
      title: "Droit du travail",
      location: "Salle B02, Amphi 1 (Segalen, Brest)",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      canceled: false,
      groups: ["L2 Droit TD 02"],
      notes: ["UE1.1 EC1", "Apporter le code"],
    })
  })

  it("never shows a group, a course or a place as a teacher", () => {
    const lines = [
      "CM Droit civil",
      "DIU Anglais",
      "DU Criminologie",
      "MASTER Histoire",
      "GYMNASE Municipal",
      "Dupont Marie",
      "DUPONT Marie 1",
      "enseignant non encore défini",
      // Two people in one line.
      "DUPONT Marie Martin Anne-Lise",
    ]
    expect(read("Cours", lines).teachers).toEqual([])
    expect(read("Cours", ["Ordinateur 2"]).groups).toEqual([])
  })

  it("keeps the whole name of a teacher", () => {
    const lines = [
      "DE LA TOUR Anne-Marie",
      "DUPONT - MARTIN Jean - Paul",
      "MARTIN Paul (CPD Breton)",
      "BRETON Luc De Paul",
    ]
    expect(read("Cours", lines).teachers).toEqual([
      "DE LA TOUR Anne-Marie",
      "DUPONT-MARTIN Jean-Paul",
      "MARTIN Paul",
      "BRETON Luc De Paul",
    ])
  })

  it.each([
    "CTRL Chimie organique",
    "Examen de biologie cellulaire",
    "Contrôle continu Statistiques",
    "Rattrapage CC Algèbre",
    "Maths CC1",
    "Devoir surveillé Physique",
    "DEVOIR MATHS",
    "Test de rentrée",
    "Biologie marine écrit",
    "Écrit Marketing",
    "UE1 Evaluation",
    "Statistiques S5 - session 2",
    "Rattrapage Algèbre CC1 le 02/12 CC2 le 05/12",
  ])("sees the exam in %s, and keeps its title", (title) => {
    const { type, title: shown } = read(title)
    expect([type, shown]).toEqual([EventType.EXAM, title])
  })

  it.each([
    "Contrôle de gestion",
    "Révision examen Physique",
    "Correction du partiel",
    "Consultation des copies d'examen",
    "Rattrapage TD Chimie",
    "Semaine d'examens",
    "Méthodologie de l'examen",
    "Examens de prévention",
    "Préparation concours blanc",
    "Soutenance de stage",
    "Rattrapage Algèbre",
    "Intégrer ses données à son écrit",
    "Concevoir une évaluation",
  ])("sees no exam in %s", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("moves the dates of the tests from the title to the notes", () => {
    // Even on the day: the test may be an event of its own.
    const dated = read("TD4 Droit du travail (CC1 le 23/10, CC2 le 27/11)")
    expect(dated.title).toBe("Droit du travail")
    expect(dated.type).toBe(EventType.TD)
    expect(dated.notes).toContain("CC1 le 23/10, CC2 le 27/11")

    const nameless = read("Gestion 05/11/2026 - CC2 le 27/11")
    expect(nameless.title).toBe("Gestion")
    expect(nameless.notes).toEqual(["05/11/2026 - CC2 le 27/11"])
  })

  it("never shows the student of a defence or of a second chance", () => {
    const defence = read("VISIO Soutenance DUPONT Marie - Paul MARTIN")
    expect(defence.title).toBe("VISIO Soutenance")
    expect(defence.labels).toEqual(["À distance", "Soutenance"])
    expect(read("session remplacement - Algèbre (S7) Marie DUPONT").title).toBe(
      "session remplacement - Algèbre (S7)",
    )
    expect(read("Soutenance BUT 3 MEI").title).toBe("Soutenance BUT 3 MEI")
  })

  it("does not write twice the group that the lines give", () => {
    const { title, groups } = read("TD L2 SE gr L : Marketing D4", [
      "Groupe SE L",
      "D4",
    ])
    expect([title, groups]).toEqual(["Marketing", ["Groupe SE L", "D4"]])
  })

  it.each([
    ["CM/TD Géologie", EventType.CLASS, ["CM-TD"]],
    ["TP3 Chimie", EventType.TP, []],
    ["Lire et écrire en CM2", EventType.CLASS, []],
    ["SAÉ Réseaux", EventType.PROJECT, []],
    ["CM Écologie en distanciel", EventType.CM, ["À distance"]],
    ["Algèbre - rattrapage suite blocage", EventType.CLASS, ["Rattrapage"]],
    ["Du mémoire à la soutenance", EventType.CLASS, []],
  ])("reads the type of %s", (title, type, labels) => {
    const reading = read(title)
    expect([reading.type, reading.labels]).toEqual([type, labels])
  })

  it.each([
    ["Séance 7", "Séance 7"],
    ["TD4", "TD4"],
    ["UE3", "UE3"],
    ["Biologie 2", "Biologie 2"],
    ["Mécanique des fluides", "Mécanique des fluides"],
  ])("keeps the title %s", (title, shown) => {
    expect(read(title).title).toBe(shown)
  })

  it("removes the kind behind the name of a subject", () => {
    expect(read("UE1 EC4 HG TPB parcours citoyen", ["L1 PE gr. B"])).toEqual(
      expect.objectContaining({
        title: "HG parcours citoyen",
        type: EventType.TP,
        groups: ["L1 PE gr. B"],
        notes: ["UE1 EC4"],
      }),
    )
    expect(read("EPS TD A écrit et oral").groups).toEqual(["TD A"])
    expect(read("EPS - CM Sports collectifs").title).toBe(
      "EPS - Sports collectifs",
    )
    expect(read("TERD TP par groupe").title).toBe("TERD TP par groupe")
  })

  it("keeps the unit that an optional course needs", () => {
    expect(read("UE.12 optionnelle - parcours A").title).toBe(
      "UE.12 optionnelle - parcours A",
    )
  })

  it("drops a line that repeats the course", () => {
    expect(
      read("Fonct. biol. et cycles des algues", ["Fonctions biol. & cycles"])
        .notes,
    ).toEqual([])
    expect(read("Droit public", ["Droit privé"]).notes).toEqual(["Droit privé"])
  })

  it("never loses the group or the number that the title holds", () => {
    const group = read("TD 1a Anglais")
    expect([group.title, group.groups]).toEqual(["Anglais", ["TD 1a"]])
    // Maybe the second class of the series: a note, not a group.
    const number = read("TP2 Chimie")
    expect([number.groups, number.notes]).toEqual([[], ["TP2"]])
  })

  it("sees a cancelled class", () => {
    const { title, canceled, type } = read("ANNULATION DU CM : Biologie")
    expect([title, canceled]).toEqual(["Biologie", true])
    expect(type).toBe(EventType.CLASS)
    expect(read("Annulation des contrats").canceled).toBe(false)
  })

  it("does not guess the type from the room", () => {
    expect(read("Conversation", [], "C 103 (TP)").type).toBe(EventType.CLASS)
  })

  it("keeps the name of the room only", () => {
    const { location } = read(
      "Cours",
      [],
      "B 35**,Salle C101 (24 places),à définir",
    )
    expect(location).toBe("B 35, Salle C101")
  })

  it("sees an exam in the hall that only opens for exams", () => {
    expect(read("Droit civil", [], "Salle 04 Gymnase EXAMENS").type).toBe(
      EventType.EXAM,
    )
    expect(read("Droit civil TD", [], "Salle 04 Gymnase EXAMENS").type).toBe(
      EventType.TD,
    )
    expect(read("Droit civil", [], "Gymnase").type).toBe(EventType.CLASS)
  })
})
