import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univnantesReader } from "./univnantes-reader"

const start = new Date("2026-10-05T08:00:00Z")

const read = (title: string, description = "", location = "", hours = 2) =>
  univnantesReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start,
      end: new Date(start.getTime() + hours * 60 * 60 * 1000),
    }),
  )

describe("univnantesReader", () => {
  it("reads the new export", () => {
    expect(
      read(
        "XAB2CD040 - Solutions aqueuses",
        "DUPONT Marie ; LE GOFF Jean-Paul - 201 ; L1 Chimie - Groupe 2 - TP 3\n" +
          "Apporter une blouse",
        "sa TP Chimie-vidéo (Bât 5) ; Amphi 1 (Ireste) 350pl + Vp",
      ),
    ).toEqual({
      title: "Solutions aqueuses",
      location: "Salle TP Chimie (Bât 5), Amphi 1 (Ireste)",
      teachers: ["DUPONT Marie", "LE GOFF Jean-Paul"],
      type: EventType.TP,
      labels: [],
      groups: ["201", "L1 Chimie - Groupe 2"],
      canceled: undefined,
      notes: ["TP 3", "Apporter une blouse"],
    })
  })

  it("reads the old export", () => {
    expect(
      read(
        "Annulé - Introduction à R (XAB1CD270), DUPONT, Marie",
        [
          "Matière : Introduction à R (XAB1CD270)",
          "Personnel : DUPONT, Marie (Enseignant), MARTIN, Paul",
          "Groupe : M1 STAT, M1 INFO",
          "Salle : Amphi A",
        ].join("\n"),
        "Amphi A",
      ),
    ).toEqual({
      title: "Introduction à R",
      location: "Amphi A",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.CLASS,
      labels: [],
      groups: ["M1 STAT", "M1 INFO"],
      canceled: true,
      notes: [],
    })
  })

  it("names an event without a title with its first remark", () => {
    expect(
      read("", "DUPONT Marie - L2 A ; L2 B - Accueil par le BDE\nHall"),
    ).toMatchObject({
      title: "Accueil par le BDE",
      groups: ["L2 A", "L2 B"],
      notes: ["Hall"],
    })
    expect(read("", "- L2 A - M DUPONT")).toMatchObject({
      title: "",
      notes: ["M DUPONT"],
    })
  })

  it("does not take a remark for a group or a service for a teacher", () => {
    expect(
      read(
        "Méthodologie",
        "Tuteur Lettres - L1 - Groupe 3 - Calendrier d'interventions : 7 octobre ; 9 octobre",
      ),
    ).toMatchObject({
      teachers: [],
      groups: ["L1 - Groupe 3"],
      notes: ["Calendrier d'interventions : 7 octobre ; 9 octobre"],
    })
  })

  it.each([
    ["DS 2", []],
    ["Contrôle continu à distance sur Madoc", ["À distance"]],
    ["Galop d'essai 3h", []],
    ["tiers-temps", ["Tiers temps"]],
    ["CC de rattrapage", ["Rattrapage"]],
  ])("marks a class with the remark %s as an exam", (remark, labels) => {
    expect(read("Droit", `- L2 A - ${remark}`)).toMatchObject({
      type: EventType.EXAM,
      labels,
    })
  })

  it("marks a class of the group CC as an exam", () => {
    expect(read("Analyse", "- 201 ; CC ; 202 - 24-0-48-0")).toMatchObject({
      type: EventType.EXAM,
      groups: ["201", "202"],
      notes: [],
    })
  })

  it.each([
    "Contrôle continu pour les 2 groupes le 4 mars",
    "préparation examen",
    "Consultation des copies d'examen",
    "examens de santé obligatoires",
    "rattrapage du 03/11",
    "Présentation aux L3 CC",
    "bilan du QCM",
  ])("does not mark a class with the remark %s as an exam", (remark) => {
    expect(read("Contrôle de gestion", `- L2 A - ${remark}`).type).not.toBe(
      EventType.EXAM,
    )
  })

  it("does not mark a whole day closed for the exams as an exam", () => {
    expect(read("", "- L3 - EXAMENS", "", 14).type).not.toBe(EventType.EXAM)
    expect(read("", "- L3 - EXAMENS", "Amphi 1").type).toBe(EventType.EXAM)
  })

  it("reads the hours of the course only when they are all TD", () => {
    expect(read("Anglais", "- 201 - 0-0-16-0").type).toBe(EventType.TD)
    expect(read("Anglais", "- 201 - 16-0-0-0").type).toBeUndefined()
    expect(read("Anglais", "- 201 - 0-0-0-16").type).toBeUndefined()
    expect(read("Anglais", "- 201 - 24-0-16-0").type).toBeUndefined()
    expect(read("Anglais", "- 201 - Salle TD 4").type).toBeUndefined()
  })

  it.each([
    "Reporté à une date ultérieure",
    "TD 30103 annulé",
    "Pas de cours (message du 01/12)",
  ])("cancels a class with the remark %s", (remark) => {
    expect(read("Droit", `- L2 A - ${remark}`).canceled).toBe(true)
  })

  it.each(["Pas de cours le mardi 11 novembre", "pas de cours semaine 38"])(
    "does not cancel a class with the remark %s",
    (remark) => {
      expect(read("Droit", `- L2 A - ${remark}`)).toMatchObject({
        canceled: undefined,
        notes: [remark],
      })
    },
  )

  it("does not show the course as a group", () => {
    expect(
      read(
        "TD Droit des contrats et de la conso",
        "- TD 70062 Droit des contrats et de la consommation ; M1 Droit ; " +
          "Droit des contrats et de la consommation - DCC2 ; Anglais M1 - 70366",
      ),
    ).toMatchObject({
      title: "Droit des contrats et de la consommation",
      groups: ["TD 70062", "M1 Droit", "Anglais M1 - 70366"],
    })
  })

  it("puts what is not a group in the notes", () => {
    expect(
      read("", "DUPONT Marie - tutrice - L1 A ; L1 B - Anatomie"),
    ).toMatchObject({
      title: "Anatomie",
      groups: ["L1 A", "L1 B"],
      notes: ["Tutorat"],
    })
    expect(
      read("Algèbre", "- 201 ; Rattrapage suite à fermeture exceptionnelle"),
    ).toMatchObject({
      type: undefined,
      labels: ["Rattrapage"],
      groups: ["201"],
      notes: ["Rattrapage suite à fermeture exceptionnelle"],
    })
  })

  it("hides the notes of the planners", () => {
    expect(
      read(
        "Biochimie",
        "- 201 - faux conflit pour la salle TD\nEtudiants :\n40 étudiants\n" +
          "TD 15h - 7x2h + 1h\nK2SM030 - Biochimie - Responsable : M DUPONT\n" +
          "K2SM030 - Biochimie (UE K2SM030) - Lipides\nEtudiants : 1-22",
      ).notes,
    ).toEqual(["Lipides", "Etudiants : 1-22"])
  })

  it("does not name an event with its students", () => {
    expect(
      read("", "DUPONT Marie - L1 - Anne MARTIN / Paul DURAND"),
    ).toMatchObject({ title: "", notes: [] })
  })

  it("does not take a defence for an exam", () => {
    expect(read("Projet", "- M2 - Soutenances")).toMatchObject({
      type: undefined,
      labels: ["Soutenance"],
    })
  })

  it.each([
    ["TC-R2.13 Culture numérique 2", "Culture numérique 2"],
    ["Droit de la famille (RO) ; Droit de la famille", "Droit de la famille"],
    ["TD ANGLAIS", "ANGLAIS"],
    ["EC2:TP D'ODONTOLOGIE", "TP D'ODONTOLOGIE"],
    ["Mise en ¿uvre", "Mise en œuvre"],
    ["UE10 MEDICAMENTS - P1", "UE10 MEDICAMENTS - P1"],
    ["Mathématiques S6", "Mathématiques S6"],
  ])("reads the title %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it("reads a teacher whose name lost its apostrophe", () => {
    expect(
      read("Anglais", "D EXEMPLE Marie ; MARTIN Paul Dr - L1 A").teachers,
    ).toEqual(["D EXEMPLE Marie", "MARTIN Paul"])
  })

  it("drops the hours and the number of a group of law", () => {
    expect(
      read("Anglais", "- L1 A - TD 30099 - 15h\n20h TD - 70399").notes,
    ).toEqual([])
    expect(
      read("Anglais", "- L1 A - TD 30099 - 2ème partie", "sa TD 20-/Badge"),
    ).toMatchObject({ location: "Salle TD 20", notes: ["2ème partie"] })
  })
})
