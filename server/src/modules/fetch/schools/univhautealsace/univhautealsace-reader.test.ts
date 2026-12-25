import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univhautealsaceReader } from "./univhautealsace-reader"

const read = (title: string, description = "", location = "") =>
  univhautealsaceReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univhautealsaceReader", () => {
  it("reads the course, the type, the teacher, the groups and the room", () => {
    expect(
      read(
        "R2.05 Réseaux locaux TD1",
        "RT11-A\nDUPONT Marie\nPas d'équipement",
        "COL_B_104",
      ),
    ).toEqual({
      title: "Réseaux locaux",
      location: "104 (Collines B)",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["RT11-A"],
      notes: ["TD1"],
    })
  })

  it("never shows a group, a vacant post or equipment as a teacher", () => {
    const { teachers, groups, notes } = read(
      "Droit civil",
      [
        "TP Cyber-FI",
        "ENSISA Textile",
        "L2 Histoire",
        "LEA Anglais Allemand",
        "MCF Vacataire",
        "Vidéoprojecteur portable",
        "LE GALL-MARTIN Anne Sophie",
      ].join("\n"),
    )
    expect(teachers).toEqual(["LE GALL-MARTIN Anne Sophie"])
    expect(groups).toEqual([
      "TP Cyber-FI",
      "ENSISA Textile",
      "L2 Histoire",
      "LEA Anglais Allemand",
    ])
    expect(notes).toEqual(["Vidéoprojecteur portable"])
  })

  it.each([
    ["TD2 1A info", EventType.TD],
    ["1A-TP-Gr.B2", EventType.TP],
    ["CPB1.2-TD 2-Gr A", EventType.TD],
    ["HSE 2 - Gr. TD", EventType.TD],
    ["TP BUT3 Cyber-FA", EventType.CLASS],
    ["TD1 L2 Gest\nTD2 L2 Gest", EventType.CLASS],
  ])("reads the type of a class for %s only", (description, type) => {
    expect(read("Thermodynamique", description).type).toBe(type)
  })

  it("does not read a defence as an exam", () => {
    expect(read("Soutenances de stage")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("Projet robot TP soutenance")).toMatchObject({
      title: "Projet robot TP soutenance",
      type: EventType.PROJECT,
    })
  })

  it("takes a whole day of exams for a period", () => {
    const start = new Date("2026-01-05T07:00:00Z")
    const typeOf = (location: string, end: string) =>
      univhautealsaceReader(
        fetcherCalendarEventFactory.build({
          title: "Examens session 2 du S5",
          location,
          start,
          end: new Date(end),
        }),
      ).type
    expect(typeOf("ILL_P_ST1.1", "2026-01-05T09:00:00Z")).toBe(EventType.EXAM)
    expect(typeOf("ILL_P_ST1.1", "2026-01-05T17:00:00Z")).toBe(EventType.CLASS)
    expect(typeOf("", "2026-01-05T09:00:00Z")).toBe(EventType.EXAM)
  })

  it("keeps in the notes two words that may be a name", () => {
    const { teachers, notes } = read("Chimie", "DUPONT MARIE")
    expect(teachers).toEqual([])
    expect(notes).toEqual(["DUPONT MARIE"])
  })

  it.each([
    "EXAMEN - Statistiques",
    "EC1 Mécanique du point",
    "Anglais - oral",
    "Contrôle continu Algèbre",
    "RA Chimie organique",
  ])("reads %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "Contrôle de gestion",
    "Révisions examen",
    "Préparation TOEIC",
    "Challenge test",
    "Période de partiels",
    "Evaluation des entreprises",
  ])("does not read %s as an exam", (title) => {
    expect(read(title)).toMatchObject({ title, type: EventType.CLASS })
  })

  it.each([
    ["Droit commercial - M. DUPONT", "Droit commercial"],
    ["Allemand L1 Gr A. DUPONT", "Allemand L1"],
    ["Mécanique (ENER2)", "Mécanique"],
    ["TD3 Bases de données - MD", "Bases de données"],
    ["R4.05 AP : Gestion de production", "Gestion de production"],
    [
      "R4.GC.09.Contrôle de gestion : budget - TD",
      "Contrôle de gestion : budget",
    ],
    ["R4.09.Étude de marché", "Étude de marché"],
  ])("cleans %s", (title, expected) => {
    expect(read(title, "DUPONT Marie").title).toBe(expected)
  })

  it.each(["SAE 2.01", "R2.05 TD1", "TOEIC B2", "Vacances de Noël"])(
    "keeps the title %s",
    (title) => {
      expect(read(title).title).toBe(title)
    },
  )

  it("keeps the number of the course, even when a group ends with it", () => {
    expect(read("Mécanique du point 1", "CPB1-ENSISA-1").title).toBe(
      "Mécanique du point 1",
    )
  })

  it("takes out of the title a group written in another way", () => {
    expect(read("3.06 Droit pénal 2AJ-FA", "2AJ FA")).toMatchObject({
      title: "Droit pénal",
      groups: ["2AJ FA"],
    })
    expect(read("R1.12 - Communication - MT2E_11", "MT2E_11").title).toBe(
      "Communication",
    )
    expect(read("R2.01 - Confort - FA1 - FI1", "MT2E_11")).toMatchObject({
      title: "Confort",
      groups: ["MT2E_11", "FA1", "FI1"],
    })
    expect(read("Marketing BG_TD2", "TD2 2A info").notes).toEqual([])
  })

  it("reads a teacher written only at the end of the title", () => {
    expect(read("Industrial Processes - D. DUPONT", "FITEC")).toMatchObject({
      title: "Industrial Processes",
      teachers: ["D. DUPONT"],
    })
  })

  it("adds the group of the title only when it is not listed", () => {
    expect(read("Anglais Gpe B", "L1 INFO GROUPE B").groups).toEqual([
      "L1 INFO GROUPE B",
    ])
    expect(read("Anglais Gpe B", "L1 INFO")).toMatchObject({
      title: "Anglais",
      groups: ["L1 INFO", "Gpe B"],
    })
  })

  it("shows no bare code, and the number of the group as a group", () => {
    expect(read("R5.BDMRC.14 (B) Négociation").notes).toEqual([])
    expect(read("Optique TPgp2")).toMatchObject({
      title: "Optique",
      groups: ["gp2"],
      notes: [],
    })
  })

  it("names the campus of several rooms once", () => {
    expect(read("Chimie", "", "GRI_G_104,GRI_G_105,ILL_K_AMPHI A")).toEqual(
      expect.objectContaining({
        location: "104, 105 (Grillenbreit G), Amphi A (Illberg K)",
      }),
    )
  })
})
