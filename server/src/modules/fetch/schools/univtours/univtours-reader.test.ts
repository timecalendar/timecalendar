import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univtoursReader } from "./univtours-reader"

const read = (
  title: string,
  lines: string[] = [],
  location = "",
  hours = 2,
) => {
  const start = new Date("2026-11-10T08:00:00Z")
  return univtoursReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      start,
      end: new Date(start.getTime() + hours * 3_600_000),
    }),
  )
}

describe("univtoursReader", () => {
  it("reads the course, the type, the teacher, the groups and the room", () => {
    expect(
      read(
        "EP4.2.2 Chimie de coordination TP - S4 SL2CHI (TP)",
        [
          "OK - Complexes de cobalt",
          "2-Version (003)",
          "L2 Chimie Gr 2a TP - S4",
          "DUPONT-MARTIN MARIE",
          "- XXXXX",
        ],
        "GR E1 0110,TA 110 ©,****",
      ),
    ).toEqual({
      title: "Chimie de coordination",
      location: "GR E1 0110, TA 110",
      teachers: ["DUPONT-MARTIN MARIE"],
      type: EventType.TP,
      labels: [],
      groups: ["L2 Chimie Gr 2a TP - S4"],
      notes: ["EP4.2.2", "Complexes de cobalt"],
    })
  })

  it("never shows a degree or a chapter in capitals as a teacher", () => {
    const { teachers, notes } = read("Droit de la famille", [
      "DROIT PRIVE FONDAMENTAL",
      "JURISTE DE DROIT PUBLIC",
      "TERRITOIRES ET URBANISME",
      "PHYSIOLOGIE THYROIDE",
      "AMPHI A",
      "LE GOFF ANNE",
    ])
    expect(teachers).toEqual(["LE GOFF ANNE"])
    expect(notes).toHaveLength(5)
  })

  it("drops the code and the initials of a teacher the description names", () => {
    expect(
      read("Langues - UE 1.5 - MD - TP - 2A", ["DUPONT MARIE", "Gr 2 TP A"]),
    ).toMatchObject({ title: "Langues", type: EventType.TP })
    expect(
      read("Expression - UE 6.5 - M. DUPONT - TD", ["DUPONT MARIE"]).title,
    ).toBe("Expression")
    expect(
      read("Analyse des pratiques - UE 1.5 - Natation - TD", ["DUPONT MARIE"])
        .title,
    ).toBe("Analyse des pratiques - Natation")
  })

  it("keeps in the notes a group that only the title names", () => {
    expect(read("TD G2 Synthèse organique", ["DUPONT MARIE"])).toMatchObject({
      title: "Synthèse organique",
      notes: ["Groupe 2"],
    })
    expect(read("R2.06 G2 Techniques quantitatives", ["G2"]).notes).toEqual([
      "R2.06",
    ])
  })

  it("takes the group out of the title, wherever it is written", () => {
    expect(read("EP2.3.4 Informatique G1 (TD)", ["Gp1 TD"])).toMatchObject({
      title: "Informatique",
      groups: ["Gp1 TD"],
      notes: ["EP2.3.4"],
    })
    expect(read("6.4.2 Veille bibliographique TD grp1").title).toBe(
      "Veille bibliographique",
    )
    expect(read("UE OFF 5.7 - Groupe 2 - Prise en charge (TD)").title).toBe(
      "Prise en charge",
    )
    expect(read("R2.12 G1B TD Espagnol du commerce", ["G1B"]).title).toBe(
      "Espagnol du commerce",
    )
    expect(read("COM2 - Expression orale - GB", ["Groupe B"]).title).toBe(
      "COM2 - Expression orale",
    )
    expect(read("Composites TD Ma MCS (03)").title).toBe("Composites (03)")
  })

  it("does not take the year for the group of the title", () => {
    expect(
      read("Ressources documentaires S1 LEA (TD)1", ["L1 LEA EDT 04"]).notes,
    ).toEqual(["Groupe 1"])
  })

  it("reads the groups of the networks department once", () => {
    expect(read("R314 Analyse TD CD", ["R&T2C", "R&T2D"])).toMatchObject({
      title: "Analyse",
      groups: ["R&T2C", "R&T2D"],
      notes: ["R314"],
    })
  })

  it("reads a teacher whose first name has small letters", () => {
    expect(
      read("Droit constitutionnel", ["DUPONT Marie", "MARTIN PAUL"]).teachers,
    ).toEqual(["DUPONT Marie", "MARTIN PAUL"])
  })

  it("drops the initials of a teacher who has a long name", () => {
    expect(
      read("R2.11 G3 Anglais du commerce (AM)", ["DUPONT DE MARTIN ANNE"])
        .title,
    ).toBe("Anglais du commerce")
  })

  it("keeps the number of a project, and a title that is only a kind", () => {
    expect(read("SAE1.01 CM Marketing")).toMatchObject({
      title: "SAE1.01 Marketing",
      type: EventType.CM,
    })
    expect(read("SAE1.03 Communication").type).toBe(EventType.PROJECT)
    expect(read("Projet - TD").title).toBe("Projet - TD")
  })

  it("reads the exams", () => {
    const exams: [string, string[]][] = [
      ["PARTIEL - Droit des contrats", []],
      ["Galop d'essai - Sociologie 2", []],
      ["EP4.3.1 Probabilités CC", []],
      ["L3 Littérature comparée ET", []],
      ["R1.01 Contrôle Fondamentaux du marketing", []],
      ["1/3 temps Contrôle Droit du travail", []],
      ["Evaluation Droit et éthique du travail - UE 3.2", []],
      ["Typologie 1", ["Examen terminal (RSE y compris)"]],
      ["Phonétique 2", ["Etu. N°20000000 - 1/3 tps, salle dédiée"]],
    ]
    const missed = exams.filter(
      ([title, lines]) => read(title, lines).type !== EventType.EXAM,
    )

    expect(missed).toEqual([])
    expect(
      exams.flatMap(([title, lines]) => read(title, lines).notes ?? []).join(),
    ).not.toContain("20000000")
  })

  it("does not read as exams what sounds like one", () => {
    const classes: [string, string[]][] = [
      ["R4.08 Contrôle de Gestion prise en compte de l'aléa TD", []],
      ["CM Contrôle Qualité", []],
      ["CM UE 5.7.3 Bilan, évaluation et intervention orthophonique (CM)", []],
      ["Evaluation des enseignements", []],
      ["Consultation des copies de partiel", []],
      ["Appel - Phonétique 1", ["Examen terminal (RSE y compris)"]],
      ["Conférences de méthode S1 (CM)", ["Correction du partiel"]],
      ["Mathématiques 2 (CM)", ["CC 17/02 - 8H"]],
      ["Appareil respiratoire", ["dyspnée, examen clinique"]],
      ["Rattrapage S2", []],
    ]

    expect(
      classes.filter(
        ([title, lines]) => read(title, lines).type === EventType.EXAM,
      ),
    ).toEqual([])
  })

  it("does not read a whole day of exams as one exam", () => {
    expect(read("Examens L2/L3", ["DFGSM2 - L2"], "", 10).type).toBe(
      EventType.CLASS,
    )
  })

  it("tags remote classes, defences and extra time", () => {
    expect(read("Physiologie TD", [], "TEAMS").labels).toEqual(["À distance"])
    expect(read("Révisions", ["!Cours en autonomie"])).toMatchObject({
      labels: ["En autonomie"],
      notes: [],
    })
    expect(read("PARTIEL (tiers temps) - Droit").labels).toEqual([
      "Tiers temps",
    ])
  })

  it("does not read a defence as an exam", () => {
    expect(read("Soutenances PRI")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("Soutenances - SAE S1")).toMatchObject({
      title: "Soutenances - SAE S1",
      type: EventType.PROJECT,
    })
    expect(read("SAE5.01 Projet digital (Jury AB CD)")).toMatchObject({
      type: EventType.PROJECT,
      labels: ["Soutenance"],
    })
  })

  it("removes the initials of the only teacher", () => {
    expect(read("UE6 Eaux potables MD", ["DUPONT MARIE"]).title).toBe(
      "Eaux potables",
    )
    expect(read("Eaux potables PMD", ["DUPONT PAUL-MARIE"]).title).toBe(
      "Eaux potables",
    )
    expect(read("Expression EPS", ["DUPONT MARIE"]).title).toBe(
      "Expression EPS",
    )
  })

  it("keeps a code whole and says its name once", () => {
    expect(read("R4Cyber10 Cryptographie").title).toBe(
      "R4Cyber10 Cryptographie",
    )
    expect(read("SAÉ4.Portfolio SAÉ Portfolio TP C").title).toBe(
      "SAÉ4.Portfolio",
    )
  })

  it("reads an exam after an underscore", () => {
    expect(read("Maths - Algèbre_Examen").type).toBe(EventType.EXAM)
  })

  it("reads these lines as groups, and an unnamed teacher as nothing", () => {
    expect(
      read("Droit", ["DSCG1 groupe A", "GRSS5PHQM-L3 CM - S5", "ATER LLL"]),
    ).toMatchObject({
      groups: ["DSCG1 groupe A", "GRSS5PHQM-L3 CM - S5"],
      teachers: [],
      notes: [],
    })
  })
})
