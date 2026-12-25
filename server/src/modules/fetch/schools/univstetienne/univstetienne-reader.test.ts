import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { univstetienneReader } from "./univstetienne-reader"

const read = (
  title: string,
  description: string[] = [],
  event: Partial<FetcherCalendarEvent> = {},
) =>
  univstetienneReader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location: "",
      ...event,
    }),
  )

describe("univstetienneReader", () => {
  it("reads a class, its groups and its teachers", () => {
    expect(
      read(
        "*TD B3 - Techniques commerciales",
        [
          "1234567890123",
          "TD B.3 (L2)",
          "TD B.3 (L2)",
          "LICENCE GESTION 2 IAE",
          "DUPONT MARIE (IAE)",
          "MARTIN Paul",
          "virtuel_IAE",
        ],
        { location: "TRF_K001,Salle J102 (40p)" },
      ),
    ).toEqual({
      title: "Techniques commerciales",
      location: "Tréfilerie K001, Salle J102",
      teachers: ["DUPONT MARIE", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["TD B.3 (L2)", "LICENCE GESTION 2 IAE"],
      canceled: undefined,
      notes: [],
    })
  })

  it("does not take a group, a room or a service for a teacher", () => {
    expect(
      read("Anglais", [
        "GROUPE EM",
        "MASTER DESIGN",
        "FORMATION INITIALE",
        "AMPHI NORD",
        "SURVEILLANTS EXAMENS",
        "LEA ESPAGNOL",
        "ANGLAIS RENFORCE",
      ]).teachers,
    ).toEqual([])
  })

  it("moves the code and the semester of a title to the notes", () => {
    expect(read("R311 Hydraulique TP A1", ["A1"])).toMatchObject({
      title: "Hydraulique",
      type: EventType.TP,
      groups: ["A1"],
      notes: ["R311"],
    })
    expect(read("S4-Education et santé TD3", ["L2 SED"])).toMatchObject({
      title: "Education et santé",
      type: EventType.TD,
      notes: ["Semestre 4", "TD 3"],
    })
  })

  it("keeps the parts of a title that tell two classes apart", () => {
    const titles = [
      "Droit pénal 2",
      "Galop TD Droit civil en K019, TD Droit fiscal en D02",
      "SAE2.02",
      "Biochimie des gènes Groupe 1ABC",
      "R3.01",
    ]
    expect(titles.map((title) => read(title).title)).toEqual(titles)
    expect(read("CM E-marketing 2").title).toBe("E-marketing 2")
  })

  it("says that a class is of two types", () => {
    expect(read("CM/TD Compilation (20)")).toMatchObject({
      title: "Compilation",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
  })

  it("reads the exams", () => {
    const exams = [
      "Examen écrit Anglais",
      "CC1 Introduction au droit",
      "Galop Droit pénal",
      "Contrôle Matériaux (60)",
      "Contrôle continu Programmation",
      "Education populaire EVALUATION",
      "Evaluation Français",
      "Examen blanc Anglais",
      "Partiel Histoire",
    ]
    expect(
      exams.filter((title) => read(title).type !== EventType.EXAM),
    ).toEqual([])
    expect(read("Rattrapage Droit civil (oral)").type).toBe(EventType.EXAM)
  })

  it("does not take a class for an exam", () => {
    const classes = [
      "Contrôle de gestion",
      "Contrôle qualité",
      "Révision examen Biologie",
      "Correction du partiel",
      "Evaluation des enseignements",
      "Rattrapage S1 Droit civil",
      "Soutenances de stage",
      "Consultation des copies d'examens",
      "Préparation à l'oral",
    ]
    expect(
      classes.filter((title) => read(title).type === EventType.EXAM),
    ).toEqual([])
    expect(read("Rattrapage S1 Droit civil").labels).toEqual(["Rattrapage"])
    expect(read("Soutenances de stage").labels).toEqual(["Soutenance"])
    // The initials of the teacher.
    expect(
      read("Diagnostic financier CC", ["DUPONT MARIE", "CLERVAL CAMILLE"]).type,
    ).toBe(EventType.CLASS)
  })

  it("takes the exams of a semester for an exam only with a room", () => {
    const typeOf = (location: string, end: string) =>
      read("L2 - EXAMENS S1", [], {
        location,
        start: new Date("2025-01-06T07:00:00Z"),
        end: new Date(end),
      }).type
    expect(typeOf("K001", "2025-01-06T19:00:00Z")).toBe(EventType.CLASS)
    expect(typeOf("", "2025-01-06T09:00:00Z")).toBe(EventType.CLASS)
    expect(typeOf("K001", "2025-01-06T09:00:00Z")).toBe(EventType.EXAM)
  })

  it("keeps two groups of a title together", () => {
    expect(read("TD Gr A et Gr B - Droit social")).toMatchObject({
      title: "Droit social",
      groups: ["Gr A et Gr B"],
    })
    expect(read("Anglais Groupes G7 à G12").title).toBe(
      "Anglais Groupes G7 à G12",
    )
    expect(read("S3-5 Allemand").title).toBe("S3-5 Allemand")
  })

  it("does not repeat a group that a line gives", () => {
    const groupsOf = (title: string, line: string) => read(title, [line]).groups
    expect(groupsOf("R5.04 PPP TD Fi3", "FI 3")).toEqual(["FI 3"])
    expect(groupsOf("Musculation G2", "ENT G2")).toEqual(["ENT G2"])
    expect(groupsOf("Vente TD C", "TC2C - BDMRC")).toEqual(["TC2C - BDMRC"])
    expect(groupsOf("Vente TD A", "LICENCE A2")).toEqual(["LICENCE A2", "TD A"])
    expect(read("R5-04 OML5 TD B ESE", ["S5 TD B ESE"])).toMatchObject({
      title: "OML5",
      groups: ["S5 TD B ESE"],
    })
  })

  it("reads the teacher that a title writes after the room", () => {
    expect(
      read("Italien TD - LICENCES SHS (Salle Papin A101) DUPONT MARIE"),
    ).toMatchObject({
      title: "Italien - LICENCES SHS",
      location: "Salle Papin A101",
      teachers: ["DUPONT MARIE"],
    })
    expect(
      read("Italien TD (Salle Papin A101) M.DUPONT EVALUATION"),
    ).toMatchObject({ type: EventType.EXAM, teachers: ["M. DUPONT"] })
  })

  it("leaves no empty bracket", () => {
    expect(
      read("ESE ElenSpé3 TP B2 ESE (TP P. Dupont)", [
        "S3 TP B2 ESE",
        "DUPONT PAUL",
      ]).title,
    ).toBe("ESE ElenSpé3")
    expect(read("TP Formulation (G1 - EXP2)").title).toBe("Formulation (EXP2)")
  })

  it("guesses a TP from one half group only for a numbered course", () => {
    expect(read("R1.01 TIC B1", ["TP Gr B1"]).type).toBe(EventType.TP)
    expect(read("Porte ouverte", ["TP Gr B1"]).type).toBe(EventType.CLASS)
  })

  it("takes a cancelled class, and removes the word from the title", () => {
    expect(read("Annulé 17/11 Anglais G3", ["L1 LCA"])).toMatchObject({
      title: "Anglais",
      canceled: true,
      groups: ["L1 LCA", "G3"],
    })
    expect(read("UE Génétique ANNULE").title).toBe("UE Génétique")
    expect(read("Droit de l'annulation").canceled).toBeUndefined()
  })

  it("drops the remarks between planners, and keeps those for students", () => {
    expect(
      read("Droit civil", [
        "merci d'affecter la salle 12",
        "2 intervenants seront présents pour échanger avec vous",
      ]).notes,
    ).toEqual(["2 intervenants seront présents pour échanger avec vous"])
  })

  it("does not show an absent teacher as a room", () => {
    expect(read("Anglais", [], { location: "ABSENTE" })).toMatchObject({
      location: "",
      notes: ["Enseignant absent"],
    })
    expect(read("Anglais", [], { location: "SALLE EN ATTENTE" }).location).toBe(
      "Salle à confirmer",
    )
  })

  it("cuts the initials of the teacher", () => {
    const teachers = ["DUPONT MARIE", "MARTIN ANNE LISE"]
    expect(read("R502 Négocier MD TDB - MDEE", teachers).title).toBe(
      "Négocier - MDEE",
    )
    expect(read("Cinétique chimique (ALM) CM", teachers).title).toBe(
      "Cinétique chimique",
    )
    expect(read("Cinétique chimique XY", teachers).title).toBe(
      "Cinétique chimique XY",
    )
    expect(read("S5-Méthodologie TD- M DUPONT", teachers).title).toBe(
      "Méthodologie",
    )
  })

  it("reads the teacher and the room that only the title gives", () => {
    expect(
      read("S5 Italien TD DUPONT Marie  (Salle A122 Site Papin)", ["L3 SED"]),
    ).toMatchObject({
      title: "S5 Italien",
      location: "Salle A122 site Papin",
      teachers: ["DUPONT Marie"],
    })
    expect(
      read("Droit CM salle K018", [], { location: "Salle K018" }).title,
    ).toBe("Droit salle K018")
  })

  it("takes no group for a teacher", () => {
    expect(read("Tiers temps", ["TDA SIMD (L3)"])).toMatchObject({
      teachers: [],
      groups: ["TDA SIMD (L3)"],
    })
  })

  it("marks the test of a course about interventions", () => {
    expect(read("CC Oral Intervention").type).toBe(EventType.EXAM)
    expect(read("TD Intervention DS").type).toBe(EventType.TD)
  })

  it.each([
    ["UEOS (TP) : UEOS Tennis pratique", "UEOS Tennis pratique"],
    ["TD D'ANGLAIS", "ANGLAIS"],
  ])("cleans %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })
})
