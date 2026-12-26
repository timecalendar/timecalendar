import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univgrenobleReader } from "./univgrenoble-reader"

const read = (title: string, lines: string[] = [], location = "", hours = 2) =>
  univgrenobleReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      start: new Date("2026-10-13T08:00:00Z"),
      end: new Date(Date.UTC(2026, 9, 13, 8 + hours)),
    }),
  )

describe("univgrenobleReader", () => {
  it("reads the type, the groups, the teachers and the room", () => {
    expect(
      read(
        "CM Optique quantique",
        [
          "M1 NANO - Physics",
          "Optique quantique",
          "DUPONT MARIE",
          "S-LE GOFF JEAN PAUL en attente",
          "Enseignant à Définir",
          "Calcul du nombre d'Heures alternant facturable",
        ],
        "PHITEM - TD A103 (32) vidéo fixe,IUT1_Campus_C215,SALLE NON DEFINIE",
      ),
    ).toEqual({
      title: "Optique quantique",
      location: "PHITEM - TD A103, IUT1 Campus C215",
      teachers: ["DUPONT MARIE", "LE GOFF JEAN PAUL"],
      type: EventType.CM,
      labels: [],
      groups: ["M1 NANO - Physics"],
      canceled: false,
      notes: [],
    })
  })

  it("finds the name of a course whose title is only a code", () => {
    expect(
      read("R3.08 TD [B1 SB]", ["INFO2B1", "R3.08 Probabilités"]),
    ).toMatchObject({
      title: "R3.08 Probabilités",
      type: EventType.TD,
      groups: ["INFO2B1"],
      notes: [],
    })
    expect(read("R3.08 TD [B1 SB]").title).toBe("R3.08 TD [B1 SB]")
    expect(read("R3.08b CM [ABC A]", ["R3.08 Probabilités"])).toMatchObject({
      title: "R3.08 Probabilités",
      type: EventType.CM,
      groups: ["ABC"],
    })
  })

  it("removes the number of the course and the letters of its groups", () => {
    expect(
      read("TD-08-Droit rural-e1-e2-gr2", ["M1 Droit des affaires (e1,e2)"]),
    ).toMatchObject({
      title: "Droit rural",
      type: EventType.TD,
      groups: ["M1 Droit des affaires (e1,e2)", "gr2"],
    })
  })

  it("never shows a module or a group in capitals as a teacher", () => {
    expect(
      read("L2 KINE - TP - Hanche - GB", [
        "SANTE PUBLIQUE",
        "PHYSIQUE NUCLEAIRE APPLIQUEE",
        "PRATIQUE GENERALE DE LA KINESITHERAPIE",
        "FI MCPC",
        "LICENCE PRO",
      ]).teachers,
    ).toEqual([])
    expect(read("TP HANCHE GENOU", ["HANCHE GENOU"]).teachers).toEqual([])
  })

  it("does not show the apprentices that the office stores in a class", () => {
    expect(read("Cours RdM", ["TM1", "MarD", "M. D."])).toMatchObject({
      groups: ["TM1"],
      teachers: [],
      notes: [],
    })
  })

  it.each([
    "CC2 Immunologie",
    "R2.03 DS physique 1",
    "CT-UE 42",
    "Contrôle R1.04 (13h30-15h30)",
    "Session balai Psycho 2",
    "Test de positionnement en anglais",
    "Evaluation FRAN 50.1",
    "Tiers-temps supplémentaire",
    "UE 42 OPT- Tiers-temps",
  ])("marks %s as an exam and keeps its title", (title) => {
    const reading = read(title)
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.title).toBe(title)
  })

  it.each([
    "Organisation d'examen Optique",
    "Consultation copies 2de chance",
    "Examen clinique hanche",
    "Evaluation des politiques publiques",
    "Contrôle de gestion",
    "Correction CC2",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("marks an exam that only the activity announces", () => {
    expect(read("Hydrologie", ["DLST_Examens"]).type).toBe(EventType.EXAM)
    expect(read("Correction Hydrologie", ["DLST_Examens"]).type).toBe(
      EventType.CLASS,
    )
  })

  it("keeps a class that has the two types, or no type, as a class", () => {
    expect(read("CM/TD Contrôle optimal")).toMatchObject({
      title: "Contrôle optimal",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
    expect(read("Rendu des rapports", ["TP A M1 GC"]).type).toBe(
      EventType.CLASS,
    )
  })

  it("cancels a class only on the day that the remark names", () => {
    expect(read("Stage", ["blocage 13/10 cours annulé"]).canceled).toBe(true)
    expect(read("Stage", ["Séance du 06/10 annulée"]).canceled).toBe(false)
  })

  it("reads the coded line of Grenoble INP", () => {
    expect(read("Automatique", ["5ABC0123_2026_S9_TPG_G6"])).toMatchObject({
      type: EventType.TP,
      groups: ["G6"],
      notes: [],
    })
  })

  it("moves the group out of the start of the title", () => {
    expect(read("TP groupe 1 - Robust control lab")).toMatchObject({
      title: "Robust control lab",
      type: EventType.TP,
      groups: ["groupe 1"],
    })
  })

  it("leaves bare codes out of the notes", () => {
    expect(
      read("TP Électrochimie", [
        "x      UE BIO999",
        "UE Semestre 9",
        "R4.06 (STAB2)",
        "1/3tps",
      ]).notes,
    ).toEqual([])
    expect(read("TP Électrochimie", ["SAE4.01"]).notes).toEqual(["SAE"])
  })

  it("reads the short names of the groups", () => {
    const groups = ["D2", "INFO 3", "2Ya", "TM1-2", "Alt TI", "BEC-A"]
    expect(read("Électronique", groups)).toMatchObject({ groups, notes: [] })
  })

  it.each([
    ["TD Sémiotique", "Sémiotiques TD"],
    ["Anglais", "R5.01 Anglais 5"],
    ["CM Systèmes d'écriture", "CM Systèmes d'écritures"],
    ["Control de gestion (AE)", "Contrôle de gestion"],
  ])("does not repeat the course %s", (title, line) => {
    expect(read(title, [line])).toMatchObject({ groups: [], notes: [] })
  })

  it("never shows the athletes who follow a group as teachers", () => {
    expect(
      read("TP salle", [
        "DURAND LEA",
        "Hugo PETITVAL",
        "SHIFT 2",
        "BERNARD Tom",
        "DUPONT MARIE",
      ]),
    ).toMatchObject({
      teachers: ["DUPONT MARIE"],
      groups: ["SHIFT 2"],
      notes: [],
    })
    expect(read("TP salle", ["DURAND LEA", "SHIFT 2"]).teachers).toEqual([])
  })

  it("does not mark a defence as an exam", () => {
    expect(read("Soutenance de stage", ["Examens"], "Amphi 1")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("marks a moved class as Rattrapage, not as an exam", () => {
    expect(read("Rattrapage TD Droit rural")).toMatchObject({
      type: EventType.TD,
      labels: ["Rattrapage"],
    })
    expect(read("Rattrapage écrit anglais").type).toBe(EventType.EXAM)
  })

  it("takes a whole day of exams for a period", () => {
    expect(read("Examens S1/S3").type).toBe(EventType.EXAM)
    expect(read("Examens S1/S3", [], "Amphi 1", 10).type).toBe(EventType.CLASS)
  })
})
