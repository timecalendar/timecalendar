import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univorleansReader } from "./univorleans-reader"

const read = (title: string, description = "", location = "", hours = 2) =>
  univorleansReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date(Date.UTC(2026, 9, 14, 6)),
      end: new Date(Date.UTC(2026, 9, 14, 6 + hours)),
    }),
  )

describe("univorleansReader", () => {
  it("reads the coded line, the programmes and the teacher", () => {
    expect(
      read(
        "Enzymologie - TD - GR02",
        "1679917140001\nEnzymologie GR02 SAL3BIO2TD\nEnzymologie\nEnzymologie\nL2 SDV - BBS\nL2 SDV - BBS\nDUPONT\noui",
        "V_Nav 101 (49),V_Lag 07 (25pl)",
      ),
    ).toEqual({
      title: "Enzymologie",
      location: "V_Nav 101, V_Lag 07",
      teachers: ["DUPONT"],
      type: EventType.TD,
      labels: [],
      groups: ["GR02", "L2 SDV - BBS"],
      notes: [],
    })
  })

  it.each([
    ["DUPONT", "DUPONT"],
    ["DE LA RUE", "DE LA RUE"],
    ["MARTIN-DUPONT *", "MARTIN-DUPONT"],
    ["[AS] DUPONT", "DUPONT"],
    ["Enseignant DUPONT", "DUPONT"],
    ["*DUPONT", "DUPONT"],
  ])("sees a teacher in %s", (line, teacher) => {
    expect(read("Topologie", line).teachers).toEqual([teacher])
  })

  it.each([
    "GPRH",
    "CFMI",
    "SPÉCIALITÉ TENNIS",
    "POLYTECH 3 GENIE CIVIL",
    "ANGLAIS",
    "GEOMETRIE",
    "L1 DROIT",
    "A déterminer",
    "ENSEIGNANT",
    "Structures et propriétés",
  ])("sees no teacher in %s", (line) => {
    expect(read("Topologie", line).teachers).toEqual([])
  })

  it("does not take the cut name of a course for a teacher", () => {
    expect(
      read("Risques industriels et environnement", "RISQ INDUST ET ENVIR")
        .teachers,
    ).toEqual([])
    expect(read("Oral", "CULT GEN\nCULT GEN").teachers).toEqual([])
  })

  it("drops the students of the class and keeps the teacher", () => {
    const reading = read(
      "Soutien anglais",
      "DUPONT\nMARTIN PAUL\nDURAND LEA\nDA RUE HUGO",
    )
    expect(reading.teachers).toEqual(["DUPONT"])
    expect(reading.notes).toEqual([])
  })

  it.each([
    ["TP1b - Visual communication", "Visual communication", EventType.TP],
    ["Dt civil - CM - GR01", "Dt civil", EventType.CM],
    ["Automatisme_TP1", "Automatisme", EventType.TP],
    ["1DG10 - TD Intro. au droit", "Intro. au droit", EventType.TD],
    ["Dynamique de groupe - TD", "Dynamique de groupe", EventType.TD],
    ["JOURNÉE TD", "JOURNÉE TD", EventType.TD],
    ["Visite partie TD et TP", undefined, EventType.CLASS],
    ["ALGEBRE 4", undefined, EventType.CLASS],
    ["SAE 2.01 Analyser un marché", undefined, EventType.PROJECT],
    ["Gestion de projet", undefined, EventType.CLASS],
  ])("reads the title and the type of %s", (title, name, type) => {
    const reading = read(title)
    expect(reading.title).toBe(name ?? title)
    expect(reading.type).toBe(type)
  })

  it("moves the codes to the notes and the groups to the groups", () => {
    const reading = read("EC 4.a - TD : Déontologie - GROUPE TD 3")
    expect(reading.title).toBe("Déontologie")
    expect(reading.groups).toEqual(["TD 3"])
    expect(reading.notes).toEqual(["EC 4.a"])
  })

  it("tells a lecture with exercises", () => {
    const reading = read("Compta. financière - CTD")
    expect(reading.type).toBe(EventType.CLASS)
    expect(reading.labels).toEqual(["CM-TD"])
  })

  it.each([
    ["Optique et laser - CC", []],
    ["EC 1.1.a - CC : Grand Oral", ["Oral"]],
    ["Maths 2a DS AB", []],
    ["Dt civil - GALOP ESSAI", []],
    ["DS Rattrapage Anglais S1", ["Rattrapage"]],
    ["AMPHI PEGUY + TD2 TT - C.C : BLOC 6", []],
    ["1.2 QCM Gr2", []],
    ["CC Blanc BLOC 1 - GROUPE TD 2", []],
    ["Tiers-temps (1 salle)", ["Tiers temps"]],
  ])("sees an exam in %s", (title, labels) => {
    const reading = read(title)
    expect(reading.title).toBe(title)
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.labels).toEqual(labels)
  })

  it.each([
    "Gestion financière à CT - CM",
    "Contrôle de gestion - CM",
    "M1 DS-GRH - en entreprise",
    "JOURNÉE CC",
    "Droits et devoirs du stagiaire",
    "Répétitions soutenances",
    "DS correction",
    "CC Voix et corps - TD",
    "Rattrapage cours anglais",
    "Investigation cardiaque - Examen Clinique Respiratoire",
    "CM ADC : Présentation clinicat + ECOS",
    "Présentation du dispositif Devoirs faits",
    "Marchés financ. et actifs - CT",
    "SAE 1.2 CC TD1",
  ])("sees no exam in %s", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("takes a whole day of exams for a period", () => {
    const title = "[EXAMENS] Semestre 5 Session 1"
    expect(read(title, "", "", 3).type).toBe(EventType.EXAM)
    expect(read(title, "", "", 10).type).toBe(EventType.CLASS)
  })

  it("sees an exam without a course only in a room", () => {
    const title = "[EXAMENS] Semestre 5 Session 1"
    expect(read(title, "", "Amphi PEGUY").type).toBe(EventType.EXAM)
  })

  it.each([
    ["Soutenances de stage", ["Soutenance"]],
    ["Rattrapage Anglais S1", ["Rattrapage"]],
  ])("gives %s a label and no exam", (title, labels) => {
    const reading = read(title)
    expect(reading.type).toBe(EventType.CLASS)
    expect(reading.labels).toEqual(labels)
  })

  it("sees the test in a class and still cleans its title", () => {
    const reading = read("EC 3.a - TD : Anglais courant 4 + CC - GROUPE TD 2")
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.title).toBe("Anglais courant 4 + CC")
    expect(reading.groups).toEqual(["TD 2"])
  })

  it("drops the students of a second session", () => {
    const title = "[EXAMEN] Semestre 7 Session 2 - BLOC 6 - TD 2"
    expect(read(title, "MARTIN LEA\nDUPONT").teachers).toEqual(["DUPONT"])
  })

  it("moves the room of the title to the place", () => {
    const reading = read("EC 1.1.a - CM PRES - AMPHI PEGUY LLSH : Biologie 1")
    expect(reading.title).toBe("Biologie 1")
    expect(reading.location).toBe("AMPHI PEGUY LLSH")
  })

  it("cleans the teacher, the group and the codes of the title", () => {
    const reading = read(
      "1DG11 - TD Dt constit. 1 - GR03 - M. Dupont",
      "DUPONT\nDt constit. 1 avec TD GR03 DFL1DG11CM",
    )
    expect(reading.title).toBe("Dt constit. 1")
    expect(reading.groups).toEqual(["GR03"])
    expect(reading.notes).toEqual([])
    expect(read("5TE02 TD02-Mécanique", "5TE_TD2").title).toBe("Mécanique")
    expect(read("31EC2 Mathématiques - TP GB").title).toBe("Mathématiques")
  })

  it.each([
    ["Anglais - TD - GR02 (Lettres)", "GR02", "Anglais", ["GR02 (Lettres)"]],
    ["Data - TD - TD SIR", "", "Data", ["TD SIR"]],
    ["TD PC 01B Optique", "", "Optique", ["PC 01B"]],
    ["TD MI 05 + PC 02A Anglais", "", "Anglais", ["MI 05", "PC 02A"]],
    ["CM Biochimie SvC 3-9", "", "Biochimie", ["SvC 3-9"]],
    ["R301 Economie TD FC", "TP1 INI FC", "R301 Economie", ["TP1 INI FC"]],
    ["TD Révision MP 2", "", "Révision MP 2", []],
  ])("takes the group out of %s", (title, line, name, groups) => {
    const reading = read(title, line)
    expect(reading.title).toBe(name)
    expect(reading.groups).toEqual(groups)
  })

  it("writes a space for an underscore", () => {
    const reading = read("Info R1.08 TP3_DS")
    expect(reading.title).toBe("Info R1.08 TP3 DS")
    expect(reading.type).toBe(EventType.EXAM)
  })

  it("keeps the number of the class and the codes in the notes", () => {
    const codes = read("M1 M2E 36 - UE21EC3 Français - TD")
    expect(codes.title).toBe("Français")
    expect(codes.notes).toEqual(["UE21EC3"])
    const numbered = read("TD1 - Gestion : comptabilité TD6", "Item 76")
    expect(numbered.groups).toEqual(["TD1"])
    expect(numbered.notes).toEqual(["Séance TD6", "Item 76"])
  })

  it("does not show the names the planners use", () => {
    const reading = read(
      "TP2 - Debates",
      "9GC2_Society_and_debates_TP2\nFond_bio_5GI14\nUEL Debates Gr",
    )
    expect(reading.groups).toEqual(["TP2"])
    expect(reading.notes).toEqual([])
  })

  it("reads the rooms and the work done online or alone", () => {
    expect(read("Stat", "", "Bt A Salle 12 (50) Fondettes").location).toBe(
      "Bt A Salle 12 Fondettes",
    )
    expect(read("Stat", "", "Salle ?,E06/E07").location).toBe("E06/E07")
    expect(read("M3 - CM", "", "CELENE").labels).toEqual(["À distance"])
    expect(read("Travail en autonomie").labels).toEqual(["En autonomie"])
  })

  it("does not take a forecast for a revision", () => {
    expect(read("Prévision des ventes DS").type).toBe(EventType.EXAM)
    expect(read("Révision DS").type).not.toBe(EventType.EXAM)
  })
})
