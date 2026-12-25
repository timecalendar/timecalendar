import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { institutagrorennesangersReader } from "./institutagrorennesangers-reader"

const read = (title: string, description = "", location = "") =>
  institutagrorennesangersReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("institutagrorennesangersReader", () => {
  it("reads the category, the module, its group and the teachers", () => {
    expect(
      read(
        "TD ANGLAIS; RP_TD; Anglais LV1 - AAL-L2-ANGLAIS-G03",
        [
          "TD ANGLAIS - L2 ALIM",
          "RP_TD",
          "Anglais LV1 - AAL-L2-ANGLAIS-G03",
          "Salle D2",
          "DUPONT, Marie; MARTIN, Paul",
          "",
          "Event id: 1, Register id: 2",
        ].join("\n"),
        "Salle D2",
      ),
    ).toEqual({
      title: "Anglais LV1",
      location: "Salle D2",
      type: EventType.TD,
      labels: [],
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      groups: ["AAL-L2-ANGLAIS-G03"],
      notes: ["TD ANGLAIS - L2 ALIM"],
    })
  })

  it("reads an evaluation", () => {
    expect(
      read(
        "EC Biochimie - Evaluation",
        [
          "EC Biochimie - Evaluation",
          "RP_EVALUATION",
          "Biochimie - AAL-L1-BIOCHIMIE",
          "Salle D2",
        ].join("\n"),
        "Salle D2",
      ),
    ).toMatchObject({
      title: "Biochimie",
      type: EventType.EXAM,
      notes: [],
    })
  })

  it("reads personal work", () => {
    expect(
      read(
        "RP_ETUDE_DEMANDEE; Initiation SIG - HEP-L3A-INISIG",
        ["RP_ETUDE_DEMANDEE", "Initiation SIG - HEP-L3A-INISIG"].join("\n"),
      ),
    ).toMatchObject({ title: "Initiation SIG", labels: ["En autonomie"] })
  })

  it("names an event that only has a category", () => {
    expect(read("EDT_VACANCES", "EDT_VACANCES")).toMatchObject({
      title: "Vacances",
      type: EventType.CLASS,
    })
  })

  it.each([
    ["Examen blanc", "RP_TD", EventType.EXAM],
    ["TEST NIVEAU ANGLAIS - L1", "RP_TD", EventType.EXAM],
    ["Soutenances des projets", "RP_EVALUATION", EventType.CLASS],
    ["Correction examen", "RP_TD", EventType.TD],
  ])("reads the type of %s", (name, category, type) => {
    const lines = [name, category, "Biochimie - AAL-L1-BIOCHIMIE"]
    expect(read(name, lines.join("\n"))).toMatchObject({
      title: "Biochimie",
      type,
      notes: [name],
    })
  })

  it.each([
    ["Anglais - GR-L3-ANGLAIS NIVEAU-ORANGE", ["NIVEAU-ORANGE"]],
    ["Hydraulique - L3A Quart Promo-02", ["L3A Quart Promo-02"]],
    ["Territoire - TD Diagnostic Septième 01", ["Septième 01"]],
    [
      "Espagnol Semestre 7 - M1 Horti Espagnol 1-01",
      ["M1 Horti Espagnol 1-01"],
    ],
    ["Biochimie - Biochimie Quart Promo-A", ["Quart Promo-A"]],
    ["Optique - TD Gr21 EC Optique", ["Gr21"]],
    [
      "Formation Sciences Halieutique M1",
      ["Formation Sciences Halieutique M1"],
    ],
    ["Graphisme - PAY-M1-GRAPHISME1", []],
    ["Mathématiques - Mathématiques 2", []],
  ])("reads the group of %s", (module, groups) => {
    expect(read("RP_TD", `RP_TD\n${module}`).groups).toEqual(groups)
  })

  it("names a class of whole programmes with its first remark", () => {
    const lines = ["RP_TD", "Ingénieur Agronome - L3", "DUPONT, Marie"]
    expect(read("RP_TD", [...lines, "Fresque"].join("\n"))).toMatchObject({
      title: "Fresque",
      groups: ["Ingénieur Agronome - L3"],
      notes: [],
    })
    expect(read("RP_TD", lines.join("\n")).title).toBe("Travaux dirigés")
  })

  it("joins the names of one course", () => {
    const modules =
      "Sols : la matière - HEP-SOLS; Sols - La matière - HEP-SOL; Santé 1 Sols la matière - X-1"
    expect(read("RP_CM", `RP_CM\n${modules}`).title).toBe("Sols : la matière")
  })

  it("hides the student of a defence", () => {
    const name = "Stage M1 - Bilan carbone - Marie DUPONT"
    expect(
      read(name, `${name}\nRP_SOUTENANCE\nMASTER (LMD) BIOLOGIE`),
    ).toMatchObject({
      title: "Stage M1 - Bilan carbone",
      type: EventType.CLASS,
      labels: ["Soutenance"],
      notes: [],
    })
  })

  it("finds the characters that the description lost", () => {
    const { title, location, notes } = read(
      "RP_CM; Santé végétale - AAL-L2-SANTE",
      "RP_CM\nSanté vég\ufffd\ufffdtale - AAL-L2-SANTE\nSalle 2ème ann\ufffd\ufffde",
      "Salle 2ème année",
    )
    expect(title).toBe("Santé végétale")
    expect(location).toBe("Salle 2ème année")
    expect(notes).toEqual([])
  })

  it("reads the rooms that the location cuts", () => {
    const rooms = "Salle 1ère année; Salle 2ème année; Salle 3ème année"
    expect(
      read("RP_CM", `RP_CM\n${rooms}`, "Salle 1ère année; Salle 2ème..."),
    ).toMatchObject({ location: rooms, notes: [] })
  })

  it("keeps a visit, drops the code of the course and the booking mails", () => {
    const lines = [
      "EC SANTE - Evaluation",
      "RP_VISITE_OR",
      "Santé - AAL-L2-SANTE",
      "Prévoir des bottes",
      "Réservation Amphi - Bâtiment 1 ( 05-09-2025 13:30)",
      "Bonjour,",
    ]
    expect(read("", lines.join("\n")).notes).toEqual([
      "Visite",
      "Prévoir des bottes",
    ])
  })

  it("reads a teacher typed in full under a class without staff", () => {
    const course = "Écologie - APVV-M1-ECO"
    const lines = ["RP_CM", course, "Salle D2", "Marie Dupont"]
    expect(read("", lines.join("\n"), "Salle D2")).toMatchObject({
      teachers: ["Marie Dupont"],
      notes: [],
    })
    expect(
      read("", ["RP_CM", course, "Cours Cellule"].join("\n")),
    ).toMatchObject({ teachers: [], notes: ["Cours Cellule"] })
  })

  it.each(["EC RISQUE", "Notion de risq.", "EC Gestion"])(
    "drops the short name %s of the course",
    (name) => {
      const lines = [name, "RP_CM", "Notion de risques, gestion - AGR-M1-RISQ"]
      expect(read("", lines.join("\n")).notes).toEqual([])
    },
  )

  it("cuts the short name of the course before a remark", () => {
    const lines = [
      "EC SVA - En 1/6 de promo - Groupe 3",
      "RP_TD",
      "Sciences du végétal - AGR-L3-VEGETAL",
      "EC AGIT 5 - Table ronde",
    ]
    expect(read("", lines.join("\n")).notes).toEqual([
      "En 1/6 de promo - Groupe 3",
      "Table ronde",
    ])
  })

  it("reads the code of a class as a group", () => {
    const lines = [
      "RP_TD",
      "Espagnol - PAY-M1-ESPAGNOL",
      "DUPONT, Marie",
      "M1P",
    ]
    expect(read("", lines.join("\n"))).toMatchObject({
      groups: ["M1P"],
      notes: [],
    })
  })
})
