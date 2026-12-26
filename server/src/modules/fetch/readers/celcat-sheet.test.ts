import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { celcatSheetReader } from "./celcat-sheet"

const read = (title: string, lines: string[] = [], location = "") =>
  celcatSheetReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("celcatSheetReader", () => {
  it("reads a sheet with the category in brackets", () => {
    expect(
      read(
        "[TD]; JR999 Anglais 1",
        [
          "Staff: DUPONT Marie; MARTIN Paul",
          "Group: M1 CHIMIE; M1 PHYSIQUE (M1ABCD/261)",
          "Department: UFR SCIENCES",
          "Event category: [TD]",
          "Module: JR999 Anglais 1",
          "Notes: GRP 2",
          "Apporter un ordinateur",
        ],
        "SALLE 12 - Salle de cours - 40 max; SALLE 13",
      ),
    ).toEqual({
      title: "Anglais 1",
      location: "SALLE 12, SALLE 13",
      teachers: ["DUPONT Marie", "MARTIN Paul"],
      type: EventType.TD,
      labels: [],
      groups: ["M1 CHIMIE", "M1 PHYSIQUE", "GRP 2"],
      canceled: false,
      notes: ["Apporter un ordinateur"],
    })
  })

  it("takes the room of the sheet when the event has none", () => {
    expect(
      read("TD", ["Event category: TD", "Module: Anglais", "Room: SALLE 12"]),
    ).toMatchObject({ title: "Anglais", location: "SALLE 12" })
  })

  it("reads a sheet without a title, a category or a module", () => {
    expect(read("", ["Event id: 12345", "Staff: DUPONT Marie"])).toMatchObject({
      title: "",
      teachers: ["DUPONT Marie"],
    })
  })

  it("names a class without a module by its note", () => {
    expect(
      read("CM", [
        "Event category: CM",
        "Staff: DUPONT Marie",
        "Notes: Histoire de la médecine",
      ]),
    ).toMatchObject({
      title: "Histoire de la médecine",
      type: EventType.CM,
      notes: [],
    })
  })

  it("does not name a class by a room, a group or a remark", () => {
    for (const note of ["Salle 12", "Groupe 3 et 4", "cours obligatoire"])
      expect(read("CM", ["Event category: CM", `Notes: ${note}`]).title).toBe(
        "CM",
      )
  })

  it("cancels a class that moves or that does not take place", () => {
    expect(
      read("TD", ["Event category: TD - Reporté", "Module: Chimie"]),
    ).toMatchObject({
      title: "Chimie",
      type: EventType.TD,
      canceled: true,
      notes: ["Reporté"],
    })
    expect(
      read("TD", ["Event category: TD - Annulé", "Module: Chimie"]),
    ).toMatchObject({ title: "Chimie", canceled: true })
  })

  it.each([["CC1"], ["Partiel"], ["Contrôle continu"], ["Examen terminal"]])(
    "reads the exam in the note %s",
    (note) => {
      expect(
        read("TD", ["Event category: TD", "Module: Chimie", `Notes: ${note}`]),
      ).toMatchObject({ title: "Chimie", type: EventType.EXAM, notes: [note] })
    },
  )

  it.each([
    ["Correction du partiel"],
    ["Révision examen"],
    ["Contrôle continu le 12/01"],
  ])("does not take the note %s for an exam", (note) => {
    expect(
      read("TD", ["Event category: TD", "Module: Chimie", `Notes: ${note}`])
        .type,
    ).toBe(EventType.TD)
  })

  it("does not take a defence for an exam", () => {
    expect(
      read("Soutenance", ["Event category: Soutenance", "Module: Projet"]),
    ).toMatchObject({ type: EventType.CLASS, labels: ["Soutenance"] })
  })

  it("reads an exam that names no course", () => {
    const sheet = ["Event category: Examen", "Notes: Selon calendrier officiel"]
    expect(read("Examen", sheet)).toMatchObject({
      title: "Examen",
      type: EventType.EXAM,
      notes: ["Selon calendrier officiel"],
    })
    expect(read("Oral", ["Event category: Oral"])).toMatchObject({
      type: EventType.EXAM,
      labels: ["Oral"],
    })
  })

  it("drops the notes that repeat the group, the room or the teacher", () => {
    expect(
      read(
        "[TD]; Chimie",
        [
          "Staff: DUPONT Marie",
          "Group: 2A CHIMIE TD1",
          "Event category: [TD]",
          "Module: Chimie",
          "Notes: TD 1 (2A CHIMIE)",
          "TD 2 CHIMIE",
          "Salle INFO B999",
          "Salle B998",
          "Intervenante : M. Dupont",
          "Marie Martin",
        ],
        "INFO_B999",
      ).notes,
    ).toEqual(["TD 2 CHIMIE", "Salle B998", "Marie Martin"])
  })

  it("drops what the planners write to each other", () => {
    expect(
      read("CM", [
        "Event category: CM",
        "Module: Chimie",
        "Notes: AMPHI 4 - NE PAS CHANGER",
        "NE PAS MODIFIER LA SALLE",
        "Copies, brouillons 64 étudiants",
        "Besoin d'un pc",
        "CM allant avec le TD 9999999 : même salle",
        "GRP Dhttps://celcat.example.com/web/icon/6/vaea.png",
      ]),
    ).toMatchObject({ notes: ["AMPHI 4"], groups: ["GRP D"] })
  })

  it("cleans the name of the course", () => {
    const title = (module: string) =>
      read("TD", ["Event category: TD", `Module: ${module}`]).title
    expect(title("AN9999 - Anglais")).toBe("Anglais")
    expect(title("NR999 électricité")).toBe("Électricité")
    expect(title("PH9999")).toBe("PH9999")
  })

  it("reads a mixed class and a remote class in the notes", () => {
    expect(
      read("CM", ["Event category: CM", "Module: Chimie", "Notes: CM/TD"]),
    ).toMatchObject({ type: EventType.CLASS, labels: ["CM-TD"], notes: [] })
    expect(
      read("CM", ["Event category: CM", "Module: Chimie", "Notes: En visio"]),
    ).toMatchObject({ type: EventType.CM, labels: ["À distance"], notes: [] })
  })

  it("mends the accents of the description with the title", () => {
    expect(
      read("[CM]; Génétique", [
        "Event category: [CM]",
        "Module: G\uFFFD\uFFFDn\uFFFD\uFFFDtique",
      ]).title,
    ).toBe("Génétique")
  })

  it("leaves another format as it is", () => {
    expect(read("Chimie", ["DUPONT Marie"])).toEqual({})
  })
})
