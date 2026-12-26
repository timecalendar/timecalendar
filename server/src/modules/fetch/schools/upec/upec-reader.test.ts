import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { upecReader } from "./upec-reader"

const read = (title: string, lines: string[] = [], location = "", hours = 2) =>
  upecReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      allDay: false,
      start: new Date("2026-10-05T06:00:00Z"),
      end: new Date(Date.UTC(2026, 9, 5, 6 + hours)),
    }),
  )

describe("upecReader", () => {
  it("reads the course, the type, the groups, the teacher and the room", () => {
    expect(
      read(
        "302 - Probabilité - TD 04",
        [
          "Groupe TD 04",
          "Dupont Marie",
          "Apporter la calculatrice",
          "ECO",
          "(Exported :05/10/2026 08:00)",
        ],
        "CC P3 013 (ex 037)",
      ),
    ).toEqual({
      title: "Probabilité",
      location: "CC P3 013",
      teachers: ["Dupont Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["Groupe TD 04"],
      canceled: false,
      notes: ["Apporter la calculatrice"],
    })
  })

  it("never shows a subject, a place or a label as a teacher", () => {
    const { teachers, notes } = read("Sport", [
      "Macro et compta",
      "Stade Municipal",
      "DUPONT M",
      "Enseignant générique",
      "Projets tutorés",
      "46 / amphi",
      "DS.",
    ])
    expect(teachers).toEqual([])
    expect(notes).toEqual([
      "Macro et compta",
      "Stade Municipal",
      "DUPONT M",
      "Projets tutorés",
    ])
  })

  it("reads the teacher that the title holds, once", () => {
    const typed = read("573 - Microéconomie - TD 04 (Mme DUPONT)")
    expect([typed.title, typed.teachers, typed.groups]).toEqual([
      "Microéconomie",
      ["Dupont"],
      ["TD 04"],
    ])
    const known = read("Droit fiscal - M. Dupont", ["Dupont Paul"])
    expect([known.title, known.teachers]).toEqual([
      "Droit fiscal",
      ["Dupont Paul"],
    ])
  })

  it("reads a teacher written without a space or after the name", () => {
    expect(read("865- Baux ruraux - D.DUPONT")).toMatchObject({
      title: "Baux ruraux",
      teachers: ["D. Dupont"],
    })
    expect(
      read("Chimie organique (S. Martin / C. Durand)", ["Martin Sophie"]),
    ).toMatchObject({
      title: "Chimie organique",
      teachers: ["Martin Sophie", "C. Durand"],
    })
    expect(
      read("Chimie", ["Intervenants : Marie Dupont & Paul Martin"]).teachers,
    ).toEqual(["Marie Dupont", "Paul Martin"])
  })

  it("does not repeat a short copy of the title", () => {
    const { notes } = read("Macroéconomie et comptabilité nationale", [
      "Macro et compta nat.",
      "Macro en 101 / compta en 102",
    ])
    expect(notes).toEqual(["Macro en 101 / compta en 102"])
  })

  it("keeps the end of a title that is not a teacher", () => {
    for (const title of [
      "Marketing - Stratégie digitale",
      "Atelier avec Mme Dupont",
      "TP (lieu à préciser)",
      "SAE 1.3 Projet",
    ])
      expect(read(title).title).toBe(title)
  })

  it("removes a code only when a course name remains", () => {
    expect(read("UE2.1 TP Chimie organique").title).toBe("Chimie organique")
    expect(read("ECUE 17.2 Rugby").title).toBe("Rugby")
    expect(read("R2.04 - TD").title).toBe("R2.04 - TD")
    expect(read("R505 (C) - Création sonore").title).toBe("Création sonore")
    expect(read("744 Histoire moderne").title).toBe("Histoire moderne")
  })

  it("keeps a group of the title when no line says it", () => {
    expect(read("Espagnol L1 G3", ["D1"])).toMatchObject({
      title: "Espagnol L1",
      groups: ["D1", "G3"],
    })
    expect(read("Algèbre - Groupe E", ["CM/TD E (TD 09 et 10)"])).toMatchObject(
      { title: "Algèbre", groups: ["CM/TD E (TD 09 et 10)"] },
    )
    expect(read("Algèbre", ["- FA - M2 Actuariat"]).groups).toEqual([
      "FA - M2 Actuariat",
    ])
  })

  it("does not cut a title that names two classes", () => {
    const title = "Sols groupe 2 + UE6.2 Biologie groupe 1"
    expect(read(title)).toMatchObject({ title, groups: [] })
  })

  it.each([
    "EXAMEN Culture générale",
    "DS Fondamentaux de la vente",
    "UE1.2 Contrôle Physique",
    "QCM 2",
    "CC1/2 devoir sur table",
    "TOEIC blanc",
    "A1Rattrapage Contrôles BUT1",
  ])("reads an exam: %s", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "Contrôle de gestion",
    "UE1.2 Contrôle qualité",
    "Révision examen de chimie",
    "Consultation des copies d'examen",
    "Correction DS",
    "Semaine d'examens",
    "L1 - DS",
    "Méthodologie CM CC3",
    "Rattrapage S5",
    "Soutenances de stage",
  ])("does not read an exam: %s", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("does not take the weeks of exams for one exam", () => {
    const typeOf = (room: string, hours: number) =>
      read("Examens L1 session 1", [], room, hours).type
    expect(typeOf("A1", 10)).toBe(EventType.CLASS)
    expect(typeOf("", 2)).toBe(EventType.EXAM)
    expect(typeOf("A1", 2)).toBe(EventType.EXAM)
  })

  it("reads an exam that only a line announces", () => {
    expect(read("Athlétisme", ["CC", "L2 G3"])).toMatchObject({
      type: EventType.EXAM,
      notes: [],
    })
    expect(read("Projet barrage", ["Soutenances"]).labels).toEqual([
      "Soutenance",
    ])
    expect(read("Prépa oraux").labels).toEqual([])
  })

  it("reads two kinds as a label", () => {
    expect(read("Finance CM/TD")).toMatchObject({
      title: "Finance",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
  })

  it("reads a class that is not held", () => {
    expect(read("Anglais", ["Cours annulé"]).canceled).toBe(true)
    expect(read("CC Biologie", ["CC annulé"]).canceled).toBe(true)
    expect(read("Anglais", ["Rattrapage du cours annulé"]).canceled).toBe(false)
  })

  it.each([
    ["UE5.5 TD_R5.SEE.10 Alimentation durable", "Alimentation durable"],
    ["TP R4 3MI.06 Maintenance", "Maintenance"],
    ["TD de Biologie cellulaire 1", "Biologie cellulaire 1"],
    ["CM - CM Histoire économique", "Histoire économique"],
  ])("removes the codes of %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it("shows the degree when no other group is there", () => {
    expect(read("Hydraulique", ["05 - CHIMIE"]).groups).toEqual(["CHIMIE"])
    expect(
      read("Hydraulique", ["05 - CHIMIE", "L3-CHIMIE GP1"]).groups,
    ).toEqual(["L3-CHIMIE GP1"])
  })

  it("reads an evaluation as an exam, and not the course about it", () => {
    expect(read("ECUE 22.3 Sciences EE4 eval").type).toBe(EventType.EXAM)
    expect(read("Sciences", ["Evaluation", "L2 EE 4"])).toMatchObject({
      type: EventType.EXAM,
      notes: [],
    })
    expect(read("Ergothérapie - L'évaluation").type).toBe(EventType.CLASS)
  })

  it("reads a teacher without the military rank", () => {
    expect(read("Cours", ["CCE P. MARTIN"]).teachers).toEqual(["P. Martin"])
  })
})
