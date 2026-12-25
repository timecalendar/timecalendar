import { EventType } from "modules/fetch/models/event.model"
import { icamReader } from "modules/fetch/schools/icam/icam-reader"

const read = (...lines: string[]) =>
  icamReader({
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

describe("icamReader", () => {
  it("does not call a lecture any class typed Cours", () => {
    expect(read("Type : Cours", "Matière : A1.2.HUM.03 - Anglais")).toEqual(
      expect.objectContaining({ title: "Anglais", type: EventType.CLASS }),
    )
    expect(
      read("Type : Cours", "Matière : Projet", "Mémo : CM : Capteurs").type,
    ).toBe(EventType.CM)
  })

  it("removes the place in the programme", () => {
    const titleOf = (course: string) => read(`Matière : ${course}`).title

    expect(titleOf("MIS ECO - Mission écologie")).toBe("Mission écologie")
    expect(titleOf("I4.8 HUM - Ethique")).toBe("Ethique")
    expect(titleOf("LV - LV1/LV2")).toBe("Langue vivante - LV1/LV2")
    expect(read("Matière : STR-S7 - EC07-SNI-Autom")).toEqual(
      expect.objectContaining({ title: "Autom", notes: ["Code : EC07"] }),
    )
  })

  it("keeps the kind of the class, and drops the numbers of the skills", () => {
    const reading = read(
      "Type : AAP",
      "Matière : Matériaux",
      "Mémo : AA-MME-C01-CFA2-03 AA-MME-C01-CFA2-04 Citer les alliages",
    )

    expect(reading.notes).toEqual(["AAP", "Citer les alliages"])
  })

  it("takes the teacher out of the group, and the year out of the notes", () => {
    const reading = read(
      "Type : Cours",
      "Matière : I9.8 HUM - Ethique",
      "Enseignant : DUPONT",
      "TD : <GPS-A9> G2 Marie DUPONT",
      "Mémo : I9.8 HUM – Ethique",
    )
    expect(reading.title).toBe("Ethique")
    expect(reading.groups).toEqual(["GPS-A9 G2"])
    expect(reading.notes).not.toContain("I9.8 HUM – Ethique")
  })
})
