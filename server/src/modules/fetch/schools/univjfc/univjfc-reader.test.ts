import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univjfcReader } from "./univjfc-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  univjfcReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("univjfcReader", () => {
  it("names a class by the first line when the title is a code", () => {
    expect(
      read("TD-ABC41-1 Groupe-01", [
        "Traduction (prose et poésie)",
        "TD-ABC41-1 Groupe-01",
        "DUPONT Marie",
      ]),
    ).toEqual({
      title: "Traduction (prose et poésie)",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["TD-ABC41-1 groupe 01"],
      notes: [],
    })
  })

  it("keeps the code when nothing else names the class", () => {
    expect(read("CM-ABC41", ["DUPONT Marie"])).toMatchObject({
      title: "CM-ABC41",
      type: EventType.CM,
      teachers: ["DUPONT Marie"],
    })
  })

  it.each([
    ["TD-ABC95 Projet de fin d'études", "Projet de fin d'études", "TD", []],
    ["ABC14 - Histoire", "Histoire", "CLASS", ["ABC14"]],
    ["Examen S1 Histoire", "Histoire", "EXAM", ["S1"]],
    ["Examen terminal Histoire", "Histoire", "EXAM", []],
    ["Examen S2 droit public", "Droit public", "EXAM", ["S2"]],
  ])("cleans the title %s", (title, expected, type, notes) => {
    expect(read(title)).toMatchObject({
      title: expected,
      type: EventType[type as keyof typeof EventType],
      notes,
    })
  })

  it.each([["Contrôle Continu"], ["QCM"], ["Ecrit 1h"]])(
    "reads the exam line %s, which is not the name of the course",
    (line) => {
      expect(read("CM-ABC41", [line, "Chimie organique"])).toMatchObject({
        title: "Chimie organique",
        type: EventType.EXAM,
        notes: [line],
      })
    },
  )

  it("does not repeat the code of the course when the group has it", () => {
    expect(read("ABC14 - Histoire", ["CM-ABC14"])).toMatchObject({
      groups: ["CM-ABC14"],
      notes: [],
    })
  })

  it.each([
    ["Mémoire - session 2 soutenances", []],
    ["ABC86 - Soutenance de stage", ["Examen session 2"]],
  ])("does not take the defence %s for an exam", (title, lines) => {
    expect(read(title, lines)).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
  })
})
