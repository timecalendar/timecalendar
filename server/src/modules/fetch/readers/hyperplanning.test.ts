import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import {
  hyperplanningAnyCourseReader,
  hyperplanningReader,
} from "modules/fetch/readers/hyperplanning"

const read = (lines: string[], location = "", kind = "Cours") =>
  hyperplanningReader(
    fetcherCalendarEventFactory.build({
      uid: `${kind}-1234-5-GROUPE_1-Index-Education`,
      title: "Everything in one line",
      description: lines.join("\n"),
      location,
    }),
  )

describe("hyperplanningReader", () => {
  it("puts each line of the sheet in its place", () => {
    expect(
      read(
        [
          "Matière : Droit maritime",
          "Enseignants : M. MARTIN Paul, Mme DUPONT Marie",
          "Promotions : L3 - Droit, L3 - Gestion",
          "Salle : Amphi 2",
          "Type : CM",
          "Mémo : Apporter le code",
        ],
        "Amphi 2",
      ),
    ).toEqual({
      title: "Droit maritime",
      location: "Amphi 2",
      teachers: ["M. MARTIN Paul", "Mme DUPONT Marie"],
      type: EventType.CM,
      labels: [],
      groups: ["L3 - Droit", "L3 - Gestion"],
      canceled: false,
      notes: ["Apporter le code"],
    })
  })

  it("leaves holidays and the events of other software", () => {
    expect(read(["Vacances de Noël"], "", "Ferie")).toEqual({})
    const other = fetcherCalendarEventFactory.build({
      uid: "ADE-1234",
      description: "Matière : Anglais\nEnseignant : MARTIN Paul",
    })
    expect(hyperplanningReader(other)).toEqual({})
  })

  it("finds a cancelled class and keeps the reason that says something", () => {
    const sheet = ["Matière : Anglais", "TD : TD1"]
    expect(read(["Annulation : ", ...sheet], "", "COURSANNULE")).toMatchObject({
      title: "Anglais",
      canceled: true,
      notes: [],
    })
    expect(
      read(
        ["REPORTE :  - Rattrapage le lun. 30/11/2026 10h15", ...sheet],
        "",
        "138#5#COURSANNULE",
      ),
    ).toMatchObject({
      canceled: true,
      notes: ["REPORTE - Rattrapage le lun. 30/11/2026 10h15"],
    })
    expect(read(["Rattrapage : ", ...sheet])).toMatchObject({
      canceled: false,
      labels: ["Rattrapage"],
      notes: [],
    })
  })

  it("keeps a class that only moves online, and hides an illness", () => {
    const sheet = ["Matière : Anglais"]
    expect(read(["DISTANCIEL : ", ...sheet], "", "COURSANNULE")).toMatchObject({
      canceled: false,
      labels: ["À distance"],
      notes: [],
    })
    expect(
      read(
        ["Maladie - Rattrapage le lun. 30/11/2026 10h15 : ", ...sheet],
        "",
        "COURSANNULE",
      ),
    ).toMatchObject({
      canceled: true,
      notes: ["Rattrapage le lun. 30/11/2026 10h15"],
    })
  })

  it("does not show a filler or a remark as a teacher", () => {
    const teachersOf = (line: string) =>
      read(["Matière : Anglais", line]).teachers
    expect(teachersOf("Enseignant : ENSEIGNANT INDEFINI")).toEqual([])
    expect(teachersOf("Enseignant : 1-EQUIPE PEDAGOGIQUE")).toEqual([])
    expect(teachersOf("Enseignant : VAC-IUT-MARTIN Paul*")).toEqual([
      "MARTIN Paul",
    ])
    expect(
      teachersOf("Enseignants : AI-SURV-DURAND Julie, M. MARTIN Paul"),
    ).toEqual(["M. MARTIN Paul"])
    expect(teachersOf("Mémo : Mme DUPONT Marie")).toEqual(["Mme DUPONT Marie"])
    expect(teachersOf("Mémo : P. Martin")).toEqual(["P. Martin"])
    expect(teachersOf("Mémo : Mme DUPONT remplace M. MARTIN")).toEqual([])
    expect(teachersOf("Mémo : Présentation Du Projet")).toEqual([])
  })

  it.each([
    [["Matière : Anglais", "Type : Examen Ecrit"]],
    [["Matière : Anglais", "Type : TD", "Mémo : (DS)"]],
    [["Matière : Anglais", "Mémo : Evaluation orale SAE"]],
    [["Matière : UE12 Examen Anglais"]],
    [["Matière : Examen - 1/3 Temps", "Salle : B12"]],
    [["Matière : Tiers Temps", "TD : TD : ANGLAIS"]],
    [["Matière : Examen", "Mémo : Chimie organique"]],
  ])("reads a test: %j", (lines) => {
    expect(read(lines).type).toBe(EventType.EXAM)
  })

  it.each([
    [["Matière : Contrôle de gestion", "Type : TD"]],
    [["Matière : TESTS D'HYPOTHESES", "Type : TD"]],
    [["Matière : 4LISM222 - Oral", "Type : TD"]],
    [["Matière : Anglais", "Type : TD", "Mémo : rattrapage du 6 octobre"]],
    [["Matière : Anglais", "Type : TD", "Mémo : Correction de l'examen"]],
    [["Matière : Anglais", "Type : TD", "Mémo : Prépa soutenance"]],
    [["Matière : Evaluation des enseignements", "Type : TD"]],
  ])("does not take a class for a test: %j", (lines) => {
    expect(read(lines).type).toBe(EventType.TD)
  })

  it("does not take a defence or a language certificate for a test", () => {
    expect(
      read(["Matière : Projet", "Type : Examen", "Mémo : Soutenances"]),
    ).toMatchObject({ title: "Projet", labels: ["Soutenance"] })
    expect(read(["Matière : Examens S7", "Type : Examen"]).type).toBe(
      EventType.EXAM,
    )
    expect(read(["Matière : TOEIC", "Type : TD", "Mémo : TOEIC"]).type).toBe(
      EventType.TD,
    )
  })

  it("reads the types that each school names in its own way", () => {
    const typeOf = (type: string) => {
      const {
        type: found,
        labels,
        notes,
      } = read(["Matière : A", `Type : ${type}`])
      return [found, labels, notes]
    }
    expect(typeOf("COURS")).toEqual([EventType.CM, [], []])
    expect(typeOf("CM/TD")).toEqual([EventType.CLASS, ["CM-TD"], []])
    expect(typeOf("CRS-TD-CV")).toEqual([EventType.TD, ["À distance"], []])
    expect(typeOf("RATTRAPAGE TD")).toEqual([EventType.TD, ["Rattrapage"], []])
    expect(typeOf("TDE")).toEqual([EventType.TD, [], ["TDE"]])
    expect(typeOf("AAP")).toEqual([undefined, [], ["AAP"]])
    expect(typeOf("E-LEARNING - ACME")).toEqual([
      undefined,
      ["À distance"],
      ["E-LEARNING - ACME"],
    ])
    expect(typeOf("Tutorat")).toEqual([undefined, [], ["Tutorat"]])
    expect(typeOf("HG")).toEqual([undefined, [], []])
  })

  it("knows the schools where Cours is any class", () => {
    const typeOf = (...lines: string[]) =>
      hyperplanningAnyCourseReader(
        fetcherCalendarEventFactory.build({
          uid: "Cours-1-Index-Education",
          description: ["Matière : A", ...lines].join("\n"),
        }),
      ).type
    expect(typeOf("Type : Cours")).toBe(EventType.CLASS)
    expect(typeOf("Type : Cours", "Mémo : CM - Les capteurs")).toBe(
      EventType.CM,
    )
    expect(typeOf("Type : CM")).toBe(EventType.CM)
  })

  it("takes the type from the group when the school never writes one", () => {
    expect(read(["Matière : Philosophie", "TD : TD02"]).type).toBe(EventType.TD)
    expect(read(["Matière : Philosophie", "TD : ING-TD-3"]).type).toBe(
      undefined,
    )
    // A group that has all its classes under this name.
    expect(read(["Matière : Philosophie", "TD : TD 4"]).type).toBe(undefined)
  })

  it.each([
    ["5LLHE22 - Histoire du Japon", "Histoire du Japon"],
    ["RA51d Économétrie 1", "Économétrie 1"],
    ["Biochimie 2 (B3S5M1", "Biochimie 2"],
    ["CM Droit pénal comparé", "Droit pénal comparé"],
    ["Baux commerciaux (CM)", "Baux commerciaux"],
    ["*2A - Chimie orga TP", "Chimie orga"],
    ["anglais", "Anglais"],
    // Words and numbers that belong to the name.
    ["R3.09 - Organisation industrielle", "R3.09 - Organisation industrielle"],
    ["SAE 3.02 Concevoir", "SAE 3.02 Concevoir"],
    ["3D & images", "3D & images"],
    ["TD de méthode", "TD de méthode"],
    ["Audit qualité (QSE)", "Audit qualité (QSE)"],
  ])("cleans the name %s", (course, title) => {
    expect(read([`Matière : ${course}`, "TD : 2A - Groupe C"]).title).toBe(
      title,
    )
  })

  it("uses the memo when the name is a filler, and the whole name of a cut one", () => {
    expect(
      read(["Matière : Matière à préciser", "Mémo : (Forum des métiers)"]),
    ).toMatchObject({ title: "Forum des métiers", notes: [] })
    expect(
      read([
        "Matière : Introduction à la strat",
        "Promotion : 06.MATI.S1 - Introduction à la stratégie",
      ]),
    ).toMatchObject({ title: "Introduction à la stratégie", groups: [] })
  })

  it("drops the note that says again that an exam gives extra time", () => {
    const sheet = ["Matière : Algèbre", "Type : Examen"]
    expect(read([...sheet, "Mémo : EX 1/3 tps ST"])).toMatchObject({
      labels: ["Tiers temps"],
      notes: [],
    })
    expect(read([...sheet, "Mémo : 1/3 temps fin 12h15"]).notes).toEqual([
      "1/3 temps fin 12h15",
    ])
  })

  it("cleans the groups, and hides the students added by hand", () => {
    expect(
      read([
        "Matière : Anglais",
        "TD : &lt;GPS-A4, soir&gt; TD3, &lt;GPS-A4, soir&gt; TD4, EI_DUPONT_MARIE",
        "Option : L2 Economie, Gestion",
        "Regroupement : [IC1]",
      ]).groups,
    ).toEqual([
      "GPS-A4, soir TD3",
      "GPS-A4, soir TD4",
      "L2 Economie, Gestion",
      "IC1",
    ])
  })

  it("names a group once, and the course is not a group", () => {
    const groupsOf = (...lines: string[]) =>
      read(["Matière : Droit fiscal", ...lines]).groups
    expect(groupsOf("TD : TD01, TD01 - Sociologie")).toEqual([
      "TD01 - Sociologie",
    ])
    expect(groupsOf("TD : GR 3 L1, GR3 L1, COURS")).toEqual(["GR 3 L1"])
    expect(groupsOf("TD : Maths", "Option : Groupe Maths")).toEqual(["Maths"])
    expect(groupsOf("Option : UE Droit fiscal des affaires")).toEqual([])
    expect(
      groupsOf(
        "Option : &lt;L1 Gestion-S2&gt; L1 Gestion",
        "TD : A SUPPR Data",
      ),
    ).toEqual(["L1 Gestion-S2", "Data"])
  })

  it("drops what the planners write to each other", () => {
    const notesOf = (memo: string, ...lines: string[]) =>
      read(["Matière : Anglais", ...lines, `Mémo : ${memo}`]).notes
    expect(notesOf("NPC salle")).toEqual([])
    expect(notesOf("// MC213 LR")).toEqual([])
    expect(notesOf("2030/2031 - nouveau créneau")).toEqual(["nouveau créneau"])
    expect(notesOf("Même salle 9h30-12h30")).toEqual([])
    expect(notesOf("Marie Dupont", "Enseignant : DUPONT Marie")).toEqual([])
    // A test in a part of the slot.
    expect(notesOf("de 9h à 10h", "Type : Examen")).toEqual(["de 9h à 10h"])
  })

  it("cleans the rooms, and says when a class is online", () => {
    const placeOf = (...lines: string[]) => {
      const { location, labels } = read(["Matière : A", ...lines], "raw")
      return [location, labels]
    }
    expect(placeOf("Salle : C307 (76)", "Site : Courbevoie")).toEqual([
      "C307 - Courbevoie",
      [],
    ])
    expect(placeOf("Salles : B1 (HOCHE), B2 (HOCHE)", "Site : HOCHE")).toEqual([
      "B1 (HOCHE), B2 (HOCHE)",
      [],
    ])
    expect(placeOf("Site : En Ligne")).toEqual(["En Ligne", ["À distance"]])
    expect(placeOf("Salle : B12 (vidéoproj.)")).toEqual(["B12", []])
    expect(placeOf()).toEqual(["raw", []])
  })

  it("writes a link once, unless a code stands beside it", () => {
    const notesOf = (line: string) =>
      read(["Matière : Anglais", "Mémo : https://example.org/cours", "", line])
        .notes

    expect(notesOf("Lien : https://example.org/cours")).toEqual([
      "https://example.org/cours",
    ])
    expect(notesOf("Code : 3728 https://example.org/cours")).toEqual([
      "https://example.org/cours",
      "Code : 3728 https://example.org/cours",
    ])
  })

  it("keeps the words and the links of the content, not its empty parts", () => {
    expect(
      read([
        "Matière : Anglais",
        "",
        "Contenu pédagogique de cette séance : ",
        '<span style="color: Silver;">Sans titre</span>',
        'Chapitre 2<br /><a href="https://example.org/cours?a=1">Support</a>',
        "Travail à faire pour cette séance : 1",
        "Travail donné : ",
      ]).notes,
    ).toEqual(["Chapitre 2", "Support : https://example.org/cours?a=1"])
  })

  it("uses the whole name of the course for a short one, and only for that one", () => {
    const titleOf = (course: string, ...names: string[]) =>
      read([
        `Matière : ${course}`,
        `Promotions : ${names.map((name) => `07.AB.S1 - ${name}`).join(", ")}`,
      ]).title
    expect(titleOf("Act° extérieure", "Action extérieure")).toBe(
      "Action extérieure",
    )
    expect(titleOf("Géo du dév 2", "Géographie du développement 2")).toBe(
      "Géographie du développement 2",
    )
    expect(titleOf("Géo du dév 2", "Géographie du développement 3")).toBe(
      "Géo du dév 2",
    )
    expect(titleOf("Economie", "Econométrie appliquée")).toBe("Economie")
    expect(titleOf("Droit 1", "Droit social 1", "Droit fiscal 1")).toBe(
      "Droit 1",
    )
  })

  it("does not list a type, a number or the code of the course as a group", () => {
    const groupsOf = (groups: string) =>
      read(["Matière : 5ABCD12 - Kanji", `Groupes : ${groups}`]).groups
    expect(groupsOf("5ABCD12M, CM, 1, DISPENSÉS")).toEqual(["DISPENSÉS"])
    expect(groupsOf("1")).toEqual(["1"])
    expect(groupsOf("CM 1 Analyses (chimie, physique, TD 2")).toEqual([
      "CM 1 Analyses (chimie, physique",
      "TD 2",
    ])
  })

  it("keeps the type of the name when the school gives another one", () => {
    expect(read(["Matière : TP Chimie", "Type : CM"]).title).toBe("TP Chimie")
    expect(read(["Matière : TP Chimie", "Type : TP"]).title).toBe("Chimie")
  })

  it("does not say twice that a class is online", () => {
    const notesOf = (memo: string) =>
      read(["Matière : Anglais", `Mémo : ${memo}`])
    expect(notesOf("EN VISIO")).toMatchObject({
      labels: ["À distance"],
      notes: [],
    })
    expect(notesOf("ASYNCHRONE").notes).toEqual(["ASYNCHRONE"])
    expect(notesOf("Distanciel ?").notes).toEqual(["Distanciel ?"])
  })
})
