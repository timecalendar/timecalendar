import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { parisnanterreReader } from "./parisnanterre-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  parisnanterreReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
    }),
  )

describe("parisnanterreReader", () => {
  it("reads a tutorial of the law faculty that has only a code", () => {
    expect(
      read(
        "S5. L3DPA_G03B",
        ["L3TD_G03B", "DPA S5 (CM+TD)", "rattrapage 11/11", "DUPONT Marie"],
        "F 106 (38*-V) Bat. Veil",
      ),
    ).toEqual({
      title: "Droit public des affaires",
      location: "F 106, bât. Veil",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["L3TD_G03B"],
      canceled: false,
      notes: ["rattrapage 11/11"],
    })
  })

  it("reads one half of a lecture", () => {
    expect(
      read(
        "S4. CMA (02) Drt des affaires 1/2",
        [
          "CMA (02) - Drt des Aff S4",
          "CMA (02) - Drt Classique",
          "DL2 DROIT / HIST -> 26",
          "DSP VAC",
          "DE LA TOUR Jean Paul",
        ],
        "F AMPHI A (1000*) Bat. Veil",
      ),
    ).toEqual({
      title: "Droit des affaires",
      location: "F Amphi A, bât. Veil",
      teachers: ["DE LA TOUR Jean Paul"],
      type: EventType.CLASS,
      labels: [],
      groups: ["CMA (02) - Drt Classique", "DL2 DROIT / HIST"],
      canceled: false,
      notes: ["Partie 1/2"],
    })
  })

  it.each([
    ["Montage TD", "Montage"],
    ["EC Maîtrise du français écrit 2 TD4", "Maîtrise du français écrit 2"],
    ["S6. Droit fiscal CM+TD 2/2", "Droit fiscal"],
    ["S4. L2TD_B06 - Drt Civ. Contrats", "Droit civil des contrats"],
    ["S8. M1TD_DSFE | Droit bancaire", "Droit bancaire"],
    ["S8. M1TD_DFXD + DFXI | Droit bancaire", "Droit bancaire"],
    ["Géomatique 1TD3", "Géomatique 1"],
    ["S1 - Anglais B1-G11", "Anglais B1"],
    // An unknown code, a level and a version are part of the name.
    ["S5. L3XYZ_G01A", "L3XYZ_G01A"],
    ["Anglais (6) LANSAD Niveau C1", "Anglais (6) LANSAD Niveau C1"],
    ["Version 2", "Version 2"],
  ])("shows %s as %s", (written, title) => {
    expect(read(written).title).toBe(title)
  })

  it("keeps the number of the tutorial that the title gives", () => {
    expect(read("Méthodologie TD 05", ["Méthodologie TD 05"]).groups).toEqual([
      "TD 05",
    ])
  })

  it.each([
    ["SEGMI VAC - DUPONT Marie", "DUPONT Marie"],
    ["DUPONT Marie (VAC STAPS en attente)", "DUPONT Marie"],
    ["D'ARC MARTIN Jean-Paul", "D'ARC MARTIN Jean-Paul"],
    ["DUPONT - MARTIN Marie", "DUPONT - MARTIN Marie"],
    ["Marie DUPONT (Vac UPN)", "DUPONT Marie"],
  ])("reads the teacher of %s", (line, teacher) => {
    expect(read("Sociologie", [line]).teachers).toEqual([teacher])
  })

  it.each([
    "EC Démographie",
    "GYM -Acrosport",
    "DFXA - L3 Common Law",
    "TD Anglais S6",
    "CMB - Drt Classique",
    "ANGLAIS-ESPAGNOL 1 Option gestion",
    "Pilotage L SPSE",
    "Théorie et Analyse du Droit",
    "CRFPA - Cours",
    "Master ANTHROPOLOGIE",
  ])("does not show %s as a teacher", (line) => {
    expect(read("Sociologie", [line]).teachers).toEqual([])
  })

  it.each([
    ["CC - Algèbre S3", []],
    ["Droit des sociétés - EXAMEN", []],
    ["Evaluation - Anglais B2 TD 02", []],
    ["SESSION 2 M1-M2 Maths", []],
    ["Connaissance des secteurs CM", ["EVALUATION"]],
    ["Travail et emploi", ["Amphi A3 (350 pl pour EXAMEN)"]],
  ])("reads %s as an exam", (title, lines) => {
    expect(read(title, lines).type).toBe(EventType.EXAM)
  })

  it.each([
    ["Contrôle de Gestion S6", []],
    ["Evaluation en FLE CM", []],
    ["Pratique de l'évaluation adulte TD 1", []],
    ["Leçon d'EPS (Oral 1) TD1", ["Prépa concours CAPEPS"]],
    // A banner of twelve hours.
    ["Session 2 Examen", []],
    ["Soutenances M1 GRH", []],
    ["Rattrapage Droit fiscal CM", []],
  ])("does not read %s as an exam", (title, lines) => {
    expect(read(title, lines).type).not.toBe(EventType.EXAM)
  })

  it.each([
    ["Statistiques", ["TD03 - Gestion"], "G 210A (25*)", EventType.TD],
    ["Statistiques", ["Statistiques - CM"], "G 210A (25*)", EventType.CM],
    ["Statistiques", [], "C2 Amphi (350*)", EventType.CM],
    // Tutorials and lectures are both in the small ones, and in the law ones.
    ["Statistiques", [], "S2 Amphi (150*)", EventType.CLASS],
    ["S2. Droit pénal", [], "F AMPHI B (1000*)", EventType.CLASS],
    ["Conférence des anciens", [], "C2 Amphi (350*)", EventType.CLASS],
    ["Statistiques", ["TD03 - Gestion", "TD04 - Gestion"], "", EventType.CLASS],
  ])("finds the type of %s from %j in %s", (title, lines, location, type) => {
    expect(read(title, lines, location).type).toBe(type)
  })

  it("does not repeat the course nor what the planners write", () => {
    expect(
      read("Sociologie de l'éducation", [
        "Fond - Socio de l'education",
        "AES 1 - EC Sociologie de l'éducation",
        "Amphi S2 - Ne pas toucher",
        "Report du 11/11",
      ]).notes,
    ).toEqual(["Report du 11/11"])
  })

  it("reads a course that the list repeats for each group", () => {
    expect(
      read("Combat-2 TD Evaluation", [
        "Analyse et pratique du judo TD 01",
        "Analyse et pratique du judo TD 02",
      ]),
    ).toMatchObject({
      groups: ["TD 01", "TD 02"],
      notes: ["Analyse et pratique du judo"],
    })
  })

  it("labels defences and classes held again", () => {
    expect(read("Soutenances M1 GRH").labels).toEqual(["Soutenance"])
    expect(read("Rattrapage Droit fiscal").labels).toEqual(["Rattrapage"])
  })

  it("groups the rooms by building and says when there is none yet", () => {
    const rooms =
      "F 105 (42*-V) Bat. Veil,F 310 (36*-Salle J. DUPONT) Bat. Veil,G 210A (25*-LINUX-TB-V) Bat. Allais"
    expect(read("Sociologie", [], rooms).location).toBe(
      "F 105, F 310 (Salle J. DUPONT), bât. Veil / G 210A, bât. Allais",
    )
    expect(
      read("Sociologie", [], "SPSE - SALLE Création planning"),
    ).toMatchObject({ location: "", notes: ["Salle à confirmer"] })
  })

  it("reads the timetable of the IUT", () => {
    expect(
      read("ELEC - DS", [
        "MATIERE : ELEC - DS",
        "PROF : DUPONT Marie / MARTIN Paul",
        "DUREE : 1h30",
        "COMMENTAIRE : Presentiel. Tiers-temps uniquement annule",
      ]),
    ).toEqual({
      title: "ELEC",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.EXAM,
      labels: ["Tiers temps"],
      canceled: true,
      notes: ["Tiers-temps uniquement annule"],
    })
    expect(
      read("MATH - CM", ["DUREE : 1h30", "COMMENTAIRE : Préparation DS Maths"])
        .type,
    ).toBe(EventType.CM)
  })

  it("reads two groups of a title that the list has one by one", () => {
    expect(
      read(
        "Révisions: Sociologie TD 7 et 8",
        ["Sociologie TD 07", "Sociologie TD 08"],
        "STAPS: Salle à venir ou à distance",
      ),
    ).toMatchObject({
      groups: ["TD 07", "TD 08"],
      notes: ["Salle à confirmer, ou à distance"],
    })
    expect(read("Sociologie TD 7 et 8", []).groups).toEqual(["TD 7 et 8"])
  })

  it("keeps the course out of the groups, and a bare date out of the notes", () => {
    expect(
      read("S2. L1TD_CXA02 - Usage des livres", [
        "L1TD_CXA02",
        "CMC Usage des livres",
        "EC  transver.",
        "11/11",
      ]),
    ).toMatchObject({ groups: ["L1TD_CXA02", "CMC"], notes: [] })
  })

  it.each(["1S.8 Droit civil comparé CM", "S.8 Droit civil comparé CM"])(
    "cuts the semester of %s",
    (title) => {
      expect(read(title).title).toBe("Droit civil comparé")
    },
  )

  it("reads two groups of the law faculty", () => {
    expect(
      read("S1. L1TD_CXA05-CPh01 - Droit civil", ["L1TD_CXA05", "L1TD_CPh01"])
        .groups,
    ).toEqual(["L1TD_CXA05", "L1TD_CPh01"])
  })
})
