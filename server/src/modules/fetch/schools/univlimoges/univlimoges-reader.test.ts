import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univlimogesReader } from "./univlimoges-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univlimogesReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("univlimogesReader", () => {
  it("reads the group in brackets and the teacher with a comma", () => {
    expect(
      read(
        "TD Anglais 2 (GR04 Anglais 2)",
        ["GR04 Anglais 2", "DUPONT, MARIE", "S5 Anglais"],
        "Z 101 (40)",
      ),
    ).toEqual({
      title: "Anglais 2",
      location: "Z 101",
      teachers: ["DUPONT MARIE"],
      type: EventType.TD,
      labels: [],
      groups: ["GR04"],
      notes: [],
    })
  })

  it("does not take the course in brackets for a group", () => {
    expect(
      read("CM Histoire de l'art (CM Histoire de l'art antique)"),
    ).toMatchObject({
      title: "Histoire de l'art",
      type: EventType.CM,
      groups: [],
      notes: ["Histoire de l'art antique"],
    })
  })

  it.each([
    ["Contrôle Anglais", [], "Anglais"],
    ["TD Anglais", ["Contrôle"], "Anglais"],
    ["TD Anglais", ["EVALUATION"], "Anglais"],
    ["Examen de grammaire", [], "Examen de grammaire"],
    ["Test LV1", [], "Test LV1"],
    ["TD Anglais", ["devoir : amphi Z"], "Anglais"],
  ])("reads the exam %s %s", (title, lines, expected) => {
    expect(read(title, lines)).toMatchObject({
      title: expected,
      type: EventType.EXAM,
    })
  })

  it("does not take a course or a catch-up class for an exam", () => {
    expect(read("CM Contrôle de gestion").type).toBe(EventType.CM)
    expect(read("Contrôle de gestion")).toMatchObject({
      title: "Contrôle de gestion",
      type: EventType.CLASS,
    })
    expect(read("rattrapage Anglais")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
    expect(read("EEE - S4", ["Eval. Enseign. S4"]).type).toBe(EventType.CLASS)
  })

  it("drops the codes of the planning and a copy of the course", () => {
    expect(
      read("Contrôle R9.01 Pièce optique", [
        "R9.01 PIO2",
        "BC5",
        "Contr2",
        "1664972270000",
        "pièces - optique",
        "Séance 20_Verre",
        "TD dans 2 salles Z 1 et Z 2",
      ]).notes,
    ).toEqual(["Séance 20", "TD dans 2 salles Z 1 et Z 2"])
    expect(read("TD Heures projets", ["SAÉ9.03", "BC5"]).notes).toEqual([
      "SAÉ9.03",
    ])
  })

  it("reads a teacher who is not in the directory", () => {
    expect(
      read("TD Anglais", ["Marie DUPONT", "P. MARTIN", "PASS Droit"]).teachers,
    ).toEqual(["Marie DUPONT", "P. MARTIN"])
  })

  it("keeps a remark in the notes", () => {
    expect(
      read("TP Chimie (TP1 AB)", ["Apporter une blouse", "MARTIN, PAUL"]),
    ).toMatchObject({
      teachers: ["MARTIN PAUL"],
      groups: ["TP1 AB"],
      notes: ["Apporter une blouse"],
    })
  })

  it("reads the orals of a course and a written resit as exams", () => {
    expect(read("Oraux TP Optique").type).toBe(EventType.EXAM)
    expect(read("rattrapage Optique - Ecrit")).toMatchObject({
      type: EventType.EXAM,
      labels: ["Rattrapage"],
    })
    expect(read("rattrapage Optique").type).toBe(EventType.CLASS)
    expect(read("CM Optique - Ecrit (CM S6 TC)").type).toBe(EventType.CM)
    expect(read("Oraux blancs").type).toBe(EventType.CLASS)
  })

  it("drops the folder of the planner and the course said twice", () => {
    expect(
      read("CM Théâtre français du XVIIe S2", [
        "Scolarité / Réunions",
        "Théâtre français et du XVIIe 2",
        "DEVOIR",
      ]).notes,
    ).toEqual([])
    expect(read("CM Genèse & carto", ["Genèse et cartographie"]).notes).toEqual(
      [],
    )
  })

  it("reads a teacher typed without the comma", () => {
    expect(read("CM Chimie (PASS)", ["DUPONT Marie"])).toMatchObject({
      teachers: ["DUPONT Marie"],
      notes: [],
    })
    expect(read("CM Chimie", ["PTUT Fondations"]).teachers).toEqual([])
  })
})
