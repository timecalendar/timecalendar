import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { ulbReader } from "./ulb-reader"

const read = (
  school: string,
  title: string,
  description: string,
  location = "",
) =>
  ulbReader(
    fetcherCalendarEventFactory.build({
      uid: `1234567-${school}-0@timeedit.com`,
      title,
      description,
      location,
    }),
  )

describe("ulbReader", () => {
  describe("ULB", () => {
    const ULB = "1537855481"

    it("takes the course from the description and the rest from the title", () => {
      expect(
        read(
          ULB,
          "CHIMI1051, Info: Partie théorique, Théorie, B1-KINE, B-PHAR:3",
          "Chimie \nEnseignant: DUPONT Marie, Enseignant: Martin Paul\nID 1234567",
          "Salle: P.FORUM.C - Auditoire A, Salle: S.UB5.132",
        ),
      ).toEqual({
        title: "Chimie",
        location: "P.FORUM.C - Auditoire A, S.UB5.132",
        teachers: ["DUPONT Marie", "Martin Paul"],
        type: EventType.CM,
        labels: [],
        groups: ["B1-KINE", "B-PHAR:3"],
        notes: ["Partie théorique", "Code : CHIMI1051"],
      })
    })

    it("reads an oral exam", () => {
      const reading = read(ULB, "PHARJ302, Examen oral, -, B-PHAR:3", "Chimie")
      expect(reading.type).toBe(EventType.EXAM)
      expect(reading.labels).toEqual(["Oral"])
    })

    it("reads the room written as a remark", () => {
      expect(
        read(ULB, "PHARJ302, Examen oral", "Chimie\nInfo: local : L9.999A"),
      ).toMatchObject({ location: "L9.999A", notes: ["Code : PHARJ302"] })
    })

    it("does not take the visit of the papers for an exam", () => {
      const reading = read(ULB, "PHARJ302, Visite de copies", "Chimie")
      expect(reading.type).toBeUndefined()
      expect(reading.notes).toEqual(["Visite de copies", "Code : PHARJ302"])
    })

    it("reads a name without a label, but not a room or a remark", () => {
      const reading = read(
        ULB,
        "KINEI107, Exercices, B1-KIRE-10",
        "Education motrice\nDUPONT Marie\nBULLES C+D\nSALLE D ETUDE\nTP Biologie\nsalle de gym, niveau 1 : mr Martin : cours à 10h15",
      )
      expect(reading.teachers).toEqual(["DUPONT Marie", "M. Martin"])
      expect(reading.notes).toEqual([
        "BULLES C+D",
        "SALLE D ETUDE",
        "TP Biologie",
        "salle de gym, niveau 1 : mr Martin : cours à 10h15",
        "Code : KINEI107",
      ])
    })

    it("reads the second teacher, below the one with a label", () => {
      const after = (line: string) =>
        read(
          ULB,
          "CHIMI1051, Exercices, B1-KINE",
          `Chimie\nEnseignant: DUPONT Marie\n${line}`,
        ).teachers
      expect(after("Paul Martin")).toEqual(["DUPONT Marie", "Paul Martin"])
      expect(after("DURAND Zoé, Martin Paul")).toEqual([
        "DUPONT Marie",
        "DURAND Zoé",
        "Martin Paul",
      ])
      expect(after("Anatomie II")).toEqual(["DUPONT Marie"])
      expect(after("Anglais scientifique")).toEqual(["DUPONT Marie"])
    })

    it("reads a day off", () => {
      const reading = read(
        ULB,
        "Info: Lundi de Pentecôte",
        "24/05/2026 22:00 - 25/05/2026 22:00\nID 1879",
      )
      expect(reading.title).toBe("Lundi de Pentecôte")
      expect(reading.notes).toEqual([])
    })
  })

  describe("a business school", () => {
    const BUSINESS = "1729848895"

    it("takes the course from the location and the rooms from the text", () => {
      expect(
        read(
          BUSINESS,
          "Examen Surveillé, Amphitheatre (5.013) \nSalle de classe (8.106)",
          "ID 12345",
          "Droit des affaires",
        ),
      ).toEqual({
        title: "Droit des affaires",
        location: "Amphitheatre (5.013), Salle de classe (8.106)",
        type: EventType.EXAM,
        labels: [],
        notes: ["Examen Surveillé"],
      })
    })

    it("keeps the title of an event of the campus", () => {
      const reading = read(
        BUSINESS,
        "Examens de rattrapage 1er semestre",
        "Réunion\nID 12345",
        "Evènement Programme",
      )
      expect(reading.title).toBe("Examens de rattrapage 1er semestre")
      expect(reading.type).toBe(EventType.CLASS)
    })

    it("shortens the code of a section", () => {
      const reading = read(
        BUSINESS,
        "Section_3_2627_S2_ENS_ABC_B1_LAW_0002_F_B_1GEN_XYZ",
        "Cours, Salle de classe (5.001)\nID 12345",
        "Droit des sociétés",
      )
      expect(reading.title).toBe("Droit des sociétés")
      expect(reading.groups).toEqual(["Section 3"])
    })
  })

  it("reads the full name of a course in the brackets", () => {
    const reading = read(
      "1664364252",
      "Stratégie de communication : conception et, Mme DUPONT Marie, [C] Stratégie de communication : conception et suivi-1 | Groupe 01, Face à face pédagogique (FAFP)",
      "ID 12345",
    )
    expect(reading).toMatchObject({
      title: "Stratégie de communication : conception et suivi",
      teachers: ["Mme DUPONT Marie"],
      groups: ["Groupe 01"],
      notes: [],
    })
  })

  it("reads the labels of the schools abroad", () => {
    expect(
      read(
        "1887869261",
        "Fluid dynamics. 6ABC08, Lecture",
        "Docent: Jansen \nStudentset: GS: ABC \nView this schedule: https://cloud.timeedit.net/abc/web/1.html\nID 12345",
        "Atlas 1.822",
      ),
    ).toEqual({
      title: "Fluid dynamics",
      location: "Atlas 1.822",
      teachers: ["Jansen"],
      type: EventType.CM,
      groups: ["GS: ABC"],
      notes: ["Code : 6ABC08"],
    })
    expect(
      read(
        "-1179705713",
        "I001234A. Economics, Law and Management GR01, schriftelijke evaluatie",
        "ID 12345",
      ),
    ).toMatchObject({
      title: "Economics, Law and Management",
      type: EventType.EXAM,
      groups: ["GR01"],
      notes: ["schriftelijke evaluatie", "Code : I001234A"],
    })
  })

  it("reads the names that Ghent writes without a label", () => {
    expect(
      read(
        "-1179705713",
        "I001234A. Optics GR01, schriftelijke evaluatie",
        "Marie Dupont \nPaul Van Martin\nPresentations - each group 1,5h\nID 1",
      ),
    ).toMatchObject({
      teachers: ["Marie Dupont", "Paul Van Martin"],
      notes: [
        "schriftelijke evaluatie",
        "Presentations - each group 1,5h",
        "Code : I001234A",
      ],
    })
  })

  it("reads the long titles of a Swedish school", () => {
    expect(
      read(
        "123",
        "Exam, B999 Lärosal. House. Town, AB1234. Heat, Light, AB1234. Heat, Light, TABCD. Master Programme in Optics, Marie Dupont, Paul Martin",
        "ID 1",
      ),
    ).toMatchObject({
      title: "Heat",
      location: "B999 Lärosal - House",
      teachers: ["Marie Dupont", "Paul Martin"],
      type: EventType.EXAM,
      groups: ["Master Programme in Optics"],
    })
  })

  it("does not take a defence for an exam", () => {
    expect(
      read(
        "1729848895",
        "Soutenances, Salle de classe (6.003)",
        "ID 1",
        "Pack",
      ),
    ).toMatchObject({
      title: "Pack",
      type: EventType.CLASS,
      labels: ["Soutenance"],
      notes: ["Soutenances"],
    })
  })

  it("reads a written examination in the title", () => {
    expect(
      read(
        "1887869261",
        "Heat transfer. 6EMAC8, Written examination",
        "Lecturer: Dupont \nID 1",
      ),
    ).toMatchObject({ type: EventType.EXAM, notes: ["Code : 6EMAC8"] })
  })

  it("leaves an event of another software alone", () => {
    expect(
      ulbReader(fetcherCalendarEventFactory.build({ uid: "ADE123" })),
    ).toEqual({})
  })
})
