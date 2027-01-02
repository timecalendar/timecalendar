import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univlemansReader } from "modules/fetch/schools/univlemans/univlemans-reader"

const START = new Date("2026-01-12T08:00:00Z")

const read = (
  title: string,
  description: string[] = [],
  location = "",
  hours = 2,
) =>
  univlemansReader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location,
      start: START,
      end: new Date(START.getTime() + hours * 3_600_000),
      allDay: false,
    }),
  )

const titlesOfType = (type: EventType, titles: string[]) =>
  titles.filter((title) => read(title).type === type)

describe("univlemansReader", () => {
  it("reads a whole class", () => {
    expect(
      read(
        "TD-MACROECONOMIE-TD 03-L2S3*",
        ["L2- P. ENTREPRISE 1", "DUPONT MARIE", "MARTIN Paul", "Calculatrice"],
        "M 104 - 43pl -22+1 D",
      ),
    ).toEqual({
      title: "MACROECONOMIE",
      location: "M 104",
      teachers: ["DUPONT MARIE", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["L2- P. ENTREPRISE 1"],
      notes: ["TD 03", "Calculatrice"],
    })
  })

  it("cleans the titles of every faculty", () => {
    const clean = (title: string) => {
      const { title: name, type, notes } = read(title)
      return [name, type, notes]
    }

    expect(clean("TD2 Histoire moderne")).toEqual([
      "Histoire moderne",
      EventType.TD,
      ["TD2"],
    ])
    expect(clean("[TD-R] Droit bancaire")).toEqual([
      "Droit bancaire",
      EventType.TD,
      [],
    ])
    expect(clean("R1.04 Optique_EF1")).toEqual([
      "Optique",
      EventType.TD,
      ["R1.04", "EF1"],
    ])
    expect(clean("TP_Chimie Organique_C1 (UE 2.2 FR 2.04)")).toEqual([
      "Chimie Organique",
      EventType.TP,
      ["UE 2.2 FR 2.04", "C1"],
    ])
    expect(clean("Electronique TP A&I Alt 1")).toEqual([
      "Electronique",
      EventType.TP,
      ["TP A&I Alt 1"],
    ])
    expect(clean("L1-CM DROIT DE LA FAMILLE")).toEqual([
      "DROIT DE LA FAMILLE",
      EventType.CM,
      ["L1"],
    ])
    expect(clean("1CM GEODESIE")).toEqual(["GEODESIE", EventType.CM, []])
    expect(clean("L2 S4 TD2 Anglais")).toEqual([
      "Anglais",
      EventType.TD,
      ["L2 S4", "TD2"],
    ])
    expect(clean("G1 TD Cartographie")).toEqual([
      "Cartographie",
      EventType.TD,
      ["G1"],
    ])
    expect(clean("CM/TP Programmation - Grp 3")).toEqual([
      "Programmation",
      EventType.CLASS,
      ["Grp 3"],
    ])
    expect(clean("TD-ANGLAIS-TD 11-AN")).toEqual([
      "ANGLAIS",
      EventType.TD,
      ["TD 11-AN"],
    ])
    expect(clean("TP Optique A&I 1 1/2")).toEqual([
      "Optique",
      EventType.TP,
      ["A&I 1 1/2"],
    ])
    expect(clean("L2-CM DROIT FISCAL/TD")).toEqual([
      "DROIT FISCAL",
      EventType.CM,
      ["L2"],
    ])
    expect(clean("R1.03 Encadrement_A")[0]).toBe("Encadrement")
    expect(clean("TP2 Optique // TP2 Chimie")[0]).toBe("Optique // Chimie")
    expect(clean("Algo - Cours")).toEqual(["Algo", EventType.CM, []])
  })

  it("keeps the group that groups of another subject hide", () => {
    const groups = [1, 2, 3, 4].map((group) => `TD${group}-L1 S1 ANGLAIS`)
    expect(read("L1 S1 TD1 ESPAGNOL", groups).notes).toEqual(["TD1"])
  })

  it("does not take the students of a practical class for teachers", () => {
    const students = ["BERNARD Alice", "DURAND Zoé", "MARTIN Paul"]
    expect(
      read("Réseaux TP INFO 1*", ["4TP INFO 1", ...students, "DUPONT MARIE"]),
    ).toMatchObject({ teachers: ["DUPONT MARIE"], notes: [] })
  })

  it("reads that all classes are canceled", () => {
    expect(read("Annulation des cours en présentiel").canceled).toBe(true)
  })

  it("keeps a title that holds no other name", () => {
    const titles = [
      "R3.14 TP E",
      "R4.08 Tiers-temps",
      "R1.11 (Epreuve pratique) - TD13",
      "SAé 1.05 - TD13 - Autonomie",
      "Jeudi 12h15-13h45 - J. DUPONT",
    ]

    expect(titles.map((title) => read(title).title)).toEqual(titles)
    expect(read("TD E-business").title).toBe("E-business")
    expect(read("TD 3D et animation").title).toBe("3D et animation")
  })

  it("does not take a group, a degree or a remark for a teacher", () => {
    const lines = [
      "LICENCES ECO-GESTION",
      "DOUBLE LICENCE MATHS",
      "PARCOURS AFFAIRES PUBLIQUES",
      "TDB L2 BO-BMC",
      "UEO ESCALADE",
      "LETTRES ET LANGUES",
      "DU Conjoncture économique",
      "RENDEZ VOUS SUR PLACE",
      "DUPONT MARIE M2 MAE",
      "Dupont Marie",
      "Equipe DAEU",
    ]

    expect(read("CM Biologie", lines).teachers).toEqual([])
    expect(
      read("CM Biologie", ["DU PONT MARIE", "MARTIN JEAN - PAUL"]).teachers,
    ).toEqual(["DU PONT MARIE", "MARTIN JEAN - PAUL"])
  })

  it("does not take the students of a defence for teachers", () => {
    expect(
      read("Soutenance de projet 5A", [
        "DURAND Alice",
        "BERNARD Lucas",
        "DUPONT MARIE",
      ]),
    ).toMatchObject({
      teachers: ["DUPONT MARIE"],
      type: EventType.CLASS,
      labels: ["Soutenance"],
      notes: ["DURAND Alice", "BERNARD Lucas"],
    })
  })

  it("does not name one student alone, nor who gets extra time", () => {
    expect(
      read("Soutenance de stage 5A - DURAND Zoe", [
        "DURAND Zoé",
        "DUPONT MARIE",
      ]),
    ).toMatchObject({
      title: "Soutenance de stage 5A",
      teachers: ["DUPONT MARIE"],
      notes: [],
    })
    expect(
      read("Optique Eval 1/3 temps", [
        "DURAND Alice",
        "BERNARD Lucas",
        "DUPONT MARIE",
        "Ordinateur Pôle relais handicap 1",
      ]),
    ).toMatchObject({ teachers: ["DUPONT MARIE"], notes: [] })
  })

  it("finds the teachers written in every way", () => {
    const teachersOf = (title: string, lines: string[]) =>
      read(title, lines).teachers

    expect(teachersOf("Sociologie", ["Pop Culture", "Marie Dupont"])).toEqual([
      "Marie Dupont",
    ])
    expect(teachersOf("Sociologie", ["DUPONT MARIE", "Art History"])).toEqual([
      "DUPONT MARIE",
    ])
    expect(teachersOf("Optique Eval", ["DUPONT MARIE", "MARTIN Paul"])).toEqual(
      ["DUPONT MARIE", "MARTIN Paul"],
    )
    expect(teachersOf("Droit fiscal", ["Vac. MARTIN Paul"])).toEqual([
      "MARTIN Paul",
    ])
    expect(teachersOf("ORAL-DROIT PENAL-M2S3", ["MARTIN Paul"])).toEqual([
      "MARTIN Paul",
    ])
    expect(read("TD Poésie - M. Dupont", ["DUPONT MARIE"])).toMatchObject({
      title: "Poésie",
      teachers: ["DUPONT MARIE"],
    })
    expect(read("TD-Tutorat G1 - MARTIN Paul")).toMatchObject({
      title: "Tutorat G1",
      teachers: ["MARTIN Paul"],
    })
  })

  it("leaves a list of guests in the notes", () => {
    const guests = Array.from(
      "ABCDEFGHIJKLMN",
      (letter) => `DUPONT${letter} MARIE`,
    )

    expect(read("Salon des formations", guests)).toMatchObject({
      teachers: [],
      notes: guests,
    })
  })

  it("marks the exams", () => {
    const exams = [
      "CC1 Préparation physique",
      "RATT CT-CONTROLE DE GESTION-L3S5",
      "1/3 TPS EXAM-INTRODUCTION AU DROIT-L1S2",
      "IE2_S3_Mathématiques (UE 3.6 FR 3.08)",
      "SESSION 2 - Méthodologie de l'enseignement",
      "[Contrôle] Contrôle de gestion",
      'Contrôle "Finance"',
      "Thermique TP A&I 1 Eval",
      "CAPES blanc",
      "CC1 Gym",
      "RATT-ECRIT-ANGLAIS JURIDIQUE-TD B-L2S3",
      "GALOP D'ESSAI-DROIT BANCAIRE-M1S1",
      "R1.07 Techniques quantitatives DS",
      "[Oraux] Portfolio",
      "Algo - Examen 1/3",
      "Test Anglais",
    ]

    expect(titlesOfType(EventType.EXAM, exams)).toEqual(exams)
    expect(read("1/3 TPS RATT CT-ANGLAIS 2-L1S2").labels).toEqual([
      "Rattrapage",
      "Tiers temps",
    ])
  })

  it("does not mark what is around an exam, or sounds like one", () => {
    const classes = [
      "CM-CONTROLE DE GESTION-CCA-M1S1",
      "[TD] Contrôle de gestion : Gestion budgétaire",
      "CM - Contrôle moteur",
      "CM-EVALUATION DES ACTIFS FINANCIERS-M1S2",
      "CONSULTATION COPIES EXAMEN",
      "Correction CC2 optique",
      "TP4 Répétition soutenance",
      "TD Méthodo du rapport et de la soutenance",
      "Pas d'examen",
      "Préparation aux épreuves du CAPES",
      "Jury S8 session 2",
      "Soutenances finales",
      "[Rattrapage] Finance",
      "RATT-ANGLAIS JURIDIQUE-TD-L1S2",
      "Projet IE",
      "TP Analyse des Données - Gp DS",
      "TP Expression orale",
      "Rattrapage TD Anglais",
      "Test et Qualité CM",
    ]

    expect(titlesOfType(EventType.EXAM, classes)).toEqual([])
    expect(read("EXAMENS L2", [], "", 10).type).toBe(EventType.CLASS)
    expect(read("EXAMENS L2").type).toBe(EventType.EXAM)
    expect(read("EXAMENS L2", [], "Amphi 1").type).toBe(EventType.EXAM)
    expect(read("[Rattrapage] Finance").labels).toEqual(["Rattrapage"])
  })

  it("keeps the building and the use of a room", () => {
    const rooms: Record<string, string> = {
      "E006 (43pl) hp": "E006",
      "IC2-TD1-010 (orange) (41pl)": "IC2-TD1-010 (orange)",
      "T 111-28 postes -16+1 badge": "T 111",
      "T 115-Compatible SAS": "T 115",
      "Langues (Bâtiment IRA) (21 PC + 32 places)": "Langues (Bâtiment IRA)",
      "E309 (36pl conférence) hp": "E309 (conférence)",
      "SAMouv (36pl+VP) + S4": "SAMouv + S4",
      "S3 (50pl+VP),208 - Batiment administratif":
        "S3, 208 - Batiment administratif",
      "Pas de salle": "",
    }

    expect(
      Object.keys(rooms).map((room) => read("CM Biologie", [], room).location),
    ).toEqual(Object.values(rooms))
  })

  it("does not guess the type from a group", () => {
    expect(read("Danse C4", ["TP C4"])).toMatchObject({
      type: EventType.CLASS,
      groups: ["TP C4"],
    })
  })

  it("labels what is mixed, remote or done alone", () => {
    expect(read("CM/TD Géochimie")).toMatchObject({
      title: "Géochimie",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
    expect(read("CM Biologie", [], "Visio").labels).toEqual(["À distance"])
    expect(read("[Autonomie] Portfolio")).toMatchObject({
      title: "Portfolio",
      labels: ["En autonomie"],
    })
  })
})
