import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { ecamReader } from "./ecam-reader"

const read = (title: string, description = "", location = "") =>
  ecamReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("ecamReader", () => {
  it("reads the course, the teacher, the group and the session", () => {
    expect(
      read(
        "Matériaux - TD Etudiants ISP-GIM3 CD - S15",
        [
          "Formateur(s):",
          "- DUPONT Marie prenom.nom@example.com",
          "",
          "Participants:",
          "- Etudiants ISP-GIM3 CD groupe@example.com",
          "-------",
          "",
          "📍 Localiser la salle: https://example.com",
        ].join("\n"),
        "LG202E,LG203E",
      ),
    ).toEqual({
      title: "Matériaux",
      location: "LG202E, LG203E",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["ISP-GIM3 CD"],
      notes: ["Séance 15"],
    })
  })

  it("reads a test and its own group", () => {
    expect(
      read(
        "Matériaux - DS Etudiants ISP-GIM3 groupe 2 - S1",
        "-------",
        "LG201E",
      ),
    ).toMatchObject({
      title: "Matériaux",
      type: EventType.EXAM,
      groups: ["ISP-GIM3 groupe 2"],
      notes: ["Séance 1"],
    })
  })

  it("keeps a course on control as a class", () => {
    expect(
      read(
        "Contrôle des Procédés - TPa Etudiants ISP-GIM4 EF- S1",
        [
          "Participants:",
          "- Etudiants ISP-GIM4 C groupe@example.com",
          "-------",
        ].join("\n"),
      ),
    ).toMatchObject({
      title: "Contrôle des Procédés",
      type: EventType.TP,
      groups: ["ISP-GIM4 C"],
      notes: ["ISP-GIM4 EF", "Séance 1"],
    })
  })

  it("keeps a title without a kind", () => {
    expect(read("Evaluation des enseignements - AEM3")).toMatchObject({
      title: "Evaluation des enseignements - AEM3",
      type: EventType.CLASS,
    })
  })

  it("does not take a defence for an exam", () => {
    expect(read("Stage - Soutenance Etudiants AEM3 - S1")).toMatchObject({
      title: "Stage",
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })

  it("does not repeat the course in the group", () => {
    const title =
      "Matériaux - DS Etudiants ISP-GIM3 DS groupe 1 - Matériaux - S1"
    expect(read(title)).toMatchObject({
      title: "Matériaux",
      type: EventType.EXAM,
      groups: ["ISP-GIM3 DS groupe 1"],
    })
  })

  it("reads the room that comes before the course", () => {
    expect(read("LF-101E - Matériaux - TP Etudiants AEM3 H")).toMatchObject({
      title: "Matériaux",
      location: "LF-101E",
    })
  })

  it.each([
    ["TD Etudiants ISP-GIM3 ABC", []],
    ["TD Etudiants ISP-GIM3", []],
    ["TD Tous les groupes", []],
    ["TP Etudiants ISP-GIM3 A - site du port", ["site du port"]],
  ])("does not repeat the group of %s", (end, notes) => {
    expect(
      read(`Matériaux - ${end}`, "Participants:\n- Etudiants ISP-GIM3 AB"),
    ).toMatchObject({ groups: ["ISP-GIM3 AB"], notes })
  })
})
