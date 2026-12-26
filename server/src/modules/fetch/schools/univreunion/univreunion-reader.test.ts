import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { univreunionReader } from "./univreunion-reader"

const read = (
  title: string,
  description: string[] = [],
  event: Partial<FetcherCalendarEvent> = {},
) =>
  univreunionReader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location: "",
      ...event,
    }),
  )

describe("univreunionReader", () => {
  it("reads a class, its groups and its teachers", () => {
    expect(
      read(
        "S3 R3.09 - Anglais 2GEMA1_MD",
        [
          "2GEMA1 - TP3 FI",
          "2GEMA1 - TP4 FI",
          "DUPONT Marie",
          "MARTIN PAUL (STAPS)",
        ],
        { location: "S215,S216" },
      ),
    ).toEqual({
      title: "Anglais",
      location: "S215, S216",
      teachers: ["DUPONT Marie", "MARTIN PAUL"],
      type: EventType.TP,
      labels: [],
      groups: ["2GEMA1 - TP3 FI", "2GEMA1 - TP4 FI"],
      canceled: undefined,
      notes: ["Semestre 3", "R3.09"],
    })
  })

  it("does not take a group, a remark or a place for a teacher", () => {
    const reading = read("Histoire du droit", [
      "MINEURE ESPAGNOL",
      "CONTROLE CONTINU",
      "ENSEIGNANT ABSENT",
      "SALLE INFO",
      "Marie DUPONT",
    ])
    expect(reading.teachers).toEqual([])
    expect(reading.groups).toEqual(["MINEURE ESPAGNOL"])
    expect(reading.notes).toEqual([
      "CONTROLE CONTINU",
      "ENSEIGNANT ABSENT",
      "SALLE INFO",
      "Marie DUPONT",
    ])
  })

  it.each([
    ["TD groupe 1 - Renforcement en français", "Renforcement en français"],
    ["UE 2.3 Physiologie CM", "Physiologie"],
    ["L1 TD-GR1- Géographie sociale", "L1 - Géographie sociale"],
    ["L3 - Culture numérique (PIX) - GROUPE 1", "L3 - Culture numérique (PIX)"],
    ["Grammaire - DUPONT Marie", "Grammaire"],
  ])("cleans %s", (title, expected) => {
    expect(read(title, ["TD groupe 1 L1", "DUPONT Marie"]).title).toBe(expected)
  })

  it.each([
    "TP de glycémie",
    "Savoirs en maths 3 GR9-GR10",
    "Marketing GR 1 et 2",
    "S5 SAE 5.01 Transition numérique",
    "Examen TD",
    "CM",
  ])("keeps %s", (title) => {
    expect(read(title).title).toBe(title)
  })

  it("moves a group that only the title tells to the groups", () => {
    const reading = read("Chimie organique (TD 2)", ["L2 CHIMIE"])
    expect(reading.title).toBe("Chimie organique")
    expect(reading.groups).toEqual(["L2 CHIMIE", "TD 2"])
  })

  it("reads the type from the groups only when they agree", () => {
    expect(read("Algèbre", ["L2 MATH - CM", "L2 MIASHS - CM"]).type).toBe(
      EventType.CM,
    )
    expect(read("Algèbre", ["L2 MATH - CM", "L2 MATH - TD1"]).type).toBe(
      EventType.CLASS,
    )
    expect(read("UEO L3 SV", ["L3SV TP1b"]).type).toBe(EventType.CLASS)
  })

  it.each([
    "Zoologie - CC1",
    "Botanique - 2nde chance",
    "EXAMEN TERMINAL - Accompagnement universitaire",
    "Session 2 - Macroéconomie",
  ])("marks %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    "Contrôle de gestion",
    "Correction du partiel",
    "Consultation de copies d'examen",
    "Préparation concours, oral",
    "Chimie - séance de rattrapage",
    "Oral agrégation",
    "Tutorat - QCM",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.CLASS)
  })

  it("reads an exam from the remark, but not for an online course of a day", () => {
    const remarks = ["L1 DROIT", "CC + RÉGIME DÉROGATOIRE"]
    expect(read("Droit civil", remarks).type).toBe(EventType.EXAM)
    expect(
      read("Droit civil", remarks, {
        start: new Date("2026-03-02T04:00:00Z"),
        end: new Date("2026-03-02T16:00:00Z"),
      }).type,
    ).toBe(EventType.CLASS)
  })

  it("reads a cancelled class, and only that", () => {
    expect(read("Biochimie - ANNULÉ")).toMatchObject({
      title: "Biochimie",
      canceled: true,
    })
    expect(read("Biochimie", ["Cours annulé"])).toMatchObject({
      canceled: true,
      notes: [],
    })
    expect(
      read("Les cyclones", ["Remplace la séance"]).canceled,
    ).toBeUndefined()
  })

  it("reads an online class and a room that is not known yet", () => {
    expect(
      read("Distanciel - Géographie", [], { location: "Salle en attente" }),
    ).toMatchObject({
      title: "Géographie",
      location: "Salle à confirmer",
      labels: ["À distance"],
      notes: ["Distanciel"],
    })
    expect(read("Géographie", [], { location: "------" }).location).toBe("")
  })

  it("does not take a defence, a banner or a class held again for an exam", () => {
    expect(read("SOUTENANCES DE STAGE")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("RATTRAPAGE - Botanique")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
    expect(
      read("EXAMEN SEMESTRE 3 - SESSION 1", [], {
        location: "Amphi A",
        start: new Date("2026-03-02T04:00:00Z"),
        end: new Date("2026-03-02T13:00:00Z"),
      }).type,
    ).toBe(EventType.CLASS)
  })

  it.each([
    "Botanique - Rattrapage Semestre 5",
    "CONCOURS BLANC (tutorat)",
    "CCTD - Comptabilité",
    "Génie électrique 1CT-Etudiant salarié",
  ])("marks %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each([
    ["Soutenance DUPONT Marie", "Soutenance"],
    ["Soutenance Marie DUPONT", "Soutenance"],
    ["Soutenance de stage", "Soutenance de stage"],
  ])("keeps no student in %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it("reads the tutor that only the title names", () => {
    expect(read("TUTORAT L1 SPI - DUPONT Marie", ["L1SPI - CM"])).toMatchObject(
      {
        title: "TUTORAT L1 SPI",
        teachers: ["DUPONT Marie"],
        type: EventType.CLASS,
      },
    )
  })

  it("reads a teacher known by an initial", () => {
    expect(read("Nutrition", ["DUPONT M (STAPS)"]).teachers).toEqual([
      "DUPONT M",
    ])
  })

  it("does not take a field trip for a teacher", () => {
    expect(read("Sémiologie", ["**SORTIE TERRAIN**"]).teachers).toEqual([])
  })

  it("does not take the CM of a master or online group for the type", () => {
    expect(read("Droit rural", ["CM M2 NOTARIAT"]).type).toBe(EventType.CLASS)
    expect(read("Droit rural", ["CM L3 DROIT"]).type).toBe(EventType.CM)
    expect(read("Droit rural (visio)", ["CM L3 DROIT"]).type).toBe(
      EventType.CLASS,
    )
  })

  it("cuts the group before the teacher", () => {
    expect(
      read("Presse-GROUPE 3-MARIE DUPONT", ["groupe 3 L3 IC", "DUPONT MARIE"])
        .title,
    ).toBe("Presse")
  })

  it("cuts the initials of the teacher at the end of a title", () => {
    const teachers = ["DUPONT MARIE", "MARTIN JEAN-PAUL"]
    expect(read("Gestion de crise_MD", teachers).title).toBe("Gestion de crise")
    expect(read("Gestion de crise JPM", teachers).title).toBe(
      "Gestion de crise",
    )
    expect(read("Gestion de crise KL", teachers).title).toBe(
      "Gestion de crise KL",
    )
    expect(read("S4 R.SAE 4.01_2GEMA2_MD_JPM", teachers).title).toBe(
      "S4 R.SAE 4.01 - 2GEMA2",
    )
  })

  it("takes no sport group or running track for a teacher", () => {
    const reading = read("Athlétisme", ["SS HAND (LAS)", "PISTE ATHLETISME"])
    expect(reading.teachers).toEqual([])
  })

  it("reads a line written between stars", () => {
    expect(
      read("Biologie", ["** DUPONT MARIE **", "* Salle fermée à 18h *"]),
    ).toMatchObject({
      teachers: ["DUPONT MARIE"],
      notes: ["Salle fermée à 18h"],
    })
    expect(read("Biologie", ["***Cours annulés***"])).toMatchObject({
      canceled: true,
      notes: [],
    })
  })
})
