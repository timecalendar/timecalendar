import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univlilleReader } from "./univlille-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univlilleReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("univlilleReader", () => {
  it("reads a module, its group and its teacher", () => {
    expect(
      read(
        "GC-GC3-Optique appliquée-TD-Grp2",
        ["GC3-Optique appliquée-TD-Grp2 [Porté]", "DUPONT MARIE"],
        "Polytech Z - Salle TD - Z999 Cours",
      ),
    ).toEqual({
      title: "Optique appliquée",
      location: "Z999 Cours (Polytech Z)",
      teachers: ["DUPONT MARIE"],
      type: EventType.TD,
      labels: [],
      groups: ["GC3", "TD Grp2"],
      canceled: false,
      notes: [],
    })
  })

  it.each([
    ["NI-9.1.3 Langage visuel-CM-Grp1", "9.1.3 Langage visuel", "CM"],
    ["R9.05 Biologie végéta-TP BMB9Z.1", "R9.05 Biologie végéta", "TP"],
    ["--Finnois-TD-Grp1", "Finnois", "TD"],
    ["SM-Botanique-TP PHARMA-Grp2", "Botanique", "TP"],
    ["CM - Minéralogie", "Minéralogie", "CM"],
    ["KV-Etudes de terrain-CMTD-Grp1", "Etudes de terrain", "CLASS"],
    ["2S-Culture et mouve-TD-Grp4-Boxe", "Culture et mouve - Boxe", "TD"],
  ])("cleans the title %s", (title, expected, type) => {
    expect(read(title)).toMatchObject({
      title: expected,
      type: EventType[type as keyof typeof EventType],
    })
  })

  it("takes the name of the course when the title is only a code", () => {
    expect(
      read("MEEF1-EPS9ZZZ9-TD-G3", ["EPS9ZZZ9 Pédagogie de l'e-TD-Grp3"]).title,
    ).toBe("EPS9ZZZ9 Pédagogie de l'e")
  })

  it("keeps a free title, and puts the codes of the groups with them", () => {
    expect(
      read("APP 9 - INDUSTRIE", ["9ZZTMP-TD-1", "M1 ZZA Initiale", "9QZZZZ-"]),
    ).toMatchObject({
      title: "APP 9 - INDUSTRIE",
      groups: ["9ZZTMP-TD-1", "M1 ZZA Initiale", "9QZZZZ"],
      notes: [],
    })
  })

  it("removes the code and the birth name of a teacher", () => {
    expect(
      read("Droit", ["DUPONT (MARTIN) MARIE X58", "MARTIN Paul X104"]).teachers,
    ).toEqual(["DUPONT MARIE", "MARTIN Paul"])
  })

  it("does not take a remark in capitals for a teacher", () => {
    const lines = ["CAHIER DES CHARGES", "RETOUR SUR STAGE", "#MARIE DUPONT#"]
    expect(read("Audit", lines)).toMatchObject({
      teachers: [],
      notes: ["CAHIER DES CHARGES", "RETOUR SUR STAGE", "MARIE DUPONT"],
    })
  })

  it("does not take the students of a workshop for its teachers", () => {
    const students = "ABCDEFGHIJKL".split("").map((c) => `DUPONT ${c}MARIE`)
    expect(read("Projet", students)).toMatchObject({ teachers: [], notes: [] })
  })

  it("keeps the class of the student, and the other classes of the event", () => {
    expect(read("9IA3-Systèmes-CM").groups).toEqual(["9IA3"])
    expect(
      read("--Finnois-TD-Grp1", [
        "ZBA3-Finnois-TD-Grp1",
        "Mat3-Finnois-TD-Grp1 [Porté]",
      ]).groups,
    ).toEqual(["TD Grp1", "ZBA3", "Mat3"])
  })

  it("does not repeat a group that has a code", () => {
    const lines = ["Achats-TD-Grp1", "9QHSZZ-TD-2", "9ZZTMP - LV2 FINNOIS"]
    expect(read("HS-Achats-TD-Grp2", lines).groups).toEqual([
      "TD Grp2",
      "9ZZTMP - LV2 FINNOIS",
    ])
  })

  it("reads the type of a module that has a code", () => {
    expect(
      read("R1.03 - Communication - S1-1", ["R1 03 TD Fondamentaux-TD-Grp1"]),
    ).toMatchObject({ type: EventType.TD, notes: ["Fondamentaux"] })
  })

  it("leaves out what the event says already, and what is for the staff", () => {
    const lines = [
      "Haltérophilie-Musculat-TD-Grp1",
      "Outils statistiques-TD-Grp1",
      "#AT#",
      "Annulé",
      "#EN VISIO#",
      "#Surveillance demandée#",
      "Z--imposer-ZZZ-S5",
    ]
    expect(read("L3 G1 Haltérophilie et muscu", lines)).toMatchObject({
      canceled: true,
      labels: ["À distance"],
      notes: ["Outils statistiques"],
    })
  })

  it.each([
    ["DS Matériaux", ""],
    ["GC3 - DS Calcul des ponts", ""],
    ["CC probabilités M1", ""],
    ["HS-Achats-TD-Grp2", "#!!!! EXAMEN !!!!#"],
    ["NI-99.1 Nutrition-TD-Grp1", "#Contrôle Continu#"],
  ])("sees an exam in %s %s", (title, remark) => {
    expect(read(title, [remark]).type).toBe(EventType.EXAM)
  })

  it.each([
    ["CC-Fiscalité 1-CM-Grp1", ""],
    ["CC-Contrôle gestion & info.-CM-Grp1", ""],
    ["Evaluation des risques", ""],
    ["Droits et devoirs", "#Pas de DS cette semaine#"],
    ["Préparation soutenance", ""],
  ])("sees no exam in %s %s", (title, remark) => {
    expect(read(title, [remark]).type).not.toBe(EventType.EXAM)
  })

  it("gives a defence its label, not an exam", () => {
    expect(read("Soutenances projet du S2", ["CM"])).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("reads a cancelled class and a remote one", () => {
    expect(read("ER-Marketing-CM-Grp1", ["COURS ANNULE"]).canceled).toBe(true)
    expect(read("ER-Marketing-CM-Grp1", ["DISTANCIEL"]).labels).toEqual([
      "À distance",
    ])
  })

  it.each([
    ["IAE - Salle TD - 207", "Salle TD 207 (IAE)"],
    ["FSSEP - Amphi - 9", "Amphi 9 (FSSEP)"],
    ["E - Salle TD - E.0.99", "E.0.99"],
    ["FSSEP - Salle TD - cours S9", "Salle de cours S9 (FSSEP)"],
    ["ODONTO - Salle réunion - Entresol", "Salle réunion Entresol (ODONTO)"],
    ["ODONTO - Amphi - Grand Amphi", "Grand Amphi (ODONTO)"],
    ["FSSEP - Fictive - Salle à affecter", ""],
    ["FSSEP - Cours - Distanciel", "Distanciel"],
    [
      "CSU - IS - Gymnase,Lille  -  Debeyre - IS - Dojo",
      "Gymnase (CSU), Dojo (Lille - Debeyre)",
    ],
  ])("reads the room %s", (location, expected) => {
    expect(read("Droit", [], location).location).toBe(expected)
  })

  it("keeps the teacher written after a list of students", () => {
    const students = [
      "ARNAUD LEA",
      "BERNARD TOM",
      "COLIN ZOE",
      "DURAND HUGO",
      "FAURE ADAM",
    ]
    const event = read("Méthodo projet pro", [
      "Méthodologie du projet pr-CM-Grp1",
      ...students,
      "DUPONT MARIE X12",
    ])
    expect(event.teachers).toEqual(["DUPONT MARIE"])
    expect(event.notes).toEqual([])
  })

  it("does not take a project team for teachers", () => {
    const event = read("ZQTP", [
      "#Hugo Durand#",
      "DURAND HUGO",
      "ARNAUD LEA",
      "FAURE ADAM",
      "BERNARD TOM",
      "COLIN ZOE",
      "GIRARD LOU",
      "BLANC NOE",
    ])
    expect(event.teachers).toEqual([])
    expect(event.notes).toEqual([])
  })

  it("reads the teacher named in a remark", () => {
    expect(read("DS virologie", ["#E Dupont#"])).toMatchObject({
      teachers: ["E Dupont"],
      notes: [],
    })
    expect(read("Virologie", ["#E Dupont#", "DUPONT EVE"])).toMatchObject({
      teachers: ["DUPONT EVE"],
      notes: [],
    })
  })

  it("leaves out the codes of the apprentices", () => {
    expect(
      read("APP 3 -DP-R9.01 - Stratégie log-TD-Grp2", ["E2"]),
    ).toMatchObject({
      title: "R9.01 - Stratégie log",
      groups: ["APP 3", "TD Grp2"],
      notes: [],
    })
  })

  it("leaves out a cut name that the title says better", () => {
    expect(
      read("Prise en charge Tr.Trauma", ["Prise en charge des troub-TD-Grp1"])
        .notes,
    ).toEqual([])
    expect(
      read("GBA3-RSE-TD2", ["GBA3-Responsabilité Socia-TD-Grp2"]).notes,
    ).toEqual(["Responsabilité Socia"])
  })
})
