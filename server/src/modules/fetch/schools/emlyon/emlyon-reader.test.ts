import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { emlyonReader } from "./emlyon-reader"

const read = (title: string, description = "", location = "") =>
  emlyonReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("emlyonReader", () => {
  it("removes the seats and keeps the building", () => {
    expect(
      read(
        "Business development",
        "",
        "LY_C1-114_C (84) Batiment C,PA_2_11 (66) Diderot_niveau 2_2eme etage",
      ),
    ).toEqual({
      location: "C1-114 Batiment C, PA 2 11 Diderot 2eme etage",
      labels: [],
      notes: [],
    })
  })

  it("reads an online class, and shows no teacher", () => {
    expect(
      read(
        "Career guidance",
        "",
        "Virtual-Room DUPONT Marie Campus virtuel TEAMS_Virtual Room nominatives",
      ),
    ).toEqual({
      location: "En ligne (Teams)",
      labels: ["À distance"],
      notes: ["Virtual-Room DUPONT Marie"],
    })
  })

  it("keeps the room of a class that is also online", () => {
    expect(
      read(
        "Data analysis",
        "",
        "LY_D1-112_C (104) Batiment D,Virtual-Room DUPONT Marie Campus virtuel TEAMS",
      ),
    ).toMatchObject({
      location: "D1-112 Batiment D",
      labels: [],
      notes: ["Virtual-Room DUPONT Marie"],
    })
  })

  it("shows no place when the feed gives none", () => {
    expect(read("Forum")).toEqual({ location: "", labels: [], notes: [] })
  })

  it("cleans the name of a place that is not a classroom", () => {
    expect(
      read(
        "Pilates",
        "",
        'C_LY_"Le Gymnase"_9 rue Haute Lyon 9 Espaces sportifs',
      ).location,
    ).toBe("Le Gymnase, 9 rue Haute Lyon 9")
    expect(
      read("Yoga", "", "C_LY_Studio_12 rue Basse Lyon 7 Espaces sportifs")
        .location,
    ).toBe("Studio, 12 rue Basse Lyon 7")
    expect(
      read("Forum", "", "LY_Hall zone 1 | co-working - 150 max Autres espaces")
        .location,
    ).toBe("Hall zone 1, co-working")
    expect(
      read("Forum", "", "LY_Affectation en cours / Pending_C").location,
    ).toBe("")
  })
})
