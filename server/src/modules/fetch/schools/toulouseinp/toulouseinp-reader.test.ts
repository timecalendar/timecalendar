import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { toulouseinpReader } from "./toulouseinp-reader"

const read = (title: string, description: string[] = [], location = "") =>
  toulouseinpReader(
    fetcherCalendarEventFactory.build({
      title,
      description: description.join("\n"),
      location,
    }),
  )

describe("toulouseinpReader", () => {
  it("reads a title in segments", () => {
    expect(
      read(
        "N7EN10A - TD - 2SN-L12 - Automates",
        ["Salle info", "2SN-L12-S1 (22)", "Dupont Marie"],
        "C203 (32)",
      ),
    ).toEqual({
      title: "Automates",
      location: "C203",
      teachers: ["Dupont Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["2SN-L12-S1"],
      notes: ["Salle info"],
    })
  })

  it("reads a title that begins with the type", () => {
    expect(
      read(
        "TD-Séries entières 4/10",
        ["1A-SV", "DUPONT Marie", "1234567890123"],
        "1112 - 29 places",
      ),
    ).toEqual({
      title: "Séries entières",
      location: "1112",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["1A-SV"],
      notes: ["Séance 4/10"],
    })
  })

  it("drops what stands in the place of a teacher", () => {
    for (const placeholder of ["Virtuel SN", "Virtuel EEEA -1", "Virtuel 1A"])
      expect(
        read("N7EN10A - TD - Automates", [
          "2SN-L12-S1 (22)",
          "Dupont Marie",
          placeholder,
        ]),
      ).toMatchObject({ teachers: ["Dupont Marie"], notes: [] })
  })

  it("never shows a note, a group or a student as a teacher", () => {
    expect(
      read("N7EN10A - TD - Automates", ["Option Leadership", "2SN-L12-S1 (22)"])
        .teachers,
    ).toEqual([])
    expect(
      read("Visite", [
        "DUPONT Marie",
        "DUPONT Paul",
        "MARTIN Marie",
        "MARTIN Paul",
        "DURAND Alice",
      ]).teachers,
    ).toEqual([])
  })

  it("keeps a name under a free note in the notes", () => {
    expect(
      read("Bilan du semestre", [
        "2SN (120)",
        "Responsables du semestre",
        "Dupont Marie",
      ]),
    ).toMatchObject({
      teachers: [],
      notes: ["Responsables du semestre", "Dupont Marie"],
    })
  })

  it.each([
    ["N7EN10A - Examen - 2SN - Automates", EventType.EXAM],
    ["EX-Biologie", EventType.EXAM],
    ["Contrôle Maths 4", EventType.EXAM],
    ["N9EN13B - Examen - 3SN - Recherche d'information", EventType.EXAM],
    ["Contrôle de gestion", EventType.CLASS],
    ["Contrôle optimal", EventType.CLASS],
    ["Consultation des copies d'examen", EventType.CLASS],
    ["POUR INFO : Examens Session 2", EventType.CLASS],
    ["TP-Chimie", EventType.TP],
  ])("reads the type of %s", (title, type) => {
    expect(read(title).type).toBe(type)
  })

  it.each([
    "Travail personnel / Préparation Grand Oral",
    "POUR INFO : Examens Session 2",
    "TP de chimie",
    "Management du changement",
    "ASM BE",
  ])("keeps the title %s", (title) => {
    expect(read(title).title).toBe(title)
  })

  it("does not take the topic of a talk for a person", () => {
    expect(read("Conférence - Tutorat Énergie", ["2SN (120)"])).toMatchObject({
      title: "Conférence - Tutorat Énergie",
      teachers: [],
    })
  })

  it.each([
    ["1-a2-2 : Amphi 100", "Amphi 100 (1-a2-2)"],
    ["C203 (32),C204 (32)", "C203, C204"],
    ["Gymnase", "Gymnase"],
  ])("reads the room %s", (location, room) => {
    expect(read("TP-Chimie", [], location).location).toBe(room)
  })

  it("keeps the course after a type, presence and semester", () => {
    expect(read("N7EN10A - Projet Long(p)LMJV - S10")).toMatchObject({
      title: "Projet Long",
    })
    expect(read("Contrôle CM")).toMatchObject({
      title: "Contrôle",
      type: EventType.CM,
    })
    expect(read("CTD-Techno objet C++").title).toBe("Techno objet C++")
  })

  it("does not take a banner or a defence for an exam", () => {
    const banner = "Examens Session 2 Semestre 8"
    expect(read(banner)).toMatchObject({ title: banner, type: EventType.CLASS })
    expect(read(banner, [], "C203").type).toBe(EventType.EXAM)
    expect(read("Soutenances - Oral de projet")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("reads the test of a group", () => {
    expect(read("Ep 1ATC : Matériaux")).toMatchObject({
      title: "Matériaux",
      type: EventType.EXAM,
      groups: ["1ATC"],
    })
  })

  it("shows a BE as a note, never as a TD", () => {
    expect(read("N7EN10A - BE D - 2SN - Automates")).toMatchObject({
      title: "Automates",
      type: EventType.CLASS,
      notes: ["BE"],
    })
  })

  it("does not list the line of the course as a group", () => {
    expect(
      read("N6EM05B - TD - Bilans", [
        "N6EM05B4 () Exam 2",
        "1A-SV",
        "DUPONT Marie",
      ]),
    ).toMatchObject({ groups: ["1A-SV"], notes: [] })
  })

  it("reads a teacher introduced by a word, once", () => {
    expect(
      read("Visite", ["avec Mme Marie DUPONT", "DUPONT Marie"]).teachers,
    ).toEqual(["Marie DUPONT"])
    expect(read("Visite", ["Avec les délégués"])).toMatchObject({
      teachers: [],
      notes: ["Avec les délégués"],
    })
  })

  it("does not take a date for a number of classes", () => {
    expect(read("Forum du 22/10/24")).toMatchObject({
      title: "Forum du 22/10/24",
      notes: [],
    })
  })

  it("cuts the whole remark about extra time", () => {
    for (const remark of [
      "(+ Tiers temps)",
      "( +Tiers temps)",
      "(dont tiers temps)",
    ])
      expect(read(`N5AN03A - EXAMEN - Probabilités ${remark}`)).toMatchObject({
        title: "Probabilités",
        notes: ["Avec les étudiants en tiers temps"],
      })
  })

  it("keeps the two tests of one title", () => {
    const title = "N9EN08A - Exam - Cloud / N9EN04A Exam - Satellites"
    expect(read(title)).toMatchObject({ title, type: EventType.EXAM })
  })

  it("reads the type before the number of the group", () => {
    expect(read("Calcul numérique TD gr 7", ["1A IMAT gr 7"])).toMatchObject({
      title: "Calcul numérique",
      type: EventType.TD,
    })
  })

  it("keeps the code of a project without a name", () => {
    expect(read("N7EN03D - TP - 2SN-R1 - Projet", ["2SN-R1-S1"])).toMatchObject(
      {
        title: "Projet",
        notes: ["N7EN03D"],
      },
    )
  })
})
