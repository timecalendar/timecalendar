import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { eniseReader } from "./enise-reader"

const read = (title: string, description = "", location = "") =>
  eniseReader(
    fetcherCalendarEventFactory.build({
      uid: "Cours-1234-5-GROUPE_1-Index-Education",
      title,
      description,
      location,
    }),
  )

describe("eniseReader", () => {
  it("removes the unit and the apprentices from the title", () => {
    expect(
      read(
        "EC Droit S7 (app) - DUPONT MARIE - 4GCA-Bois, 4GMA-TD1 - CM",
        [
          "Matière : EC Droit S7 (app)",
          "Enseignant : DUPONT MARIE",
          "TD : 4GCA-Bois, 4GMA-TD1",
          "Salle : 323",
          "Type : CM",
        ].join("\n"),
        "323",
      ),
    ).toEqual({
      title: "Droit S7",
      location: "323",
      teachers: ["DUPONT MARIE"],
      type: EventType.CM,
      labels: [],
      groups: ["4GCA-Bois", "4GMA-TD1"],
      canceled: false,
      notes: [],
    })
  })

  it("removes a bracket cut by the feed", () => {
    expect(
      read(
        "EC Projet transversal S6 ( - 3GCA-TP1 - TP",
        [
          "Matière : EC Projet transversal S6 (",
          "TD : 3GCA-TP1",
          "Type : TP",
        ].join("\n"),
      ),
    ).toMatchObject({ title: "Projet transversal S6", type: EventType.TP })
  })

  it("keeps a useful bracket", () => {
    expect(
      read(
        "Mathématiques (niveau 2) - 3GCA-TD1 - TD",
        [
          "Matière : Mathématiques (niveau 2)",
          "TD : 3GCA-TD1",
          "Type : TD",
        ].join("\n"),
      ),
    ).toMatchObject({ title: "Mathématiques (niveau 2)" })
  })
})
