import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univclermontReader } from "./univclermont-reader"

const read = (title: string, lines: string[] = [], location = "", hours = 2) =>
  univclermontReader(
    fetcherCalendarEventFactory.build({
      start: new Date(Date.UTC(2026, 9, 14, 6)),
      end: new Date(Date.UTC(2026, 9, 14, 6 + hours)),
      title,
      description: [...lines, "", "(Updated :14/10/2026 12:55)"].join("\n"),
      location,
    }),
  )

describe("univclermontReader", () => {
  it("reads the type, the groups, the teachers, the software and the room", () => {
    expect(
      read(
        "TD_GrB_Biostatistiques 1",
        [
          "GrB_BOPE3",
          "S5_BOPE",
          "DUPONT MARIE",
          "LE GOFF JEAN PAUL",
          "Intervenant à préciser",
          "20260914101500",
          "RStudio",
        ],
        "PME-B.1.20-TC,ST_SC AP_ AMPHI 7-TC/COMODAL-PMR,220 JD /multimédia,.salle à préciser",
      ),
    ).toEqual({
      title: "Biostatistiques 1",
      location: "PME-B.1.20, ST SC AP AMPHI 7, 220 JD",
      teachers: ["DUPONT MARIE", "LE GOFF JEAN PAUL"],
      type: EventType.TD,
      labels: [],
      groups: ["GrB_BOPE3", "S5_BOPE"],
      canceled: false,
      notes: ["RStudio"],
    })
  })

  it("removes the group that the description also has", () => {
    expect(read("G04-H-L3CFI-Fiscalité", ["G04-H-N3Gest.CFI"])).toMatchObject({
      title: "Fiscalité",
      groups: ["G04-H-N3Gest.CFI"],
    })
    expect(read("G04-Fiscalité", ["N3 GESTION"]).title).toBe("G04-Fiscalité")
    expect(read("TP_CHIMIE_ORGANIQUE_GC4A", ["GC4A"]).title).toBe(
      "CHIMIE ORGANIQUE",
    )
  })

  it("keeps the number of the class and the group of the title", () => {
    expect(read("R3.01 Microbiologie TP3a", ["2A_BMB"])).toMatchObject({
      title: "R3.01 Microbiologie",
      type: EventType.TP,
      notes: ["TP3a"],
    })
    expect(read("Droit administratif (Groupe B)", ["L2 AES"])).toMatchObject({
      title: "Droit administratif",
      groups: ["L2 AES", "Gr B"],
    })
  })

  it("keeps a title that would lose its meaning", () => {
    expect(read("TD Anglais Gr1 et Gr2").title).toBe("TD Anglais Gr1 et Gr2")
    expect(read("TP de synthèse").title).toBe("TP de synthèse")
    expect(read("GRC : Gouvernance").title).toBe("GRC : Gouvernance")
    // "CM" is a subject here, "construction métallique".
    expect(read("TD_SOA_CM")).toMatchObject({
      title: "SOA CM",
      type: EventType.TD,
    })
    expect(read("C_CM_SO")).toMatchObject({ type: EventType.CLASS })
  })

  it("never shows a group in capitals as a teacher", () => {
    expect(
      read("Chimie", ["BC DOUBLE LICENCE", "FISA GB", "PORTAIL SANTE"]),
    ).toMatchObject({
      teachers: [],
      groups: ["BC DOUBLE LICENCE", "FISA GB", "PORTAIL SANTE"],
    })
  })

  it("does not show the students that the office stores in a class", () => {
    expect(
      read("CM_Logique", ["L1 INFO", "MARTIN Paul", "LAS Chimie"]),
    ).toMatchObject({
      teachers: [],
      groups: ["L1 INFO", "LAS Chimie"],
      notes: [],
    })
  })

  it.each([
    "EVT Astronomie",
    "EvC2 Cristallochimie",
    "PARTIEL_CM_IA",
    "Chimie quantique CC",
    "R2.06 Physique TD5 CT",
    "Contrôle Bases de Données",
    "R5.05 - Systèmes d'informations (CONTROLE)",
    "UE13-EC2 Evaluation G4",
    "2ème session Optique",
    "Oral projet tutoré Gr1",
    "Oraux blancs",
    "UE 46 CAPES Blanc",
    "Rattrapage CC Algèbre",
  ])("marks %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "Contrôle de gestion approfondi",
    "Contrôle interne et audit",
    "Correction Partiel",
    "ROF 1 correction CC",
    "Consultation copies",
    "UE34 Analyse de pratiques et prépa oraux Gr2",
    "Soutenances de stage",
    "RATTRAPAGES BUT2 S5",
    "UE 45 Correction CAPES Blanc",
    "Langue orale 6",
    "Evaluation des risques professionnels",
    "Conférence M1 DS",
    "Pratique d'un logiciel (P6 DS)",
    "Création liaison CC",
    "UE3 - EC Mathématiques S5 - TD rattrapage",
    "UE44 Présentation de l'épreuve",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("takes a whole day of exams for a period", () => {
    expect(read("Examens Semestre 1").type).toBe(EventType.EXAM)
    expect(read("Examens Semestre 1", [], "", 10).type).toBe(EventType.CLASS)
  })

  it("does not take a period of exams for one exam", () => {
    const typeOf = (title: string, hours: number) =>
      read(title, ["M2 DROIT"], "104 JD", hours).type
    expect(typeOf("EXAMENS_M2 DROIT", 10)).toBe(EventType.CLASS)
    expect(typeOf("EXAMENS", 2)).toBe(EventType.EXAM)
  })

  it("labels a defence and a class that takes place later", () => {
    expect(read("SOUTENANCE_PROJET").labels).toEqual(["Soutenance"])
    expect(read("Rattrapage Optique").labels).toEqual(["Rattrapage"])
  })

  it("reads the teacher that ends the title", () => {
    expect(read("Physiologie - M. DUPONT", ["L3 APAS"])).toMatchObject({
      title: "Physiologie",
      teachers: ["M. DUPONT"],
    })
    expect(read("Fiscalité (Mme Dupont)", ["DUPONT MARIE"])).toMatchObject({
      title: "Fiscalité",
      teachers: ["DUPONT MARIE"],
    })
    expect(read("Conférence de Mme DUPONT").title).toBe(
      "Conférence de Mme DUPONT",
    )
  })

  it("does not repeat a group or the course", () => {
    expect(read("R3.01 Microbiologie TP3a", ["3a"]).notes).toEqual([])
    expect(read("R3.01 Microbiologie TD3", ["TD3"]).notes).toEqual([])
    expect(
      read("Examen Audit financier", ["M2 AA", "Audit Financier"]).groups,
    ).toEqual(["M2 AA"])
  })

  it("marks the sitting of the students who have more time", () => {
    expect(read("EVT Astronomie AMENAGEMENT EXAMEN")).toMatchObject({
      title: "EVT Astronomie AMENAGEMENT EXAMEN",
      type: EventType.EXAM,
      labels: ["Tiers temps"],
    })
    // Everybody sits this one.
    expect(
      read("Contrôle continu 1 Algèbre (1H + 20 min tiers temps)").labels,
    ).toEqual([])
  })

  it("reads two types, a project and a class at a distance", () => {
    expect(read("CM/TD Télédétection")).toMatchObject({
      title: "Télédétection",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
    expect(read("PROJET_HYDRAULIQUE")).toMatchObject({
      title: "PROJET HYDRAULIQUE",
      type: EventType.PROJECT,
    })
    expect(read("UE 125 TD Asynchrone")).toMatchObject({
      type: EventType.TD,
      labels: ["À distance"],
    })
  })

  it("reads a class that does not take place", () => {
    expect(read("REPORTE SUITE A LA GREVE _ TP Télédétection")).toMatchObject({
      title: "Télédétection",
      canceled: true,
      notes: ["REPORTE SUITE A LA GREVE"],
    })
  })

  it.each([
    ["TD_SOA_RdM2", "SO_TDA", "RdM2"],
    ["TD_SOA_MMC", "SO_TD-TPA", "MMC"],
    ["TP_IA1_Bois", "IA_TD1", "Bois"],
    ["TP Gr MV - Climat", "M1 STPE MV", "Climat"],
    ["TD_Optique_7", "Gr_7", "Optique"],
    ["TD_Optique_2", "Gr_7", "Optique 2"],
    ["TD_SOA_RdM2", "SO_TDB", "SOA RdM2"],
  ])("reads %s with the group %s", (written, group, title) => {
    expect(read(written, [group])).toMatchObject({ title, groups: [group] })
  })

  it("cuts the screen after the name of a room", () => {
    expect(read("Chimie CM", [], "PME-B.0.22++TB").location).toBe("PME-B.0.22")
  })
})
