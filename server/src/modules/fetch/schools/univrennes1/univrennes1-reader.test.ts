import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univrennes1Reader } from "./univrennes1-reader"

const read = (title: string, lines: string[] = [], location = "", hours = 2) =>
  univrennes1Reader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      start: new Date(Date.UTC(2026, 9, 14, 6)),
      end: new Date(Date.UTC(2026, 9, 14, 6 + hours)),
    }),
  )

describe("univrennes1Reader", () => {
  it("finds the name of the course behind its letters", () => {
    expect(
      read(
        "TP BCO",
        [
          "",
          "Gr 9 BMCP (33) LAS",
          "DUPONT Marie",
          "Bases de chimie organique - UE MAJEURE S3",
          "Merci d'envoyer un mail au secrétariat",
          "(Exported :01/09/2026 08:00)",
        ],
        "B07 - Salle 105 (24 places) (105)",
      ),
    ).toEqual({
      title: "Bases de chimie organique",
      location: "B07 - Salle 105",
      teachers: ["DUPONT Marie"],
      type: EventType.TP,
      labels: [],
      groups: ["Gr 9 BMCP (33) LAS"],
      canceled: false,
      notes: ["BCO"],
    })
  })

  it("never shows a group, a degree or a course as a teacher", () => {
    const { teachers } = read("Gestion CM", [
      "MASTER Finance",
      "DU Criminologie",
      "BUT Alternance",
      "IUT Lannion",
      "CRYPTO Classique",
      "MATHEMATIQUES FONDAMENTALES",
      "Bases De Chimie",
    ])
    expect(teachers).toEqual([])
    expect(read("Gestion CM", ["DU MARTIN Paul"]).teachers).toEqual([
      "DU MARTIN Paul",
    ])
  })

  it("reads a teacher in capitals, but not a subject", () => {
    const { teachers, notes } = read("CM Optique", [
      "DUPONT MARIE",
      "SCIENCE POLITIQUE",
      "OPTIM SNS",
      "SNS",
    ])
    expect(teachers).toEqual(["DUPONT MARIE"])
    expect(notes).toEqual(["SCIENCE POLITIQUE", "OPTIM SNS"])
  })

  it("drops the internal lists and the machines of a laboratory", () => {
    const lines = ["DUPONT Marie", "Banc Jominy", "E-M2-Aléa", "Reclin-choix A"]
    expect(read("TP Matériaux", lines).notes).toEqual([])
    expect(read("TP Matériaux", lines, "B01 - 049").notes).toEqual([
      "Banc Jominy",
    ])
  })

  it("does not lose the group that another number hides", () => {
    const { groups } = read("Droit des contrats G2", ["NOMOS 2 (12)"])
    expect(groups).toEqual(["NOMOS 2 (12)", "Groupe 2"])
  })

  it.each([
    ["THER-S3-CC", EventType.EXAM],
    ["CC de substitution MAT2", EventType.EXAM],
    ["R1_10_Ener1 Test", EventType.EXAM],
    ["R3.01 Web TD noté 2B I", EventType.EXAM],
    ["4.1.1 Examen Contrôle de gestion", EventType.EXAM],
    ["R2_02_CC2_TD_A1", EventType.TD],
    ["Contrôle de gestion CM", EventType.CM],
    ["Consultation copies CC1", EventType.CLASS],
    ["TD Révisions CC1", EventType.TD],
    ["Bilan et évaluation des troubles du langage", EventType.CLASS],
    ["M1 CM Accueil", EventType.CLASS],
    ["Management de projet", EventType.CLASS],
    ["SAé 4.1 Autonomie", EventType.PROJECT],
    ["Examen oral de biologie", EventType.EXAM],
    ["QCM Chimie des solutions", EventType.EXAM],
    ["Oraux blancs agreg", EventType.EXAM],
    ["Contrôle de réception des matériaux", EventType.CLASS],
    ["SAé_3_02_ESE libre_B51_Contrôle", EventType.EXAM],
    ["CMD3-TD Statistiques", EventType.TD],
  ])("reads the type of %s", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it("does not choose between two types", () => {
    const { title, type, labels } = read("CM/TD Mécanique des matériaux")
    expect(title).toBe("Mécanique des matériaux")
    expect(type).toBe(EventType.CLASS)
    expect(labels).toEqual(["CM-TD"])
  })

  it.each([
    ["R3.05 Telecom3 TD 2B RT", "Telecom3", ["TD 2B RT"], []],
    [
      "1.1.04 Institutions publiques TD G5",
      "Institutions publiques",
      ["Groupe 5"],
      [],
    ],
    ["5.10-TD--R- A Nutrition", "Nutrition", ["Parcours A"], []],
    ["6.01-C--SAE- Innover", "SAE Innover", [], []],
    ["P3 - CM - Parasitologie", "P3 - Parasitologie", [], []],
    ["TP5 Analyse des sols", "Analyse des sols", [], ["TP 5"]],
  ])("cuts what surrounds the name in %s", (title, name, groups, notes) => {
    const reading = read(title)
    expect(reading.title).toBe(name)
    expect(reading.groups).toEqual(groups)
    expect(reading.notes).toEqual(notes)
  })

  it.each([
    "UE1-G4",
    "Rattrapage TP",
    "Droit pénal AK 07",
    "TP Optique (UE2) / TP Lasers (UE2)",
    "Présentation des stages GR 1 - GR 2",
    "CC1 TP Optique G2",
  ])("keeps the title %s", (title) => {
    expect(read(title).title).toBe(title)
  })

  it("keeps the number of a door that the name of the room needs", () => {
    expect(
      read("OM", [], "B05E - TD (104),B42 - Amphi N (003) [180p],.").location,
    ).toBe("B05E - TD (104), B42 - Amphi N")
  })

  it("reads a class canceled in place of its room", () => {
    const { canceled, location } = read("CM/TD - MF1", [], "Cours annulé")
    expect(canceled).toBe(true)
    expect(location).toBe("")
  })

  it("reads an exam from the campus that watches it", () => {
    const line = "CCE (Beaulieu)"
    expect(read("Optique", [line])).toMatchObject({
      type: EventType.EXAM,
      notes: [],
    })
  })

  it("takes a whole day of exams for a period", () => {
    expect(read("Examens S7").type).toBe(EventType.EXAM)
    expect(read("Examens S7", [], "Amphi A", 10).type).toBe(EventType.CLASS)
  })

  it("does not take a defence for an exam", () => {
    expect(read("TPA2 Soutenances de projet")).toMatchObject({
      type: EventType.PROJECT,
      labels: ["Soutenance"],
    })
  })

  it("shows neither a module nor a bare number as a group", () => {
    const { groups } = read("Droit du travail", [
      "5.1",
      "R3.05-Droit du travail",
      "S3_DROIT",
    ])
    expect(groups).toEqual(["5.1"])
  })
})
