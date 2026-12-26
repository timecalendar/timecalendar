import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univstrasbourgReader } from "./univstrasbourg-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univstrasbourgReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      start: new Date("2026-10-05T08:00:00Z"),
      end: new Date("2026-10-05T10:00:00Z"),
    }),
  )

describe("univstrasbourgReader", () => {
  it("reads the labelled export of the university application", () => {
    expect(
      read(
        "Optique ondulatoire - TD",
        [
          "Filières : L2 PHYSIQUE,TD3 S4",
          "Intervenants : Dupont Marie,intervenant non défini",
          "Matières : PY00AM12- TD Optique ondulatoire",
        ],
        "A 101 (ESP  -CAMPUS ESPLANADE, ATRIUM, SALLES);A 102 (ESP  -CAMPUS ESPLANADE, ATRIUM, SALLES)",
      ),
    ).toEqual({
      title: "Optique ondulatoire",
      location: "A 101, A 102 (ATRIUM, Esplanade)",
      teachers: ["Dupont Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["L2 PHYSIQUE", "TD3 S4"],
      canceled: false,
      notes: [],
    })
  })

  it("sorts the lines of the plain export, which have no label", () => {
    expect(
      read(
        "CM Droit des sociétés",
        [
          "Merci d'apporter un code",
          "M1 Droit des affaires",
          "Dupont Marie",
          "Le Goff Jean-Paul",
        ],
        "salle non définie",
      ),
    ).toEqual({
      title: "Droit des sociétés",
      location: "",
      teachers: ["Dupont Marie", "Le Goff Jean-Paul"],
      type: EventType.CM,
      labels: [],
      groups: ["M1 Droit des affaires"],
      canceled: false,
      notes: ["Merci d'apporter un code"],
    })
  })

  it("never shows a group, a course or a place as a teacher", () => {
    expect(
      read("Histoire Ancienne", [
        "Histoire Ancienne",
        "Classe Prépa",
        "Mention Philosophie",
        "Biologie Végétale",
        "Salle Pasteur",
      ]).teachers,
    ).toEqual([])
  })

  it("takes the name of the teacher out of the title only when known", () => {
    expect(read("Addictologie - CM - DUPONT", ["Dupont Marie"]).title).toBe(
      "Addictologie",
    )
    expect(read("Addictologie - CM - DUPONT").title).toBe(
      "Addictologie - CM - DUPONT",
    )
  })

  it("replaces a lesson number of medicine by its subject", () => {
    const { title, notes } = read("B17 - CM4", [
      "4PN12 : Physiologie de la plèvre",
      "Dupont Marie",
    ])
    expect(title).toBe("B17 - 4PN12 : Physiologie de la plèvre")
    expect(notes).toEqual([])
  })

  it.each([
    "CC2 Biologie cellulaire",
    "Français (CC)",
    "Algorithmique CONTROLE CONVOQUE",
    "Substitution - Chimie organique",
  ])("marks %s as an exam and keeps its title", (title) => {
    const reading = read(title)
    expect(reading.type).toBe(EventType.EXAM)
    expect(reading.title).toBe(title)
  })

  it.each([
    "Correction du CC1",
    "Contrôle de gestion",
    "Consultation des copies d'examen",
    "Pas d'examen journée",
    "Travail à temps partiel",
    "Chinois Groupe CC1",
  ])("does not mark %s as an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it("marks an exam that only a line of its own announces", () => {
    expect(read("Automatique", ["Contrôle", "Dupont Marie"]).type).toBe(
      EventType.EXAM,
    )
    expect(read("Automatique", ["Examen L1 groupe 2"]).type).not.toBe(
      EventType.EXAM,
    )
  })

  it("cancels a class only when the remark is about this day", () => {
    expect(read("Annulé - Chimie").canceled).toBe(true)
    expect(read("Annulé - Chimie").title).toBe("Chimie")
    expect(read("Chimie", ["Cours annulé"]).canceled).toBe(true)
    expect(read("Chimie", ["Annulé le 05/10"]).canceled).toBe(true)
    expect(read("Chimie", ["Cours du 12/10 annulé"]).canceled).toBe(false)
    expect(read("Chimie", ["Cours du 05/10/2026 annulé"]).canceled).toBe(true)
    expect(read("Chimie", ["Cours du 12/10/2026 annulé"]).canceled).toBe(false)
    expect(read("Chimie", ["Annulé le 05/10", "Filières : L1"]).canceled).toBe(
      true,
    )
  })

  it("does not guess the type of an integrated course", () => {
    expect(read("Mécanique quantique - CI")).toMatchObject({
      title: "Mécanique quantique",
      type: EventType.CLASS,
      labels: ["CM-TD"],
    })
  })

  it("does not mark a defence as an exam", () => {
    expect(read("Soutenances de stage")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("does not mark a moved class as an exam", () => {
    expect(read("Rattrapage Botanique")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Rattrapage"],
    })
  })

  it("sees an exam that names no course, with or without a room", () => {
    expect(read("Examens S5", [], "A 101").type).toBe(EventType.EXAM)
    expect(read("Examens S5").type).toBe(EventType.EXAM)
  })

  it("reads the type of the groups that exist once per type", () => {
    const typeWith = (group: string, title = "Droit des sociétés") =>
      read(title, [`Filières : ${group}`]).type
    expect(typeWith("CM AK L2 DROIT")).toBe(EventType.CM)
    expect(typeWith("TD-NOVA 1A")).toBe(EventType.TD)
    expect(typeWith("TP-NOVA 1A")).toBe(EventType.TP)
    expect(typeWith("TD3 S4")).toBe(EventType.CLASS)
    expect(typeWith("CM AK L2 DROIT", "Réunion de rentrée")).toBe(
      EventType.CLASS,
    )
    expect(typeWith("CM AK L2 DROIT", "Droit des sociétés (TD)")).toBe(
      EventType.CM,
    )
  })

  it("keeps the type in a title that needs it", () => {
    expect(read("TP avancés de chimie")).toMatchObject({
      title: "TP avancés de chimie",
      type: EventType.TP,
    })
  })

  it("moves the group at the end of a title to the groups", () => {
    expect(
      read("TP Mener un entretien Dupont G2", ["Dupont Marie"]),
    ).toMatchObject({
      title: "Mener un entretien",
      groups: ["Groupe 2"],
    })
  })

  it.each([
    ["TP Pratique du laboratoire_Grp.2", "Pratique du laboratoire"],
    ["TD Laboratoire G 02", "Laboratoire"],
    ["TD Allemand GPE 1 + GPE 2", "Allemand GPE 1 + GPE 2"],
    ["Semaine de TP", "Semaine de TP"],
    ["Communication TD2 et TD3", "Communication TD2 et TD3"],
  ])("reads the name of %s", (title, name) => {
    expect(read(title, ["Filières : TD 02"]).title).toBe(name)
  })

  it("drops the marks of the office", () => {
    expect(
      read("Dessin", [
        "Filières : *M2 EPS,.",
        "Intervenants : Dupont Marie,Porte Folio",
      ]),
    ).toMatchObject({ teachers: ["Dupont Marie"], groups: ["M2 EPS"] })
  })

  it("shows a repeated subject only for its group", () => {
    const withSubject = (subject: string, group = "L2 INFO") => {
      const { groups, notes } = read("Génie logiciel - CM", [
        `Filières : ${group}`,
        `Matières : ${subject}`,
      ])
      return { groups, notes }
    }
    expect(withSubject("GENIE LOGICIEL TP4A")).toEqual({
      groups: ["L2 INFO", "TP4A"],
      notes: [],
    })
    expect(withSubject("GENIE LOGICIEL TP4A", "TP4 A S3")).toEqual({
      groups: ["TP4 A S3"],
      notes: [],
    })
    expect(withSubject("Tests et preuves")).toEqual({
      groups: ["L2 INFO"],
      notes: ["Tests et preuves"],
    })
  })

  it("drops the skills, the semesters and the codes", () => {
    expect(
      read("Dessin", ["Exprimer R", "Multi-competences", "3. SEMESTRE 3"])
        .notes,
    ).toEqual([])
  })

  it("reads a remote class in a line of its own", () => {
    expect(read("Dessin", ["En distanciel"])).toMatchObject({
      labels: ["À distance"],
      notes: [],
    })
  })

  it("shows once a teacher written in the two orders", () => {
    expect(read("Dessin", ["Dupont Marie", "Marie Dupont"]).teachers).toEqual([
      "Marie Dupont",
    ])
  })
})
