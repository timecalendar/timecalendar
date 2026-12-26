import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { belgiancollegesReader } from "./belgiancolleges-reader"

const read = (event: Partial<FetcherCalendarEvent>) =>
  belgiancollegesReader(
    fetcherCalendarEventFactory.build({
      uid: "11111111-2222-3333-4444-555555555555",
      description: "",
      location: "",
      ...event,
    }),
  )

describe("belgiancollegesReader", () => {
  it("reads Hyperplanning with the reader of every school that has it", () => {
    expect(
      read({
        uid: "COURS-1234-1-DUPONT-Index-Education",
        title: "Chimie - DUPONT Marie",
        description: "Matière : Chimie\nEnseignant : DUPONT Marie",
      }),
    ).toMatchObject({ title: "Chimie", teachers: ["DUPONT Marie"] })
  })

  it("moves the code of the unit, and hides the account of the planners", () => {
    expect(
      read({
        uid: "COURS-1234-1-Index-Education",
        description:
          "Matière : UE AB205 Réseaux 3\nEnseignants : DUPONT Marie, HOR Aire",
      }),
    ).toMatchObject({
      title: "Réseaux 3",
      teachers: ["DUPONT Marie"],
      notes: ["Code : AB205"],
    })
  })

  it("does not call a lecture any class typed Cours", () => {
    expect(
      read({
        uid: "COURS-1234-1-Index-Education",
        title: "Stage",
        description: "Matière : Stage\nType : Cours.",
      }).type,
    ).toBe(EventType.CLASS)
  })

  describe("Celcat", () => {
    it("reads the course, then its groups, then its teachers", () => {
      expect(
        read({
          title:
            "Anatomie 1 Th; Anatomie 1 TH; Q/R; ABCD1210-GA; ABCD1210-GB; DUPONT Marie; DE LA TOUR Jean-Paul",
          location: "Comodal; MO84 0.81",
          description: "Mo84 Kiné Q1\nthématique : la main\nIMP x 824 dont 43",
        }),
      ).toEqual({
        title: "Anatomie 1",
        location: "MO84 0.81",
        teachers: ["DUPONT Marie", "DE LA TOUR Jean-Paul"],
        type: EventType.CM,
        labels: [],
        groups: ["ABCD1210-GA", "ABCD1210-GB"],
        notes: ["Q/R", "Comodal", "thématique : la main"],
      })
    })

    it("does not take a course for a teacher", () => {
      const reading = read({
        title: "TH Promo Santé; ABCD1210-GA; DUPONT Marie; MART...",
      })
      expect(reading.title).toBe("Promo Santé")
      expect(reading.teachers).toEqual(["DUPONT Marie"])
    })

    it("reads the teacher of another school", () => {
      expect(
        read({ title: "Physiologie; 2APT; MARTIN P.(ABC); DUPONT Marie" })
          .teachers,
      ).toEqual(["MARTIN P.", "DUPONT Marie"])
    })

    it("reads an exam", () => {
      expect(
        read({
          title: "TH - Statistiques; Examen écrit Kiné; 1KIN; DUPONT Marie",
          description:
            "Mo84 Examen écrit Q1\nAuditoire (250 places) - Noms commençant par A -- D (246 étu)",
        }),
      ).toMatchObject({
        title: "Statistiques",
        type: EventType.EXAM,
        notes: ["Auditoire - Noms commençant par A -- D"],
      })
      expect(
        read({ title: "Voix; oral; 3LOG", description: "XL Examens" }),
      ).toMatchObject({ type: EventType.EXAM, labels: ["Oral"] })
    })

    it.each([
      ["Neurologie; Consultation de copies; 2LOG", "XL Examens"],
      ["Département KINE; KIN - Période des examens; 1KIN", ""],
      ["Voix; Séance préparation examen; 3LOG", "XL LOGO"],
      ["Exercices pratiques d'examen psychologique 3; 2APT", "XL PSYCHO"],
    ])("does not take %s for an exam", (title, description) => {
      expect(read({ title, description }).type).not.toBe(EventType.EXAM)
    })

    it("says what a tutoring session is about", () => {
      expect(read({ title: "Tutorat; Physique 2; 2KIN" }).title).toBe(
        "Tutorat - Physique 2",
      )
      expect(read({ title: "Tutorat; Tutorat Anat; 2KIN" }).title).toBe(
        "Tutorat Anat",
      )
    })

    it("labels a class without a room", () => {
      expect(
        read({ title: "Physique; 2KIN", location: "Dist Asynchrone" }),
      ).toMatchObject({ location: "Dist Asynchrone", labels: ["À distance"] })
    })
  })

  describe("the site of the university", () => {
    it("reads the course, the group and the teachers", () => {
      expect(
        read({
          title: "TP: Biologie générale-lu+je",
          location: "51 A | Salle B",
          description:
            "ABCD1202_1_gr5\n09h00 - 10h30\nDupont Marie & de la Tour Paul B.\nséance enregistrée",
        }),
      ).toEqual({
        title: "Biologie générale",
        location: "51 A, Salle B",
        teachers: ["Dupont Marie", "de la Tour Paul B."],
        type: EventType.TP,
        labels: [],
        groups: ["Groupe 5"],
        notes: ["séance enregistrée", "Code : ABCD1202_1_gr5"],
      })
    })

    it.each(["Assistant/Conseiller technique", "8 couloirs A0 à A7"])(
      "does not take %s for a teacher",
      (line) => {
        const description = `Natation\n13h00 - 14h00\n${line}`
        expect(read({ title: "Natation", description }).teachers).toEqual([])
      },
    )

    it("does not show the surname of the speaker of the day", () => {
      const notesOf = (line: string) =>
        read({
          title: "CM: Anatomie",
          description: `ABCD1202\n10h45 - 12h45\nDupont Marie\n${line}`,
        }).notes
      expect(notesOf("Martin/Durand")).toEqual(["Code : ABCD1202"])
      expect(notesOf("Salle des examens")).toEqual([
        "Salle des examens",
        "Code : ABCD1202",
      ])
    })

    it("reads the group of a tutorial and a cancelled class", () => {
      const description =
        "TD Chimie  C2\n15h45 - 17h45\nDupont Marie\ncours annulé"
      expect(read({ title: "TD Chimie  C2", description })).toEqual({
        title: "Chimie",
        location: "",
        teachers: ["Dupont Marie"],
        type: EventType.TD,
        labels: [],
        groups: ["C2"],
        canceled: true,
        notes: ["cours annulé"],
      })
    })
  })
})
