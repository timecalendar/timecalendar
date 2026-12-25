import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { sorbonnenouvelleReader } from "./sorbonnenouvelle-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  sorbonnenouvelleReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("sorbonnenouvelleReader", () => {
  it("reads the code, the kind and the group of the title", () => {
    expect(
      read(
        "X1ABC16 TD 02 Linguistique générale",
        ["1767000000000", "X1ABC16 TD 02", "DUPONT Marie"],
        "Z201 (18 postes encastrés / 46 places) VP Fixe",
      ),
    ).toEqual({
      title: "Linguistique générale",
      location: "Z201",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      groups: ["TD 02"],
      notes: ["X1ABC16"],
    })
  })

  it.each([
    ["CM", "CM", "CM 01"],
    ["AT", "CLASS", "Atelier 01"],
    ["SM", "CLASS", "Séminaire 01"],
  ])("reads the kind %s", (letters, type, group) => {
    expect(read(`X1ABC16 ${letters} 01 Théâtre`)).toMatchObject({
      title: "Théâtre",
      type: EventType[type as keyof typeof EventType],
      groups: [group],
    })
  })

  it("puts back the apostrophes that the feed loses", () => {
    expect(read("X1ABC16 TD 01 Pratique de l enquête").title).toBe(
      "Pratique de l'enquête",
    )
  })

  it("removes the seats of each room, and keeps the rooms", () => {
    expect(
      read("X1ABC16 CM 01 Cinéma", [], "Z105 (60),Amphi Z001 (300)").location,
    ).toBe("Z105, Amphi Z001")
  })

  it("keeps a remark in the notes, not as a teacher", () => {
    expect(
      read("X1ABC16 CM 01 Cinéma", ["Cours en anglais", "MARTIN Paul"]),
    ).toMatchObject({
      teachers: ["MARTIN Paul"],
      notes: ["Cours en anglais", "X1ABC16"],
    })
  })

  it("leaves another title as it is", () => {
    expect(read("Journée portes ouvertes", ["DUPONT Marie"])).toEqual({})
  })
})
