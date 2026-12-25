import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univrennes2Reader } from "./univrennes2-reader"

const read = (title: string, description = "", location = "") =>
  univrennes2Reader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univrennes2Reader", () => {
  it("reads one line with the teachers first", () => {
    expect(
      read(
        "UEF1 Psychologie sociale 3 - TD02 | Salle à confirmer",
        "DUPONT M., MARTIN Paul, L3 psycho -Gr02",
        "L271 (48 pl.+1) Campus VILLEJEAN",
      ),
    ).toEqual({
      title: "Psychologie sociale 3",
      location: "L271 - Campus Villejean",
      teachers: ["DUPONT M.", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["L3 psycho -Gr02"],
      canceled: false,
      notes: ["Salle à confirmer"],
    })
  })

  it("reads one entry per line with the teachers last", () => {
    expect(
      read(
        "CM/TD Géographie rurale",
        "L2 Géographie\nL2 Géographie\nDUPONT J-M.\nMARTIN.P",
        "B8 Amphi (Renan) ACCES BADGE - 274 pl.,B201 (36 pl.+1)",
      ),
    ).toEqual({
      title: "Géographie rurale",
      location: "B8 Amphi (Renan), B201",
      teachers: ["DUPONT J-M.", "MARTIN P."],
      type: EventType.CLASS,
      labels: ["CM-TD"],
      groups: ["L2 Géographie"],
      canceled: false,
      notes: ["Accès par badge"],
    })
  })

  it.each([
    [", L2 Socio, L2 Socio - Gr 2", []],
    ["Pas d'enseignant, L2 Socio", []],
    ["L2 Socio\nAutonomie", []],
    ["UEDC Histoire\nLSF Gpe A", []],
    ["ACT\nRIVES\nDUPONT M.", ["DUPONT M."]],
    ["DUPONT.P.Y, L2 Socio", ["DUPONT P.Y."]],
    ["L2 Socio\nTutrice Marie Dupont", ["Marie Dupont"]],
    ["L2 Socio\nLE BRETON M.", ["LE BRETON M."]],
  ])("reads the teachers of %j", (description, teachers) => {
    expect(read("Sociologie", description).teachers).toEqual(teachers)
  })

  it.each([
    ["CC - Littérature américaine", EventType.EXAM],
    ["CC_L2 ES G05 - Cyclisme Pr", EventType.EXAM],
    ["Statistiques inférentielles TD03 cc", EventType.EXAM],
    ["Natation poly - gpe 2 évaluation", EventType.EXAM],
    ["CC COMPLEMENT LINGUISTIQUE", EventType.CLASS],
    ["Bloc A : CAPES ORAUX A", EventType.CLASS],
    ["Remise copies CC", EventType.CLASS],
    ["M2 - Soutenances de mémoires", EventType.CLASS],
    ["CM - Droit des biens (TD de 1 à 4)", EventType.CM],
    ["Méthodologie épreuve écrite", EventType.CLASS],
    ["Contrôle de gestion - TD2", EventType.TD],
    ["Rattrapage - TD - Thème", EventType.TD],
  ])("reads the type of %s", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it("cuts the short name after the code of a unit", () => {
    expect(read("ES3 (PAPP)- Psychologie appliquée - CM").title).toBe(
      "Psychologie appliquée",
    )
    expect(read("(CC) Psychologie appliquée").title).toBe(
      "(CC) Psychologie appliquée",
    )
    expect(read("...CM - Psychologie appliquée").title).toBe(
      "Psychologie appliquée",
    )
  })

  it("keeps the level when the group is only a semester", () => {
    expect(read("L2 APLA - Esthétique - CM", "DUPONT M., S4")).toMatchObject({
      title: "Esthétique",
      groups: ["S4", "L2 APLA"],
    })
  })

  it("takes the type of the only group", () => {
    expect(read("Analyse de film", "L3 ciné - CM").type).toBe(EventType.CM)
    expect(read("Réunion de rentrée", "L3 ciné - CM").type).toBe(
      EventType.CLASS,
    )
  })

  it("does not say that a student has a special exam", () => {
    const { type, groups, notes } = read(
      "Macro-économie - TD1",
      "TD 1\nExamen relais handicap 1\nDUPONT Marie",
    )
    expect(type).toBe(EventType.EXAM)
    expect(groups).toEqual(["TD 1"])
    expect(notes).toEqual([])
  })

  it.each([
    ["ABSENTE S3 Traduction Thème TD3", true, "Traduction Thème"],
    ["Droit - CM | COURS ANNULE", true, "Droit"],
    ["Droit (report du 13/10)", false, "Droit (report du 13/10)"],
    [
      "Rattrapage pour les absents justifiés",
      false,
      "Rattrapage pour les absents justifiés",
    ],
  ])("knows whether %s is cancelled", (title, canceled, name) => {
    expect(read(title)).toMatchObject({ title: name, canceled })
  })

  it.each([
    ["L2 MS - TD1 - Anglais", "Anglais"],
    ["TD 1 Géographie urbaine", "Géographie urbaine"],
    ["Expression écrite - 4 - TD", "Expression écrite - 4"],
    ["UEF3 - EE - TD3", "UEF3 - EE - TD3"],
    ["ALLEMAND Langue niveau 3 TD6/TD7", "ALLEMAND Langue niveau 3 TD6/TD7"],
    ["Vie sociale - CM gp 1 3 5 6", "Vie sociale - CM gp 1 3 5 6"],
    ["Rattrapage TD", "Rattrapage TD"],
  ])("cleans the title %s", (title, name) => {
    expect(read(title).title).toBe(name)
  })

  it.each([
    ["Judo théorie - TD2", "TD 2", ["TD 2"]],
    ["Judo théorie - TD2", "L2 STAPS", ["L2 STAPS", "TD2"]],
    ["S4 Oral - TP2A", "L1 anglais-TP Gr2 A", ["L1 anglais-TP Gr2 A"]],
    ["L2 ES G03 - Course", "STAPS - L2 ES G03b", ["STAPS - L2 ES G03b"]],
    ["L2 MS - Marketing", "STAPS - L2 Management", ["STAPS - L2 Management"]],
    ["UEF2 Mémoire - GRPE A", "L3 Socio", ["L3 Socio", "GRPE A"]],
    ["Civilisation GB", "L3 anglais", ["L3 anglais"]],
  ])("keeps the group of %s that %j does not give", (title, group, groups) => {
    expect(read(title, group)).toMatchObject({ groups, notes: [] })
  })

  it.each([
    ["ANGLAIS L3 APA", "Anglais\nAnglais gp B", ["Anglais gp B"]],
    ["7_Histoire du livre", "Histoire du livre", []],
    ["Cinéma", "M1 Cinéma\nS 7\nSemestre 07", ["M1 Cinéma"]],
    ["Permanence", "EVENEMENTS ENSEIGNANTS 2\nL1", ["L1"]],
  ])("drops the useless groups of %s", (title, description, groups) => {
    expect(read(title, description).groups).toEqual(groups)
  })

  it.each([
    ["Judo - TD1 | CC !!", []],
    ["Judo - TD1 | CC - AMPHI A21", []],
    ["Judo - TD1 | COURS ANNULE !!", []],
    ["Judo - TD1 | CC - B14 relais handicap", ["B14 Tiers temps"]],
    [
      "Judo - TD1 | Absente !! cours reporté à lundi",
      ["Absente !! cours reporté à lundi"],
    ],
  ])("keeps the useful words of the remark in %s", (title, notes) => {
    expect(read(title, "TD1", "AMPHI A21").notes).toEqual(notes)
  })

  it("reads the teacher that only the remark gives", () => {
    expect(
      read("Gymnastique gpe 1 | Marie DUPONT", ", Gpe 1").teachers,
    ).toEqual(["Marie DUPONT"])
    expect(read("Judo - TD2 | CC  M DUPONT", ", TD2").teachers).toEqual([
      "M DUPONT",
    ])
  })

  it("labels the defence of a report", () => {
    expect(read("L3 Ergo - Soutenance").labels).toEqual(["Soutenance"])
    expect(read("Préparation soutenances").labels).toEqual([])
  })

  it("reads an online class", () => {
    expect(read("Faits de langue", "L3 Lettres", "VISIO").labels).toEqual([
      "À distance",
    ])
  })
})
