import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { ucoReader } from "./uco-reader"

const read = (
  title: string,
  lines: string[] = ["L1 STAPS"],
  location = "",
  hours = 2,
) =>
  ucoReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      start: new Date("2026-10-05T06:00:00Z"),
      end: new Date(Date.UTC(2026, 9, 5, 6 + hours)),
    }),
  )

describe("ucoReader", () => {
  it("reads the type, the course and the groups of the title", () => {
    expect(
      read(
        "TD4 - Histoire du sport - L1 AAN2 - Bloc 5",
        ["L1 AAN2", "DUPONT Marie (F)", "PC + vidéoproj", "Prévoir un maillot"],
        "Salle_12,SP-Stade",
      ),
    ).toEqual({
      title: "Histoire du sport",
      location: "Salle 12, Stade",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      labels: [],
      groups: ["L1 AAN2"],
      canceled: false,
      notes: ["TD4", "Bloc 5", "Prévoir un maillot"],
    })
  })

  it.each([
    ["Droit civil - TD - GA", "Droit civil"],
    ["Biologie cellulaire - CM", "Biologie cellulaire"],
    ["(Cours annulé) Biologie", "Biologie"],
    ["Prévisionnel - Biologie", "Biologie"],
    // These end like a group and are not one.
    ["Anglais B2", "Anglais B2"],
    ["Histoire de la danse", "Histoire de la danse"],
  ])("shows %s as %s", (written, title) => {
    expect(read(written).title).toBe(title)
  })

  it("reads a cancelled class", () => {
    expect(read("(Cours annulé) Biologie").canceled).toBe(true)
    expect(read("Biologie").canceled).toBe(false)
  })

  it.each([
    "SALLE Informatique",
    "OPTION Montagne",
    "Bio_3",
    "Certificat Voltaire",
    "TP Musculation - L2",
  ])("does not show %s as a teacher", (line) => {
    expect(read("Biologie", ["L1 STAPS", line]).teachers).toEqual([])
  })

  it.each([
    ["Soutenance de stage", ["DUPONT Marie"], "Soutenance de stage", []],
    [
      "Dupond Marie - Oral final stage professionnel L3 EDS",
      ["DUPONT Marie", "MARTIN Paul"],
      "Oral final stage professionnel L3 EDS",
      ["MARTIN Paul"],
    ],
    [
      "Soutenance Mémoire M1 MS - DUPONT Marie",
      ["MARTIN Paul"],
      "Soutenance Mémoire M1 MS",
      ["MARTIN Paul"],
    ],
    [
      "Session de remplacement - Histoire",
      ["DUPONT Marie", "LEGRAND Lou"],
      "Session de remplacement - Histoire",
      [],
    ],
  ])("hides the student in %s", (title, lines, shown, notes) => {
    const reading = read(title, lines)
    expect([reading.title, reading.notes]).toEqual([shown, notes])
    expect(reading.teachers).toEqual([])
  })

  it("keeps the names of a meeting in the notes", () => {
    const names = ["DUPONT Marie", "MARTIN Paul"]
    expect(read("Réunion plénière", names).notes).toEqual(names)
  })

  it("reads the people that a company sends", () => {
    const { teachers, notes } = read("Danse", [
      "L1 A",
      "CLUB (DUPONT Marie/MARTIN Paul) (F)",
      "UP SPORT (F)",
      "M. LEGRAND",
    ])
    expect(teachers).toEqual(["DUPONT Marie", "MARTIN Paul", "M. LEGRAND"])
    expect(notes).toEqual(["CLUB", "UP SPORT"])
  })

  it("does not write the groups twice, nor the code of the course", () => {
    const lines = ["L3 EDS - G6", "L3 EDS - G8"]
    const twice = read("TD - Méthodologie - L3 EDS G6/8 - Bloc 9/10", lines)
    expect(twice.notes).toEqual(["Bloc 9/10"])
    const sport = read("TP Street Workout - L3 EDS - Bloc 9/10", ["L3 EDS"])
    expect([sport.title, sport.notes]).toEqual([
      "Street Workout",
      ["Bloc 9/10"],
    ])
    expect(read("LST4501 Automatisme").notes).toEqual([])
  })

  it.each([
    ["CT Physiologie", ["L1 STAPS"]],
    ["CC2 Anatomie", ["L1 STAPS"]],
    ["TP EVAL Trail", ["L1 STAPS"]],
    ["Anatomie", ["L1 STAPS", "Examen"]],
  ])("reads %s as an exam", (title, lines) => {
    expect(read(title, lines).type).toBe(EventType.EXAM)
  })

  it("removes a teacher from the end of the title, not another name", () => {
    const lines = ["L3 APAS", "DUPONT Marie", "FSCF"]
    expect(
      read("TD - Méthodologie - L3 APAS - M DUPONT - Bloc 2", lines),
    ).toMatchObject({
      title: "Méthodologie",
      teachers: ["DUPONT Marie"],
      notes: ["Bloc 2", "FSCF"],
    })
    expect(read("TD - Méthodologie - P DUPONT - Bloc 2", lines).title).toBe(
      "Méthodologie - P DUPONT",
    )
  })

  it("takes a whole day of exams for a period", () => {
    const title = "Evaluation - Bloc 8 - Semestre 1 - L1 ABCD"
    const slot = read(title, ["L1 A"], "Salle 1", 2)
    expect([slot.title, slot.type]).toEqual([title, EventType.EXAM])
    expect(read(title, ["L1 A"], "Salle 1", 10).type).toBe(EventType.CLASS)
    expect(read(title, ["L1 A"], "", 2).type).toBe(EventType.EXAM)
  })

  it.each([
    "Correction CC Anatomie",
    "Préparation à l'examen",
    "Examens - Semestre 2 - Session 1 - Ecrit",
    "Evaluation et pratique physique",
    "Rattrapage PSE",
    "CT - Soutenances Mission en entreprise",
    "L3 APAS 3 - Oral final de stage professionnel",
  ])("does not read %s as an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })
})
