import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { insalyonReader } from "./insalyon-reader"

const read = (title: string, description = "", location = "") =>
  insalyonReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("insalyonReader", () => {
  it("takes the course from the description when the title is a path", () => {
    expect(
      read(
        "GCU:3:S2::MAS-1:TD::3GCU3",
        [
          "[GCU-3-S2-EC-MAS-1:TD] Méthodes analytiques",
          "()",
          "",
          "GCU:3:S2::MAS-1:TD::3GCU3",
          "DUPONT Marie",
          "",
        ].join("\n"),
        "Salle 203",
      ),
    ).toEqual({
      title: "Méthodes analytiques",
      location: "Salle 203",
      teachers: ["DUPONT Marie"],
      type: EventType.TD,
      canceled: false,
      labels: [],
      groups: ["3GCU3"],
      notes: [],
    })
  })

  it("reads an exam in the remark", () => {
    expect(
      read(
        "GM:4:S1::RPP:CM::4GMI+4GMX #001",
        [
          "[GM-4-S1-EC-RPP:CM] Rhéologie",
          "(EXAMEN)",
          "",
          "GM:4:S1::RPP:CM::4GMI+4GMX",
          "MARTIN Paul",
          "",
        ].join("\n"),
      ),
    ).toMatchObject({
      title: "Rhéologie",
      type: EventType.EXAM,
      groups: ["4GMI+4GMX"],
      notes: ["EXAMEN"],
    })
  })

  it.each([
    ["GCU:3:S1::GEOL:TP::3GCU3a#roches", "GCU-3:TP", "Géologie", ["roches"]],
    ["GEN:5:S1::ELEC:TD::GEN-5-TD  - Réseau", "ELEC:TD", "Energie", ["Réseau"]],
    ["GEA:3:S1::TP:EDT::3GEA", "TP_XY1_VERRE:EDT", "Créneau TP", ["XY1 VERRE"]],
    ["GEA:4:S1::RT21:TD::4GEA", "RT21:TD", "RT21Réseaux", []],
    ["intervention", ":", "https://example.org/a", ["https://example.org/a"]],
  ])("keeps what %s says besides the course", (title, code, label, notes) => {
    const reading = read(title, `[${code}] ${label}\n()\n\n3GEA-1\n`)
    expect(reading.notes).toEqual(notes)
    expect(reading.title ?? title).toBe(
      label.replace(/^RT21|^http.*/, "") || title,
    )
  })

  it.each(["MA3_DS:TD", "DS_MA3:TD", "MA3_IE:TD"])(
    "reads a test in the code %s",
    (code) => {
      const reading = read("GEA:4:S1::MA3:TD::4GEA", `[${code}] Statistiques`)
      expect(reading.type).toBe(EventType.EXAM)
    },
  )

  it("does not take a defence for an exam", () => {
    expect(read("XY Soutenance Projet", "[IFA-4:TD] Données")).toMatchObject({
      type: EventType.TD,
      labels: ["Soutenance"],
    })
  })

  it("reads rare names and drops the lines of the planning office", () => {
    const lines = [
      "[GCU-3:EV] Mécanique",
      "(Férié)",
      "D ALBERVAL Marco",
      "DUPONT M'Hamed",
      "AI1",
      "Equipe FIMI-S1-MA",
      "CP-ARCHI-1-S1-CMP-TD",
      "IFA:4:S2::MDF:CM",
    ]
    expect(read("Mécanique", lines.join("\n"))).toMatchObject({
      teachers: ["D'ALBERVAL Marco", "DUPONT M'Hamed"],
      groups: ["AI1"],
      notes: ["Férié"],
      canceled: true,
    })
  })

  it("keeps a revision as a class", () => {
    expect(
      read(
        "Révisions examen",
        ["[GM-4-S1-EC-RPP:TD] Rhéologie", "()", "", "4GM-G1", ""].join("\n"),
      ),
    ).toMatchObject({ type: EventType.TD, groups: ["4GM-G1"] })
  })

  it("keeps a week of retakes as a class", () => {
    expect(
      read(
        "Session de rattrapage",
        ["[SCOL:EDT] Rattrapage", "()", "", ""].join("\n"),
      ),
    ).toMatchObject({ type: EventType.CLASS })
  })

  it("names the language of a group", () => {
    expect(
      read(
        "HU:L:S1::APP:TD::ANG-L08--01",
        [
          "[HU-L-S1-CMP:TD] Composition ANG",
          "()",
          "",
          "HU:L:S1::APP:TD::ANG-L08--01",
          "",
        ].join("\n"),
      ),
    ).toMatchObject({ title: "Anglais", type: EventType.TD })
  })

  it("does not show a long list of names, who are students", () => {
    expect(
      read(
        "Entretiens",
        [
          "[GM-4-S1:TD] Entretiens",
          "()",
          "",
          "DUPONT Marie",
          "MARTIN Paul",
          "DURAND Julie",
          "BERNARD Lucas",
          "PETIT Emma",
          "LEROY Hugo",
          "MOREAU Alice",
          "",
        ].join("\n"),
      ),
    ).toMatchObject({ teachers: [] })
  })

  it("leaves an event without a code as it is", () => {
    expect(read("Atelier Théâtre", "Salle C4")).toEqual({})
  })

  it("reads what the slot is for in its code", () => {
    const reading = read(
      "GEA:4:S1::REUNION:EDT::4GEA #001",
      "[Travail_Projet:EDT] Créneau REUNION\n()\n\nGEA:4:S1::REUNION:EDT::4GEA",
    )
    expect(reading.title).toBe("Créneau REUNION")
    expect(reading.notes).toEqual(["Travail Projet"])
  })

  it("leaves out the signature of a remark", () => {
    const reading = read(
      "GM:3:S0::INFO:EDT::3GMX #001",
      "[GM-3-S0~INFO:EDT] Créneau INFO\n(Réunion mobilité, DUPONT MAR.)\n\nDUPONT Marie",
    )
    expect(reading.notes).toEqual(["Réunion mobilité"])
    expect(reading.teachers).toEqual(["DUPONT Marie"])
  })

  it.each([
    ["Composition FLE-SC--ING", "Français langue étrangère", []],
    ["Composition APP--ANG-3ZZZ", "Anglais", []],
    ["Mathématiques S1 AB1+CD1+EF1", "Mathématiques S1", ["AB1+CD1+EF1"]],
  ])("reads the name %s", (label, title, groups) => {
    const reading = read("HU:L:S1::ZZ:TD::ZZ #001", `[HU-L-S1:TD] ${label}\n()`)
    expect(reading.title).toBe(title)
    expect(reading.groups).toEqual(groups)
  })
})
