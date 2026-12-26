import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univlyon1Reader } from "./univlyon1-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univlyon1Reader(
    fetcherCalendarEventFactory.build({
      title,
      description: ["1700000000000", ...lines].join("\n"),
      location,
    }),
  )

describe("univlyon1Reader", () => {
  it("reads the type, the group, the teacher and the resource code", () => {
    expect(
      read(
        "R3.05 TD Programmation système Gr 2",
        ["BUT2 INFO", "DUPONT Marie"],
        "Salle 12 (prévoir pc)",
      ),
    ).toEqual({
      title: "Programmation système",
      location: "Salle 12",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["BUT2 INFO", "Gr 2"],
      canceled: undefined,
      notes: ["Prévoir un ordinateur", "R3.05"],
    })
  })

  it("reads the titles of the mechanics department", () => {
    expect(
      read("Maths.2B08-R4.MMP.04-A", ["2B08", "MARTIN PAUL"]),
    ).toMatchObject({
      title: "Maths",
      teachers: ["MARTIN PAUL"],
      type: EventType.CLASS,
      labels: ["En autonomie"],
      groups: ["2B08"],
      notes: ["R4.MMP.04"],
    })
    expect(read("Devoir commun.DdS.2B08+2B09-R3.MMP.02-E").title).toBe(
      "Devoir commun - DdS",
    )
  })

  it("reads the titles of the civil engineering department", () => {
    expect(read("BC31 SAE1.4/ TP-Réseaux-4B", ["S11-G4b"])).toMatchObject({
      title: "Réseaux",
      type: EventType.TP,
      notes: ["SAE1.4"],
    })
  })

  it("never shows a group, a service or a request as a teacher", () => {
    expect(
      read("Gestion", [
        "FISE GBM",
        "GRH TDC",
        "TOUS ALTERNANTS",
        "EXAMEN FINAL",
        "MATHS INFO",
      ]).teachers,
    ).toEqual([])
  })

  it("does not guess the type from a group letter or an amphitheatre", () => {
    expect(read("Maths.2B08-R4.MMP.04-E", ["2B08"]).type).toBe(EventType.CLASS)
    expect(read("Tutorat", ["L1"], "Amphi 2").type).toBe(EventType.CLASS)
    expect(read("TA-Saé3.02-Biologie salle TP").type).toBe(EventType.CLASS)
  })

  it("never shows the group of one student, or an internal code", () => {
    expect(
      read("Anglais", [
        "2B08",
        "SHN101-DUPONT",
        "SHN102b-DUPONT_MARTIN",
        "ADA305",
        "DS",
        "ReunionGEII",
        "IK20200101pb",
      ]).groups,
    ).toEqual(["2B08"])
  })

  it("reads the teacher that only the title gives", () => {
    expect(
      read("Innovation industrielle - M.DUPONT/P.MARTIN", ["M2 AI"]),
    ).toMatchObject({
      title: "Innovation industrielle",
      teachers: ["M.DUPONT", "P.MARTIN"],
    })
    expect(
      read("UE 23.8 - Marche : TD N°2 (GR.4) - AVEC MARIE DUPONT", ["MK5-4A1"]),
    ).toMatchObject({
      title: "UE 23.8 - Marche",
      teachers: ["MARIE DUPONT"],
      notes: ["TD N°2"],
    })
    expect(read("Atelier - AVEC LES USAGERS").teachers).toEqual([])
  })

  it.each([
    ["22 R3.04-1 Qualité-TPB", "Qualité", ["R3.04-1"]],
    ["MAT1094M TP Régulation Gr1", "Régulation", ["MAT1094M"]],
    ["PE - M2 B3 IRS Mod1 : Français 210V1", "Français", ["B3 IRS Mod1"]],
    ["Moteurs 3-2 SAE3.02 TD", "Moteurs", ["SAE3.02"]],
    ["TP - R3.11 - Virologie - BMB2 - p4 (2h)", "Virologie", ["R3.11"]],
    ["RT5/TP-Maths-FI-BEC-TP", "Maths", ["RT5"]],
    ["TP Solides 22B", "Solides", []],
    ["Éthique - CM-TD 22B", "Éthique", []],
  ])("cleans the title %s", (raw, title, notes) => {
    const groups = ["22B", "3M-2", "BMB2/2-4", "S51-G2-BEC", "S51-G3-TP"]
    const reading = read(raw, ["MIN022-210V1", "Master 1 TP1", ...groups])
    expect(reading).toMatchObject({ title, notes })
  })

  it("drops the requests to the office that gives the rooms", () => {
    const { groups, notes } = read("Anglais", [
      "L2 - G2",
      "35 étudiants",
      "Même salle SVP",
      "vidéo-proj",
    ])
    expect({ groups, notes }).toEqual({ groups: ["L2 - G2"], notes: [] })
  })

  it.each([
    "Examen de chimie",
    "CC Biochimie",
    "Statistique - CC",
    "DS Thermodynamique",
    "Mécanique des fluides (TT)",
    "Saé 1.4 Test 2 D",
  ])("marks %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "CC1 : Culture et communication",
    "Contrôle de gestion",
    "Préparation examen",
    "Correction DS",
    "Révisions partiel",
    "Examen clinique",
    "Rattrapage anglais",
    "Soutenance de stage",
    "Projet informatique encadré TT",
    "Management - TD/TT",
    "Test de positionnement",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("does not mark a whole day of the exam period as an exam", () => {
    const readUntil = (hour: number) =>
      univlyon1Reader(
        fetcherCalendarEventFactory.build({
          title: "Examens terminaux - S1",
          start: new Date(2030, 0, 7, 8),
          end: new Date(2030, 0, 7, hour),
        }),
      ).type
    expect(readUntil(20)).toBe(EventType.CLASS)
    expect(readUntil(10)).toBe(EventType.EXAM)
  })

  it("finds the exams of the science licence, that have no exam word", () => {
    const lines = ["A01 (A-MAT1234L-4)"]
    expect(read("Algèbre 2 Pour L'Informatique", lines)).toMatchObject({
      type: EventType.EXAM,
      groups: ["A01"],
      notes: ["MAT1234L"],
    })
    expect(read("Algèbre 2 pour l'informatique", lines).type).toBe(
      EventType.CLASS,
    )
  })

  it("removes a name from the title only when it is the teacher", () => {
    const lines = ["DUPONT Marie"]
    expect(read("Biomécanique - M. Dupont", lines).title).toBe("Biomécanique")
    expect(read("Loi de Coulomb", lines).title).toBe("Loi de Coulomb")
  })

  it("reads what the room says about the class", () => {
    expect(read("Chimie", [], "COURS ANNULE,Amphi 2")).toMatchObject({
      location: "Amphi 2",
      canceled: true,
      notes: ["COURS ANNULE"],
    })
    expect(read("Chimie", [], "Demande salle TD").location).toBe(
      "Salle à confirmer",
    )
  })

  it("does not show a class roll as teachers", () => {
    const roll = [
      "DUPONT MARIE",
      "MARTIN PAUL",
      "DU PONT LOUISE",
      "BERNARD LUC",
    ]
    expect(read("Tutorat", roll)).toMatchObject({ teachers: [], groups: [] })
    expect(
      read("Tutorat", [
        "INA1234M-Didactique",
        ...roll,
        "PETIT ANNE",
        "ROUX LEO",
      ]),
    ).toMatchObject({ teachers: [], groups: ["INA1234M-Didactique"] })
    expect(read("Oral blanc", ["M1 INFO", ...roll]).teachers).toContain(
      "MARTIN PAUL",
    )
  })

  it.each(["Algèbre 1 TS4", "TS Thermodynamique", "Biochimie Eval TPE"])(
    "marks the short test %s as an exam",
    (title) => {
      expect(read(title).type).toBe(EventType.EXAM)
    },
  )

  it("does not mark a course about assessment as an exam", () => {
    expect(read("Eval. Qualité").type).not.toBe(EventType.EXAM)
  })

  it("never cuts a title after a link word", () => {
    expect(read("Biologie cellulaire GR1 et GR2").title).toBe(
      "Biologie cellulaire GR1 et GR2",
    )
  })

  it("cleans what the planners leave in the title", () => {
    expect(read("Anglais - - Oral 1").title).toBe("Anglais - Oral 1")
    expect(read("Thermique - M. DUPONT-")).toMatchObject({
      title: "Thermique",
      teachers: ["M. DUPONT"],
    })
  })

  it("reads a class named after its course as a group", () => {
    expect(read("Audit", ["Evaluation et conseil TD01"]).groups).toEqual([
      "Evaluation et conseil TD01",
    ])
  })

  it("sees a test at the end of a title", () => {
    expect(read("Mécanique CC TP").type).toBe(EventType.EXAM)
    expect(read("Mécanique (CC TPG16)").type).not.toBe(EventType.EXAM)
  })
})
