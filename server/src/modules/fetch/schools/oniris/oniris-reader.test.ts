import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { onirisReader } from "./oniris-reader"

const read = (title: string, lines: string[] = [], location = "") =>
  onirisReader(
    fetcherCalendarEventFactory.build({
      title,
      location,
      description: lines.join("\n"),
    }),
  )

const FOOTER = ["", "Event id: 111111, Register id: 11111122"]

describe("onirisReader", () => {
  it("reads the topic, the teachers and the groups by their order", () => {
    expect(
      read(
        "099 Santé des chevaux; TD",
        [
          "Les vaccins; Dupont Marie; Martin Jean-paul; VET2-classe 1; VET2-classe 2",
          ...FOOTER,
        ],
        "503_salle-Chan; 201_TP_ chimie _salle-Chan",
      ),
    ).toEqual({
      title: "Santé des chevaux",
      location: "Salle 503, Salle 201 (TP chimie) - Chantrerie",
      teachers: ["Dupont Marie", "Martin Jean-paul"],
      type: EventType.TD,
      labels: [],
      groups: ["VET2-classe 1", "VET2-classe 2"],
      canceled: false,
      notes: ["Les vaccins", "UE 099"],
    })
  })

  it.each([
    ["CM", "CM", []],
    ["TP", "TP", []],
    ["TP/TD", "CLASS", ["TD-TP"]],
    ["TD 1:2 promo", "TD", []],
    ["CM Zoom", "CM", ["À distance"]],
    ["e-learning", "CLASS", ["À distance"]],
    ["Travail personnel", "CLASS", ["En autonomie"]],
    ["Examen session 1 - VET2", "EXAM", []],
    ["Contr\uFFFD\uFFFDle intermédiaire/partiel", "EXAM", []],
    ["Auto-évaluation en ligne", "CLASS", []],
  ])("reads the kind %s", (kind, type, labels) => {
    expect(
      read(`099 Chimie; ${kind}`, ["Bilan; VET2", ...FOOTER]),
    ).toMatchObject({
      title: "Chimie",
      type: EventType[type as keyof typeof EventType],
      labels,
    })
  })

  it("does not take the subject of a class for an exam", () => {
    expect(
      read("EC99/12 - Contrôle des matériaux; TD", [
        "Contrôle de la dureté; Dupont Marie; IPA1",
        ...FOOTER,
      ]),
    ).toMatchObject({
      title: "Contrôle des matériaux",
      type: EventType.TD,
      notes: ["Contrôle de la dureté", "EC99/12"],
    })
  })

  it("names once a course that two years share", () => {
    expect(
      read("EC999 - Optique; EC99/41 - Optique; CM", [
        "CM1; Dupont Marie; ING1-S5; IPA1",
        ...FOOTER,
      ]),
    ).toMatchObject({ title: "Optique", notes: ["CM1", "EC999", "EC99/41"] })
  })

  it("only takes names, and only before the first group", () => {
    expect(
      read("099 Chimie; CM", [
        "Anatomie Générale; marie.dupont; Vacataire; 30 min; VET1",
        ...FOOTER,
      ]),
    ).toMatchObject({
      teachers: ["Marie Dupont"],
      notes: ["Anatomie Générale", "30 min", "UE 099"],
    })
    expect(
      read("099 Chimie; CM", ["Session 2; Dupont Marie", ...FOOTER]),
    ).toMatchObject({
      teachers: [],
      notes: ["Session 2", "Dupont Marie", "UE 099"],
    })
  })

  it("does not repeat a code or a session that the topic gives", () => {
    expect(
      read("EC991 - Optique; EC99/01 - Optique; Examen session 2", [
        "Session 2 EC991 et EC99-01; Dupont Marie",
        ...FOOTER,
      ]),
    ).toMatchObject({
      teachers: ["Dupont Marie"],
      type: EventType.EXAM,
      notes: ["Session 2 EC991 et EC99-01"],
    })
    expect(
      read("099 Chimie; Examen", ["UC 099 - Moodle; VET1", ...FOOTER]).notes,
    ).toEqual(["UC 099 - Moodle"])
  })

  it("names an event without a course by its topic or its kind", () => {
    expect(read("CM", ["Réunion; VET1", ...FOOTER])).toMatchObject({
      title: "Réunion",
      type: EventType.CM,
      notes: [],
    })
    expect(
      read("Alternance en entreprise", ["ALTERNANCE; IPA1", ...FOOTER]),
    ).toMatchObject({
      title: "Alternance en entreprise",
      type: EventType.CLASS,
      notes: ["ALTERNANCE"],
    })
  })

  it("cancels a class that moves", () => {
    expect(
      read("099 Chimie; TD reporté", ["TD3; VET1", ...FOOTER]),
    ).toMatchObject({
      title: "Chimie",
      canceled: true,
      notes: ["TD3", "TD reporté", "UE 099"],
    })
  })

  it("leaves another format as it is", () => {
    expect(read("Chimie; TD", ["Dupont Marie; VET1"])).toEqual({})
  })

  it("reads a teacher with a broken accent", () => {
    expect(
      read("099 Chimie; CM", [
        "Acides; Ren\uFFFD\uFFFD Dupont; VET1",
        ...FOOTER,
      ]),
    ).toMatchObject({
      teachers: ["Ren\uFFFD\uFFFD Dupont"],
      notes: ["Acides", "UE 099"],
    })
  })

  it("does not repeat the tags in the notes", () => {
    expect(
      read("099 Chimie; Examen session 1 - VET1", [
        "UE 099 Examen; Dupont Marie; VET1",
        ...FOOTER,
      ]),
    ).toMatchObject({ type: EventType.EXAM, notes: ["Session 1", "UE 099"] })
    expect(
      read("099 Chimie; e-learning", ["Acides; VET1", ...FOOTER]),
    ).toMatchObject({ labels: ["À distance"], notes: ["Acides", "UE 099"] })
  })
})
