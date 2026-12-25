import { EventType } from "modules/fetch/models/event.model"
import { ipacReader } from "modules/fetch/schools/ipac/ipac-reader"

const read = (...lines: string[]) =>
  ipacReader({
    uid: "Cours-1-1-1-Index-Education",
    title: "Planning",
    location: "",
    description: lines.join("\n"),
    start: new Date("2030-01-07T08:00:00Z"),
    end: new Date("2030-01-07T10:00:00Z"),
    allDay: false,
    teachers: [],
    tags: [],
    type: EventType.CLASS,
    fields: {},
  })

describe("ipacReader", () => {
  it("does not call a lecture any class typed Cours", () => {
    expect(read("Matière : UE 12-Anglais", "Type : Cours").type).toBe(
      EventType.CLASS,
    )
  })

  it("keeps the name of the online platform", () => {
    expect(read("Matière : *Management", "Type : E-LEARNING - ACME")).toEqual(
      expect.objectContaining({
        title: "Management",
        labels: ["À distance"],
        notes: ["E-LEARNING - ACME"],
      }),
    )
    expect(
      read("Matière : *Anglais", "Type : E-LEARNING - GLOBAL EXAM").type,
    ).not.toBe(EventType.EXAM)
  })

  it("names the classes, not the code that joins them", () => {
    expect(
      read(
        "Matière : *Management",
        "Sections : MBA 1 QUALITE, MBA 1 PROJETS",
        "Regroupement : [ABC_DEF_M1_AA-BB]",
      ).groups,
    ).toEqual(["MBA 1 QUALITE", "MBA 1 PROJETS"])
  })

  it("names no followed student and no code of a language group", () => {
    const { groups, notes } = read(
      "Matière : *Oral du changement",
      "Regroupement : [ANY_MBW_M1_ANG_Marie3.1]",
      "Option : <MBA 1 RESSOURCES HUMAINES>Suivi Marie",
      "Mémo : 17 SALLES A PREVOIR",
    )
    expect(groups).toEqual(["MBA 1 RESSOURCES HUMAINES Suivi"])
    expect(notes).toEqual([])
  })
})
