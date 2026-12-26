import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univangersReader } from "modules/fetch/schools/univangers/univangers-reader"

const read = ({
  category = "TD",
  room = "",
  subject = "",
  group = "",
  staff = "",
  remarks = "",
  hours = 2,
}) =>
  univangersReader(
    fetcherCalendarEventFactory.build({
      title: `${category} - ${room} - ${subject} - ${group}`,
      location: room,
      start: new Date("2026-01-05T08:00:00Z"),
      end: new Date(Date.parse("2026-01-05T08:00:00Z") + hours * 3_600_000),
      description: `Catégorie : ${category}\nSalle : ${room}\nMatière : ${subject}\nGroupe : ${group}\nPersonnel : ${staff}\nRemarques : ${remarks}`,
    }),
  )

describe("univangersReader", () => {
  it("puts every line in its place", () => {
    expect(
      read({
        category: "CM",
        room: "DEG - Amphi Inca (350) - équipé projection, S 306 Info Esthua (28+1 postes), A314_LLSH",
        subject: "UE 31A : Microéconomie avancée",
        group: "L3 Sciences, technologies, L3 EG",
        staff: "DUPONT Marie, X-LLSH, LE GALL Jean-Paul (s), FP",
        remarks: "Apporter le cours de l?informatique",
      }),
    ).toEqual({
      title: "UE 31A : Microéconomie avancée",
      location: "DEG - Amphi Inca, S 306 Info Esthua, A314 LLSH",
      teachers: ["DUPONT Marie", "LE GALL Jean-Paul"],
      type: EventType.CM,
      labels: [],
      groups: ["L3 Sciences, technologies", "L3 EG"],
      canceled: false,
      notes: ["Apporter le cours de l'informatique"],
    })
  })

  it.each([
    ["TD annulé (abs)", EventType.TD, true, []],
    ["TD (récup)", EventType.TD, false, ["Séance de récupération"]],
    ["CM TD", EventType.CLASS, false, []],
    ["Contrôle continu", EventType.EXAM, false, ["Contrôle continu"]],
    ["Projets tutorés", EventType.PROJECT, false, ["Projets tutorés"]],
    ["Révisions", EventType.CLASS, false, ["Révisions"]],
    [
      "Consultation de copies",
      EventType.CLASS,
      false,
      ["Consultation de copies"],
    ],
    [
      "Interruption des cours",
      EventType.CLASS,
      false,
      ["Interruption des cours"],
    ],
  ])("reads the category %s", (category, type, canceled, notes) => {
    expect(read({ category, subject: "Anglais" })).toMatchObject({
      title: "Anglais",
      type,
      canceled,
      notes,
    })
  })

  it("does not look for a room for a class at a distance", () => {
    expect(
      read({
        category: "CM à distance",
        room: "sans salle_LLSH",
        subject: "Anglais",
      }),
    ).toMatchObject({ location: "", labels: ["À distance"], notes: [] })
    expect(read({ room: "sans salle_LLSH", subject: "Anglais" })).toMatchObject(
      { location: "", labels: [], notes: ["Pas de salle disponible"] },
    )
  })

  it.each([
    ["CC 1", EventType.EXAM],
    ["contrôle continu", EventType.EXAM],
    ["Examen de l'appareil locomoteur", EventType.TD],
    ["TD de révision pour le CC", EventType.TD],
  ])("reads the remark %s", (remarks, type) => {
    expect(read({ subject: "Anglais", remarks })).toMatchObject({
      type,
      notes: [remarks],
    })
  })

  it("is canceled when a remark says that this class is", () => {
    const isCanceled = (remarks: string) =>
      read({ subject: "Anglais", remarks }).canceled
    expect(isCanceled("ANNULÉ")).toBe(true)
    expect(isCanceled("Cours annulé, enseignant en déplacement")).toBe(true)
    expect(isCanceled("Cours de handball annulé")).toBe(false)
    expect(isCanceled("Les cours ne sont pas annulés")).toBe(false)
  })

  it.each([
    ["CM", "HGE - Anatomie 2", "HGE - Anatomie 2", []],
    ["Tutorat", "Chimie organique", "Tutorat : Chimie organique", []],
    ["Tutorat", "tutorat de maths", "tutorat de maths", ["Tutorat"]],
    ["TP", "TP Savoir-être - Groupe 4", "Savoir-être - Groupe 4", []],
    ["Tutorat", "DUPONT Marie", "Tutorat", ["DUPONT Marie"]],
    ["Réunion", "Présence obligatoire", "Réunion", ["Présence obligatoire"]],
    ["TD", "", "TD", []],
  ])(
    "finds a title without a subject: %s, %s",
    (category, remarks, title, notes) => {
      expect(read({ category, remarks })).toMatchObject({ title, notes })
    },
  )

  it("does not list the whole faculty on a holiday", () => {
    expect(
      read({ category: "Congés", room: "S 301 (52)", group: "L1, L2, L3" }),
    ).toMatchObject({ title: "Congés", location: "", groups: [] })
  })

  it("does not show the student that a remark names", () => {
    expect(
      read({
        category: "Examen",
        subject: "Droit",
        remarks: "Tiers temps : MARTIN Paul\nTiers temps jusqu'à 11h30",
      }).notes,
    ).toEqual(["Tiers temps jusqu'à 11h30"])
  })

  it.each([
    ["groupe 1 50 pl", ["groupe 1"]],
    ["(250pl)", []],
    ["PDS (45-50)", []],
    ["PDS s.4-8 et 10.13 et 15", []],
    ["PDS histoire des cultures", ["histoire des cultures"]],
    ["pas de salle s38-43 (150)", []],
    ["Besoin de 2 salles", []],
    ["faux conflit avec un autre cours", []],
    ["Effectif 29 - récup du 10/12", ["récup du 10/12"]],
    ["Récup du 21/09 - Effectif 22 - salle 9", ["Récup du 21/09 - salle 9"]],
    ["Groupe 1 _ Dble EDT", ["Groupe 1"]],
    ["Groupe 2 _ Bât J", ["Groupe 2 - Bât J"]],
    ["Merci de prévenir si besoin", ["Merci de prévenir si besoin"]],
  ])("drops what the planners write in %s", (remarks, notes) => {
    expect(read({ subject: "Anglais", remarks }).notes).toEqual(notes)
  })

  it("drops the star of a subject", () => {
    expect(read({ subject: "Robotique *" }).title).toBe("Robotique")
  })

  it.each([
    [{ room: "S 301", hours: 3 }, EventType.EXAM],
    [{ room: "S 301", hours: 10 }, EventType.CLASS],
    [{ room: "", hours: 3 }, EventType.EXAM],
    [{ subject: "Droit", hours: 8 }, EventType.EXAM],
    [{ subject: "Période d'examens - L1", room: "S 1" }, EventType.EXAM],
    [{ subject: "Période d'examens", room: "S 1", hours: 9 }, EventType.CLASS],
  ])("tells a test from a period of exams: %j", (event, type) => {
    expect(read({ category: "Examen", ...event }).type).toBe(type)
  })

  it("does not take a defence for a test", () => {
    expect(
      read({ category: "Soutenances", subject: "Stage", room: "S 301" }),
    ).toMatchObject({ type: EventType.CLASS, labels: ["Soutenance"] })
  })

  it("reads a person behind the name of the faculty", () => {
    expect(read({ staff: "ESTHUA - DUPONT Marie" }).teachers).toEqual([
      "DUPONT Marie",
    ])
    expect(read({ staff: "ESTHUA -  Pôle formation 12" })).toMatchObject({
      teachers: [],
      notes: ["ESTHUA - Pôle formation 12"],
    })
  })

  it("says once that the test is a continuous one", () => {
    const category = "Contrôle continu"
    const subject = "Virologie - P12"
    expect(read({ category, subject, remarks: "CC P12" }).notes).toEqual([
      category,
    ])
    expect(read({ category, subject, remarks: "CC P13" }).notes).toEqual([
      category,
      "CC P13",
    ])
  })

  it("leaves out the equipment of a meeting room", () => {
    expect(
      read({ room: "DEG - Salle 9 -  réunion - vision/video-proj" }).location,
    ).toBe("DEG - Salle 9")
  })
})
