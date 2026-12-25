import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { insarennesReader } from "./insarennes-reader"

const read = (title: string, description: string[] = [], location = "") =>
  insarennesReader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location,
    }),
  )

describe("insarennesReader", () => {
  it("reads bare lines: groups, module and teacher", () => {
    expect(
      read(
        "TD_Algorithmique_B",
        ["S2-STPI-B", "Algorithmique et programmation", "DUPONT MARIE"],
        "*208*  (V)",
      ),
    ).toEqual({
      title: "Algorithmique",
      location: "Salle 208",
      teachers: ["DUPONT MARIE"],
      type: EventType.TD,
      labels: [],
      groups: ["S2-STPI-B"],
      notes: ["Algorithmique et programmation"],
    })
  })

  it("reads labelled lines", () => {
    expect(
      read("CM Optique", [
        "Enseignant(s): $$ - DUPONT MARIE, Autres enseignants EII -1-",
        "Module: Optique",
        "Groupes: S2-STPI-A, S2-STPI-B",
      ]),
    ).toMatchObject({
      title: "Optique",
      teachers: ["DUPONT MARIE"],
      type: EventType.CM,
      groups: ["S2-STPI-A", "S2-STPI-B"],
      notes: [],
    })
  })

  it("reads the name behind a placeholder, never the placeholder", () => {
    const teachersOf = (line: string) =>
      read("CM Optique", ["S5-EII", line]).teachers
    expect(teachersOf("Autres enseignants  EII -1-")).toEqual([])
    expect(teachersOf("Autres enseignants  EII - Marie DUPONT")).toEqual([
      "Marie DUPONT",
    ])
    expect(teachersOf("Autres enseignants  EII --Marie Dupont")).toEqual([
      "Marie Dupont",
    ])
    expect(teachersOf("Autres enseignants_GPM_Travail en autonomie")).toEqual(
      [],
    )
  })

  it("never shows a group, a hall or a student as a teacher", () => {
    expect(
      read("Soutien", ["S2-STPI-A", "FISP MICA", "HALLE GCU", "TOEIC - inter"])
        .teachers,
    ).toEqual([])
    const { teachers, notes } = read("Soutien", [
      "Etudiants concernés :",
      "- DUPONT MARIE",
      "MARTIN PAUL",
    ])
    expect(teachers).toEqual([])
    expect(notes).toEqual([])
  })

  it("shows the staff of a meeting and a teacher typed before the groups", () => {
    const staff = ["DUPONT MARIE", "MARTIN PAUL"]
    expect(read("Réunion de rentrée", ["S5-GCU", ...staff])).toMatchObject({
      teachers: staff,
      type: EventType.CLASS,
      notes: [],
    })
    expect(read("DS2 Optique", ["DUPONT MARIE", "S2-STPI-A"])).toMatchObject({
      title: "Optique",
      teachers: ["DUPONT MARIE"],
      type: EventType.EXAM,
      notes: ["DS 2"],
    })
  })

  it("drops the duration of the class, and tells the one of an exam", () => {
    const lasting = (title: string, hours: number) =>
      insarennesReader(
        fetcherCalendarEventFactory.build({
          title,
          description: "S5-EII",
          start: new Date("2026-10-05T08:00:00Z"),
          end: new Date(Date.UTC(2026, 9, 5, 8 + hours)),
        }),
      )
    expect(lasting("DS Thermique 2h", 2)).toMatchObject({
      title: "Thermique",
      notes: [],
    })
    expect(lasting("DS 2h Thermique", 2).title).toBe("Thermique")
    expect(lasting("DS Thermique (3h) + 1/3 temps", 4)).toMatchObject({
      title: "Thermique",
      notes: ["Avec les étudiants en 1/3 temps", "Durée : 3h"],
    })
    expect(lasting("Thermique 17h50", 2).title).toBe("Thermique 17h50")
  })

  it.each([
    ["Eval Optique", EventType.EXAM],
    ["Controle continu Optique", EventType.EXAM],
    ["Controle Optique", EventType.EXAM],
    ["Controle de gestion", EventType.CLASS],
    ["Controle non destructif", EventType.CLASS],
    ["Correction DS Optique", EventType.CLASS],
    ["Consultation DS Optique", EventType.CLASS],
    ["TP Optique", EventType.TP],
    ["Projet Optique", EventType.PROJECT],
    ["Gestion de projet", EventType.CLASS],
    ["Optique TD évalué", EventType.EXAM],
    ["QCM Optique", EventType.EXAM],
    ["Rattrapage /substitution OPT2", EventType.EXAM],
    ["3ème série des examens", EventType.EXAM],
    ["Soutenance Optique", EventType.CLASS],
    ["PAS DE COURS (SAUF FLE)", EventType.CLASS],
    ["COURS EPS", EventType.CLASS],
    ["COURS/TD Optique", EventType.CM],
  ])("reads the type of %s", (title, type) => {
    expect(read(title, ["S2-STPI-A"]).type).toBe(type)
  })

  it("cuts a letter only when it is a group of the class", () => {
    expect(read("Optique - B", ["S2-STPI-B"]).title).toBe("Optique")
    expect(read("Optique - C", ["S2-STPI-B"]).title).toBe("Optique - C")
    expect(read("DS", ["S2-STPI-B"]).title).toBe("DS")
  })

  it.each([
    ["LV2_B - espagnol", "LV2 espagnol"],
    ["Mécanique 4-B_RDM", "Mécanique 4 RDM"],
    ["Espagnol B1", "Espagnol B1"],
    ["PAS DE COURS", "PAS DE COURS"],
    ["DS 1/3 TEMPS", "DS 1/3 TEMPS"],
    ["DS AUTOMATIQUE EII/GMA", "AUTOMATIQUE"],
    ["RISQUE EII/GCU", "RISQUE EII/GCU"],
    ["CM Optique (Marie)", "Optique"],
    ["Optique av M. Dupont", "Optique"],
    ["Optique - Cours-TD MD", "Optique"],
    ["CM Optique (NGE)", "Optique (NGE)"],
    ["TP Optique TP1", "Optique"],
    ["Optique Contrôle TP", "Optique Contrôle TP"],
    ["Lancement SCOP x GMA", "Lancement SCOP x GMA"],
  ])("cleans the title %s", (title, clean) => {
    const groups = ["S4-STPI-B1", "S5-EII", "S5-GMA"]
    expect(read(title, [...groups, "DUPONT MARIE"]).title).toBe(clean)
  })

  it("keeps the number of a test and of a session", () => {
    expect(read("DS2 1/3 TPS - Optique", ["S5-EII"])).toMatchObject({
      title: "Optique",
      type: EventType.EXAM,
      labels: ["Tiers temps"],
      notes: ["DS 2"],
    })
    expect(read("CM Optique (3)", ["S5-EII"])).toMatchObject({
      title: "Optique",
      notes: ["CM 3"],
    })
  })

  it("labels a defence and a make-up class", () => {
    expect(read("Soutenance Optique").labels).toEqual(["Soutenance"])
    expect(read("Rattrapage Optique")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
  })

  it("drops a module that repeats the title, not one that says more", () => {
    const notesOf = (title: string, module: string) =>
      read(title, ["S5-EII", module]).notes
    expect(notesOf("CM Poutres 1", "Poutre I")).toEqual([])
    expect(notesOf("CM Ondes", "Ondes (Vibrations and Waves)")).toEqual([])
    expect(notesOf("CM Proba", "Probabilites")).toEqual(["Probabilites"])
    expect(notesOf("Conférence 3GPM/4GPM", "Conferences")).toEqual([])
  })

  it("never shows the name of a student who has more time", () => {
    expect(
      read("DS Optique", [
        "S5-EII",
        "Salle 102 - Étudiants 1/3 temps",
        "Salle 110 - Paul",
      ]).notes,
    ).toEqual(["Salle 102 - Étudiants 1/3 temps"])
  })

  it("gives the name of the module for its initials", () => {
    const titleOf = (title: string, module: string) =>
      read(title, ["S5-GCU", module]).title
    expect(titleOf("CM RDM", "Resistance des materiaux")).toBe(
      "Resistance des materiaux",
    )
    expect(titleOf("CM EPS", "Mecanique des sols")).toBe("EPS")
  })

  it.each([
    ["n°023  Bât5(48p)  (V)", "Salle 023 (bât. 5)"],
    ["*241*  (V) salle MA", "Salle 241 (MA)"],
    ["Amphi NORD", "Amphi NORD"],
    [
      "RANG 05 de 121 à 150,RANG 06 de 151 à 180",
      "Rangs 5 à 6, places 121 à 180",
    ],
    [".ENSEIGNEMENT A L EXTERIEUR", "Hors de l'INSA"],
  ])("reads the room %s", (location, room) => {
    expect(read("CM Optique", [], location).location).toBe(room)
  })

  it("does not take the preparation of a test for a test", () => {
    expect(read("DS Optique").type).toBe(EventType.EXAM)
    expect(read("Prépa DS Optique").type).not.toBe(EventType.EXAM)
  })

  it("says that a class is online only when it has no real room", () => {
    expect(read("CM Optique", [], "Classe virtuelle").labels).toEqual([
      "À distance",
    ])
    expect(read("CM Optique", [], "Amphi A,Classe virtuelle").labels).toEqual(
      [],
    )
  })
})
