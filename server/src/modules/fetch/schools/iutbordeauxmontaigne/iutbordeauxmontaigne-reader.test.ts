import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { iutbordeauxmontaigneReader } from "./iutbordeauxmontaigne-reader"

const read = (title: string, lines: string[] = [], location = "346") =>
  iutbordeauxmontaigneReader(
    fetcherCalendarEventFactory.build({
      title,
      description: [...lines, "", "(Updated :14/10/2026 12:55)"].join("\n"),
      location,
    }),
  )

describe("iutbordeauxmontaigneReader", () => {
  it("reads the groups, the teacher and the rooms", () => {
    expect(
      read(
        "Politiques culturelles",
        ["BD 1A", "Edition 1A", "Master BD", "LE GOFF Jean-Paul"],
        "347,346",
      ),
    ).toEqual({
      title: "Politiques culturelles",
      location: "347, 346",
      teachers: ["LE GOFF Jean-Paul"],
      groups: ["BD 1A", "Edition 1A", "Master BD"],
      type: EventType.CLASS,
      labels: [],
      canceled: false,
      notes: [],
    })
  })

  it("does not take a group for a guest", () => {
    expect(read("Anglais - Groupe Bleu")).toMatchObject({
      title: "Anglais - Groupe Bleu",
      teachers: [],
    })
  })

  it.each([
    "Gestion MD",
    "Gestion MD 3h",
    "Gestion 4h MD",
    "Gestion DM 2h",
    "Gestion - MD",
    "Gestion MD 346-347",
    "Gestion en 320 MD",
    "Gestion Marie Dupont",
    "Gestion M. Dupont",
  ])("removes the teacher from the title %s", (title) => {
    expect(read(title, ["DUPONT Marie"]).title).toBe("Gestion")
  })

  it("does not take the initials of a teacher for a type", () => {
    expect(read("Écriture - Résumé - CM", ["MARTIN Claire"])).toMatchObject({
      title: "Écriture - Résumé",
      type: EventType.CLASS,
    })
    expect(read("Écriture - Atelier BD", ["MARTIN Claire"]).title).toBe(
      "Écriture - Atelier BD",
    )
  })

  it("reads the teacher that only the title names", () => {
    expect(read("Analyse d'image TD Marie Dupont")).toMatchObject({
      title: "Analyse d'image",
      teachers: ["Marie Dupont"],
      type: EventType.TD,
    })
    expect(read("Séminaire avec Paul MARTIN")).toMatchObject({
      title: "Séminaire avec Paul MARTIN",
      teachers: ["Paul MARTIN"],
    })
    expect(read("Chaine du livre - Les bibliothèques").teachers).toEqual([])
  })

  it("finds the room in a line or in the title", () => {
    expect(read("Gestion", ["Amphi 1", "BD 1A"], "").location).toBe("Amphi 1")
    expect(read("Gestion - amphi 2", [], "")).toMatchObject({
      title: "Gestion",
      location: "Amphi 2",
    })
    expect(read("Gestion", ["Amphi 1"]).notes).toEqual(["Amphi 1"])
  })

  it("reads an exam, and not a defence or an exam that is postponed", () => {
    expect(read("Gestion", ["partiel"])).toMatchObject({
      type: EventType.EXAM,
      notes: [],
    })
    expect(read("Gestion - DST avec MD", ["DUPONT Marie"])).toMatchObject({
      title: "Gestion - DST",
      type: EventType.EXAM,
    })
    expect(read("Gestion", ["Partiel reporté"]).type).toBe(EventType.CLASS)
    expect(read("Soutenances d'apprentissage")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("Projet d'édition").type).toBe(EventType.PROJECT)
  })

  it("reads a class that is not held, or held at a distance", () => {
    const remarks = ["Annulé - enseignant absent", "Cours à reporter - Blocage"]
    for (const remark of remarks)
      expect(read("Gestion", [remark])).toMatchObject({
        canceled: true,
        notes: [remark],
      })
    expect(read("Gestion", ["Cours en visio"])).toMatchObject({
      canceled: false,
      labels: ["À distance"],
    })
  })
})
