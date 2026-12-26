import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univsmbReader } from "./univsmb-reader"

const read = (title: string, description = "", location = "", hours = 2) =>
  univsmbReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date(Date.UTC(2026, 9, 14, 6)),
      end: new Date(Date.UTC(2026, 9, 14, 6 + hours)),
    }),
  )

const describeClass = (name: string, kind: string, people: string[]) =>
  [
    `${name} (${kind})`,
    "",
    ...people,
    "",
    "",
    `${name} , A1AA00_000 , S1`,
  ].join("\n")

describe("univsmbReader", () => {
  it("reads the course, the type, the teacher and the groups", () => {
    expect(
      read(
        "PHYS104_MPC_TDB",
        describeClass("PHYS104 : Optique géométrique", "TD", [
          "PeiP1-B",
          "J EDT DUPONT Marie",
          "MARTIN PAUL",
        ]),
        "A-C111 (30pl.)",
      ),
    ).toEqual({
      title: "Optique géométrique",
      location: "A-C111",
      groups: ["PeiP1-B"],
      teachers: ["MARTIN PAUL"],
      type: EventType.TD,
      labels: [],
      notes: ["PHYS104_MPC_TDB"],
    })
  })

  it("never shows a group or an option as a teacher", () => {
    const { teachers, groups } = read(
      "INFO501",
      describeClass("Réseaux", "CM", [
        "LICENCE INFORMATIQUE",
        "HIS ARCHEO L3-GR 1",
        "Option Montagne",
        "Enseignant à définir",
      ]),
    )
    expect(teachers).toEqual([])
    expect(groups).toEqual([
      "LICENCE INFORMATIQUE",
      "HIS ARCHEO L3-GR 1",
      "Option Montagne",
    ])
  })

  it("needs a proof for a name without a surname in capitals", () => {
    const name = "Paul Martin"
    expect(
      read("INFO501", describeClass("Réseaux", "CM", [name])).teachers,
    ).toEqual([])
    expect(
      read("INFO501", describeClass("Réseaux", "CM", [`${name} (prov)`]))
        .teachers,
    ).toEqual([name])
  })

  it.each([
    ["INFO501_CC2", "CM", EventType.EXAM],
    ["INFO501 CT", "TD", EventType.EXAM],
    ["INFO501 Correction CT", "TD", EventType.TD],
    ["Préparation examen", "EXAMEN", EventType.CLASS],
    ["INFO501 (CC)", "TD", EventType.TD],
    ["MATH302C2_SPI", "", EventType.CM],
    // "TPB" is a group.
    ["Projet emballage TPB", "", EventType.CLASS],
    ["Soutenance de stage", "SOUTENANCE", EventType.CLASS],
    ["PROJ801 Soutenance", "TD", EventType.TD],
    ["Assister à un oral", "ORAUX", EventType.CLASS],
    ["CRPE BLANC - MATHS", "CONCOURS", EventType.EXAM],
    ["EXAMENS L2 - S4", "EXAMEN", EventType.EXAM],
  ])("reads the type of %s (%s)", (title, kind, type) => {
    expect(read(title, describeClass("Réseaux", kind, [])).type).toBe(type)
  })

  it("does not take a period of exams for one exam", () => {
    const typeOf = (hours: number) =>
      read(
        "EXAMENS L3 - Session 2",
        describeClass("Examens", "EXAMEN", []),
        "124 (36pl.)",
        hours,
      ).type
    expect(typeOf(10)).toBe(EventType.CLASS)
    expect(typeOf(3)).toBe(EventType.EXAM)
  })

  it("reads an exam that only the name of the course says", () => {
    const { type } = read("ECON201C2", describeClass("CI ECONOMIE", "CM", []))
    expect(type).toBe(EventType.EXAM)
  })

  it("reads two people on one line, and the one who replaces nobody", () => {
    expect(
      read(
        "INFO501",
        describeClass("Réseaux", "CM", ["LE GOFF PAUL de MARTIN MARIE"]),
      ).teachers,
    ).toEqual(["LE GOFF PAUL", "de MARTIN MARIE"])
    expect(
      read("INFO501", "(TP)\n\nB-Enseignant_X\n\nMarie DUPONT\n\n ,  , ")
        .teachers,
    ).toEqual(["Marie DUPONT"])
  })

  it("does not repeat a group, and hides the material", () => {
    expect(
      read(
        "GEST701D1_GT",
        describeClass("Management d'équipe TD M1 DAF", "TD", [
          "M1 DAF",
          "Kit d'évaluation",
        ]),
        "B-201 Salle TP Info.+15 PC-VP interactif (30pl.),504 (48pl.) - Interactive,VP,TP,Enceintes",
      ),
    ).toMatchObject({
      title: "Management d'équipe",
      groups: ["M1 DAF"],
      location: "B-201 Salle TP Info, 504",
    })
    expect(
      read(
        "RES301 - Démarche de création",
        describeClass("D?marche de cr?ation", "TD", []),
      ).notes,
    ).toEqual([])
  })

  it("keeps a title that says more than its code", () => {
    const { title, notes } = read(
      "INFO501_Sortie au musée",
      describeClass("Réseaux", "CM", []),
    )
    expect(title).toBeUndefined()
    expect(notes).toEqual(["Réseaux"])
  })

  it("removes the type around the name of the course", () => {
    const { title } = read(
      "ANCI503D1_HIS",
      describeClass("TD Histoire ancienne TD 1", "TD", []),
    )
    expect(title).toBe("Histoire ancienne")
  })

  it("reads the feed of the sports service", () => {
    expect(read("Escalade - Cours - Session n°12")).toEqual({
      title: "Escalade",
      notes: ["Séance n°12"],
    })
  })

  it("reads a teacher with the mark of a provisional class", () => {
    const people = ["D", "DUPONT MARIE prov", "Annecy sans boitier"]
    const reading = read("TD GRH", describeClass("Gestion", "TD", people))
    expect(reading.teachers).toEqual(["DUPONT MARIE"])
    expect(reading.groups).toEqual(["D"])
  })

  it.each([
    ["Partiel TP Energie S1", "Energie", "TP"],
    ["FINA601CC1_GTRANC", "Analyse financière CC1 - THE", "TD"],
  ])("sees an exam in %s", (title, name, kind) => {
    expect(read(title, describeClass(name, kind, [])).type).toBe(EventType.EXAM)
  })

  it("keeps the group of the name when no line says it", () => {
    const groupsOf = (name: string, line: string) =>
      read("ANGL101D2_GTRANA", describeClass(name, "TD", [line])).groups
    expect(groupsOf("Anglais - TD - G1 - A", "L1 g1")).toEqual([
      "L1 g1",
      "G1 - A",
    ])
    expect(groupsOf("Anglais TD - Groupe 1", "L1 GR 01")).toEqual(["L1 GR 01"])
  })

  it("does not repeat the name of the course after its code", () => {
    const coded = read(
      "DPUB501C1_DPUB Droit de la fonction publique CM",
      describeClass("Droit de la fonction publique CM", "CM", []),
    )
    expect(coded.title).toBe("Droit de la fonction publique")
    expect(coded.notes).toEqual(["DPUB501C1_DPUB"])
    const start =
      "Conférence : les multiples formes de santé, individu, santé publique, s"
    const long = read(`${start}ociale`, describeClass(start, "CM", []))
    expect(long.notes).toEqual([])
  })

  it("takes the type out of the middle of the name", () => {
    const name = "Management CM - stratégie et entrepreneuriat"
    expect(read("GEST702C1_GTRANA", describeClass(name, "CM", [])).title).toBe(
      "Management - stratégie et entrepreneuriat",
    )
  })
})
