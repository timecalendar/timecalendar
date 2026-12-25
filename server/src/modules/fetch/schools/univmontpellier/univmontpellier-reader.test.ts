import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univmontpellierReader } from "./univmontpellier-reader"

const read = (
  title: string,
  description: string[] = [],
  location = "",
  hours = 2,
) =>
  univmontpellierReader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location,
      start: new Date("2030-01-07T08:00:00Z"),
      end: new Date(Date.UTC(2030, 0, 7, 8 + hours)),
    }),
  )

describe("univmontpellierReader", () => {
  it("takes the name of a sciences course from the description", () => {
    expect(
      read(
        "HAX999C Gr B",
        [
          "#VERIFIE#01/02/2030##TRANSFERE#1234567#02/02/2030#",
          "L2 Chimie - TP B",
          "Chimie de l?environnement",
          "DUPONT   MARIE",
          "Transféré",
          "MARTIN DURAND   PAUL",
        ],
        "TP H001,TP H002",
      ),
    ).toEqual({
      title: "Chimie de l'environnement",
      location: "TP H001, TP H002",
      teachers: ["DUPONT Marie", "MARTIN DURAND Paul"],
      type: EventType.TP,
      labels: [],
      groups: ["L2 Chimie - TP B"],
      notes: [],
    })
  })

  it("never shows a placeholder, a project or a group as a teacher", () => {
    expect(
      read("Gestion CM", [
        "ZZ PHARMA   A DEFINIR",
        "PROJET   TUTEURE",
        "VACATAIRE   UN",
        "L1 PROMO",
        "Salle numérique",
      ]).teachers,
    ).toEqual([])
  })

  it("keeps the notes between planners and the names of students away", () => {
    const { notes, teachers } = read("Anglais TD", [
      "Demande par mail le 12/06",
      "MARIE DUPONT",
      "Apporter un ordinateur",
      "MARTIN   PAUL",
      "Annulé",
    ])
    expect(notes).toEqual(["Apporter un ordinateur"])
    expect(teachers).toEqual(["MARTIN Paul"])
  })

  it.each([
    ["ECUE 9011 Didactique des langues LIC 1", "Didactique des langues"],
    ["R9.15-TD Enzymologie TDB", "Enzymologie"],
    ["TD Droit pénal général", "Droit pénal général"],
    ["Finance de l'entreprise CTD G2", "Finance de l'entreprise"],
    [
      "UE 907 LIC 3 et UE 909 LIC 2 Français",
      "UE 907 LIC 3 et UE 909 LIC 2 Français",
    ],
    ["TD1 préparation du TP Biochimie", "TD1 préparation du TP Biochimie"],
  ])("cleans the title %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it("removes a teacher from the title only when the description proves it", () => {
    const title = "Droit de la fonction publique - Marie"
    expect(read(title, ["DUPONT   MARIE"]).title).toBe(
      "Droit de la fonction publique",
    )
    expect(read(title).title).toBe(title)
  })

  it.each([
    ["Examen Mécanique des sols", "Mécanique des sols"],
    ["Contrôle Acoustique", "Acoustique"],
    ["DST 2nde EVALUATION ECUE 9042 Musique", "Musique"],
    ["SAE 9.3 - EVALUATION-A", "SAE 9.3 - EVALUATION-A"],
    [
      "ECUE 9021 Arts visuels LIC 3 Evaluation",
      "Arts visuels LIC 3 Evaluation",
    ],
    ["TP contrôle Hématologie", "Hématologie"],
    ["Anglais - Test", "Anglais - Test"],
    ["CC2 Mathématiques", "CC2 Mathématiques"],
  ])("marks the exam %s", (title, expected) => {
    const reading = read(title)
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.title).toBe(expected)
  })

  it.each([
    ["Contrôle de gestion avancé CM", EventType.CM],
    ["Contrôle Physique Ondulatoire TD", EventType.TD],
    ["Cartes de contrôle TP", EventType.TP],
    ["Examens courants en biochimie médicale TD", EventType.TD],
    ["Consultation de copies examen", EventType.CLASS],
    ["Révision examen", EventType.CLASS],
    ["Rattrapage cours Topologie", EventType.CLASS],
    ["Rattrapage Polymères naturels", EventType.CLASS],
    ["Soutenances de stage long", EventType.CLASS],
    ["Techniques d'évaluation", EventType.CLASS],
    ["Test de langues", EventType.CLASS],
    ["CM Organisation d'un examen de biologie", EventType.CM],
    ["Gestion de projet", EventType.CLASS],
  ])("does not mark %s as an exam or a project", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it("takes a whole day of exams for a period", () => {
    const title = "EXAMENS DFGSM9 session 2"
    expect(read(title, [], "Amphi A", 5).type).toBe(EventType.EXAM)
    expect(read(title, [], "", 5).type).toBe(EventType.EXAM)
    expect(read(title, [], "Amphi A", 10).type).toBe(EventType.CLASS)
  })

  it("labels a defence and never shows whose it is", () => {
    const reading = read("Soutenance Marie DUPONT", ["Marie DUPONT"])
    expect(reading.title).toBe("Soutenance")
    expect(reading.labels).toEqual(["Soutenance"])
    expect(reading.notes).toEqual([])
  })

  it("does not take a course for a group", () => {
    const reading = read("HAX998X", ["L3 Maths", "Groupes et anneaux 1"])
    expect(reading.title).toBe("Groupes et anneaux 1")
    expect(reading.groups).toEqual(["L3 Maths"])
  })

  it("keeps the groups of the title that the description does not know", () => {
    const known = read("HAX997X Maths GrF2", [
      "Portail Maths - Gr F2 - Mineure Physique",
      "Algèbre",
    ])
    expect(known.title).toBe("Algèbre")
    expect(known.groups).toEqual(["Portail Maths - Gr F2 - Mineure Physique"])
    expect(known.notes).toEqual([])
    const unknown = read("HAX997X Série 1 + BioME NPP", ["L2 SV", "Algèbre"])
    expect(unknown.groups).toEqual(["L2 SV", "Série 1 + BioME"])
    expect(unknown.notes).toEqual(["NPP"])
  })

  it("keeps the link of a meeting, and no code of a module", () => {
    const link = "lien visio : https://example.org/j/123"
    const reading = read("R9.02 Anglais", [link, "HA1I99V"])
    expect(reading.notes).toEqual([link])
  })

  it("guesses a lab only when the groups and the room say so", () => {
    const groups = ["L2 STEE - TP 2", "Hydrologie"]
    expect(read("HAT999T", groups, "TP23.01").type).toBe(EventType.TP)
    expect(read("HAT999T", groups, "SC1.01").type).toBe(EventType.CLASS)
    expect(read("Travail en autonomie - TPC2").type).toBe(EventType.CLASS)
  })

  it("does not guess a lecture from the size of the room", () => {
    expect(read("Pharmacologie", [], "Amphi A").type).toBe(EventType.CLASS)
  })

  it("reads two kinds as one mixed class, and a group as no kind", () => {
    const mixed = read("Algorithmique CM/TD")
    expect(mixed.type).toBe(EventType.CLASS)
    expect(mixed.labels).toEqual(["CM-TD"])
    expect(read("TP Microbiologie TDB").type).toBe(EventType.TP)
  })

  it("reads a class online, and one without a room", () => {
    const online = read("Anglais", [], "Classe Virtuelle (CV)")
    expect(online.labels).toEqual(["À distance"])
    expect(read("Anglais", [], "Salle indéterminée").location).toBe("")
  })

  it.each([
    ["TD chimie des solutions TDB", "Chimie des solutions"],
    ["TP massé Rugby GR2", "TP massé Rugby"],
    ["L2PE B - ECUE 3023 EPS", "EPS"],
    ["UE 7 Embryologie -", "Embryologie"],
    ["TP RECYCLAGE MPI-1_SDM_S5", "RECYCLAGE MPI-1 SDM S5"],
    ["SAé3.02-TD Microscopie TDB", "SAé3.02 - Microscopie"],
  ])("cleans %s into %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it("removes the marks around a group", () => {
    expect(read("Physique", ["*PCSI - Gr G", "[PEIP-A2]"]).groups).toEqual([
      "PCSI - Gr G",
      "PEIP-A2",
    ])
  })
})
