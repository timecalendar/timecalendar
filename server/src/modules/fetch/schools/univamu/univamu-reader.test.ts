import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univamuReader } from "./univamu-reader"

const read = (title: string, description = "", location = "", hours = 2) =>
  univamuReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date("2026-01-12T08:00:00Z"),
      end: new Date(Date.UTC(2026, 0, 12, 8 + hours)),
    }),
  )

describe("univamuReader", () => {
  it("reads the course, the type, the teacher, the groups and the room", () => {
    expect(
      read(
        "SXX4U33L - TD - Biologie cellulaire - Gpe C",
        "S4 SV Grpe C\nDUPONT Marie\n1700000000000",
        "Amphi 5 avec VP,TD 104 - VPI",
      ),
    ).toEqual({
      title: "Biologie cellulaire",
      location: "Amphi 5, TD 104",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["S4 SV Grpe C"],
      canceled: false,
      notes: [],
    })
  })

  it("takes the full name of the course from the line of the module", () => {
    expect(
      read(
        "Hist. de la musique G01",
        "HXX1U01 - TD - Histoire de la musique ancienne - Hist. de la musique G01\nD'ANGELO Anne Sophie",
      ),
    ).toMatchObject({
      title: "Histoire de la musique ancienne",
      type: EventType.TD,
      teachers: ["D'ANGELO Anne Sophie"],
      groups: ["G01"],
      notes: [],
    })
  })

  it("never shows a group or a lesson as a teacher", () => {
    const { teachers, groups, notes } = read(
      "Anglais",
      [
        "BUT GEA Alternants",
        "OPTION Musique",
        "L2 Droit",
        "TD 3 (alternants)",
        "TD3 : Le romantisme",
        "L'évaluation du langage",
        "Marie DUPONT",
        "MARTIN Paul *",
      ].join("\n"),
    )
    expect(teachers).toEqual(["MARTIN Paul"])
    expect(groups).toEqual([
      "BUT GEA Alternants",
      "OPTION Musique",
      "L2 Droit",
      "TD 3 (alternants)",
    ])
    expect(notes).toEqual([
      "TD3 : Le romantisme",
      "L'évaluation du langage",
      "Marie DUPONT",
    ])
  })

  it.each([
    "PARTIEL - Logique",
    "Contrôle continu - Génétique",
    "Hydraulique EVAL",
    "Droit civil CC1",
    "QCM noté Chimie",
    "Evaluation Formative SXX1U07A - Mécanique",
    "R5.XX.10 Evaluation Logistique",
    "3.11 Anglais test",
    "CAPEPS Blanc Ecrit 1",
  ])("reads %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "Contrôle de gestion",
    "Révision examen",
    "Préparation oraux",
    "Consultation des copies de partiel",
    "Bilan et évaluation en aphasiologie",
    "Test driven development",
    "Test de positionnement Anglais",
    "Examens - Voir calendrier des épreuves",
    "Conception & Evaluation",
    "Histoire de l'évaluation",
    "Rattrapages",
  ])("does not read %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.CLASS)
  })

  it("does not read the initials of a teacher as an exam", () => {
    expect(read("Logistique TDC CC")).toMatchObject({
      title: "Logistique CC",
      type: EventType.TD,
    })
  })

  it("does not read the DS of Data Science as an exam", () => {
    expect(read("Statistics DS", "M1 DS").type).toBe(EventType.CLASS)
    expect(read("Statistics DS", "M1 Chimie").type).toBe(EventType.EXAM)
  })

  it("takes a whole day of exams for a period", () => {
    const title = "EXAMENS SEMESTRE 3"
    expect(read(title, "", "Amphi 1").type).toBe(EventType.EXAM)
    expect(read(title).type).toBe(EventType.EXAM)
    expect(read(title, "", "Amphi 1", 7).type).toBe(EventType.CLASS)
    expect(read("Examens Chimie", "", "", 10).type).toBe(EventType.CLASS)
  })

  it("labels a defence, which is not an exam", () => {
    expect(read("Soutenances de stage")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("does not read the name of a degree or the group as the type", () => {
    expect(read("CMI - Sciences et sociétés").type).toBe(EventType.CLASS)
    expect(read("Bureautique", "TP B").type).toBe(EventType.CLASS)
  })

  it("labels a class that is a lecture and a tutorial", () => {
    expect(read("Cristallographie CM/TD")).toMatchObject({
      title: "Cristallographie",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
  })

  it.each([
    ["S2-R2.10A-02-CM (Automatisme)", "Automatisme", []],
    ["R4.10 Anglais - 04 - TPC2", "Anglais", []],
    ["SXX2U10L - TP4a Physiologie", "Physiologie", ["TP4a"]],
    ["UE 9 : LA CELLULE", "LA CELLULE", ["UE 9"]],
    ["1.12 Anglais TP B", "Anglais", []],
    ["SXX1U05L - TP solutions - Méthodes", "Solutions - Méthodes", []],
  ])("takes the numbers out of %s", (title, expected, notes) => {
    expect(read(title, "2A-TPC2\nTP B")).toMatchObject({
      title: expected,
      notes,
    })
  })

  it("writes a group once and no code of a module", () => {
    expect(
      read("Gestion GR2 - DXX461BB", "S1 L1 GR2 STD\nDXX461BB\nDXX163A01\nCM"),
    ).toMatchObject({
      title: "Gestion",
      groups: ["S1 L1 GR2 STD", "DXX163A01"],
      notes: ["CM"],
    })
    expect(read("Gestion", "GR2\nTD GR2").groups).toEqual(["GR2"])
  })

  it.each([
    "UE 4.05 : TD",
    "SAE 3.01",
    "Les TP intégrés de physique",
    "TP INTEGRES",
    "Turc initiation 1",
    "Visite de la VILLE",
  ])("keeps the title %s", (title) => {
    expect(read(title, "VILLE Paul").title).toBe(title)
  })

  it("takes the teacher out of the title, only one of this class", () => {
    expect(read("Finance - M. DUPONT", "DUPONT Marie").title).toBe("Finance")
    expect(read("Finance - M. DUPONT").title).toBe("Finance - M. DUPONT")
    expect(read("Finance CM DUPONT Marie", "DUPONT Marie").title).toBe(
      "Finance",
    )
  })

  it("takes the marks of the planners out of the room", () => {
    expect(read("Maths", "", "Salle A61-2 - MP 15 postes").location).toBe(
      "Salle A61-2",
    )
  })

  it("reads a cancelled class and a remote one", () => {
    expect(read("Droit civil TD ANNULE")).toMatchObject({
      title: "Droit civil",
      canceled: true,
    })
    expect(read("Maths VISIO")).toMatchObject({
      title: "Maths",
      labels: ["À distance"],
    })
    // The students of the first room must come.
    expect(read("Maths", "", "Amphi A,cours à distance").labels).toEqual([])
  })

  it("does not read a programme with a town as a teacher", () => {
    const reading = read("Histoire des idées CM", "PARI II Aix\nDUPONT Marie")
    expect(reading.teachers).toEqual(["DUPONT Marie"])
    expect(reading.groups).toEqual(["PARI II Aix"])
  })

  it("sees the class without a teacher of the institute of technology", () => {
    const reading = read("S2-SAE2.2-08-AUTO-TPB1", "1A-TPB1")
    expect(reading.title).toBe("SAE2.2")
    expect(reading.labels).toEqual(["En autonomie"])
    expect(read("604C - Auto - Cours").labels).toEqual([])
  })

  it.each([
    "Remplacement DS - S1 - R1.09 Elen1",
    "NOTES DE SYNTHESE N°3 - TIERS-TEMPS",
  ])("sees an exam in %s", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    ["MME DUPONT - DROIT PENAL", "DROIT PENAL"],
    ["R2.05 BIOPHYS dupont S2 CM", "BIOPHYS S2"],
    ["TD/PI - SPH5U27 - Optique ondulatoire", "Optique ondulatoire"],
    ["R2.03 Microbiologie CM PREPA TP", "Microbiologie PREPA TP"],
  ])("leaves the name of the course in %s", (title, name) => {
    expect(read(title, "DUPONT Marie").title).toBe(name)
  })

  it("does not repeat the course with its code", () => {
    const course = "EP4UE07 - UP42-02 Droit de la santé"
    expect(read(course, course).notes).toEqual([])
  })
})
