import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univperpignanReader } from "./univperpignan-reader"

const read = (title: string, description = "", location = "") =>
  univperpignanReader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

describe("univperpignanReader", () => {
  it("reads the full name of the course, the groups and the teachers", () => {
    expect(
      read(
        "Repro & Dvlpmt animal - TP2",
        [
          "L2 SV - Repro & Dvlpmt animal - Gr. TP2",
          "Repro & Dvlpmt animal - Gr. TP2",
          "DE LA TOUR Anne-Marie",
          "MARTIN Paul",
          "Reproduction et développement animal - ABCD1EF2",
          "Cours",
          "KANGOO",
          "Apporter une blouse",
        ].join("\n"),
        "A212 (cours : 38, HP),Salle F129",
      ),
    ).toEqual({
      title: "Reproduction et développement animal",
      location: "A212, Salle F129",
      teachers: ["DE LA TOUR Anne-Marie", "MARTIN Paul"],
      type: EventType.TP,
      labels: [],
      groups: ["L2 SV TP2"],
      notes: ["Apporter une blouse"],
    })
  })

  it("never shows a group or a remark as a teacher", () => {
    const description = [
      "LICENCE Histoire",
      "EXAMEN Anglais",
      "SORTIE Botanique",
      "Paul Martin",
    ].join("\n")
    expect(read("Botanique", description).teachers).toEqual([])
  })

  it("reads a first name that starts with an apostrophe", () => {
    expect(read("Botanique", "DUPONT N'Marie").teachers).toEqual([
      "DUPONT N'Marie",
    ])
  })

  it.each([
    ["Chinois - TD1 - N2 (1h30)", "Chinois", "Chinois - N2"],
    ["Anglais - ABCD1EF2 - TP3", "Anglais", "Anglais"],
    ["Droit fiscal - CM L3 Drt", "Droit fiscal CM", "Droit fiscal - L3 Drt"],
    ["TBD - TD1", "Tableaux de bord dynamiques", "TBD"],
    [
      "EXAMEN CC - Conn animale - TD1",
      "Connaissance",
      "EXAMEN CC - Conn animale",
    ],
    ["Yoga - EM TD1 / APAS TD2", "Yoga", "Yoga - EM TD1 / APAS TD2"],
    ["PIX - Groupe TD 1", "PIX", "PIX - Groupe TD 1"],
  ])("cleans the title %s", (title, course, name) => {
    expect(read(title, `${course} - ABCD1EF2`).title).toBe(name)
  })

  it("takes the first name of the teacher out of the title", () => {
    expect(read("Yoga - TD - Marie", "DUPONT Marie").title).toBe("Yoga")
    expect(read("Yoga - TD - Débutant", "DUPONT Marie").title).toBe(
      "Yoga - Débutant",
    )
  })

  it("keeps the full name in the notes when the title is not short for it", () => {
    expect(read("TBD - TP1", "Tableaux de bord - ABCD1EF2")).toMatchObject({
      groups: ["TP1"],
      notes: ["Tableaux de bord"],
    })
  })

  it.each([
    ["Biochimie - CC", "", EventType.EXAM],
    ["Droit fiscal - EXAM1", "", EventType.EXAM],
    ["Finance - TD2", "NE PAS CHANGER SALLE DEVOIR", EventType.EXAM],
    ["Finance - TD2", "NE PAS CHANGER SALLE", EventType.TD],
    ["Contrôle de gestion - TD2", "", EventType.TD],
    ["Structure des molécules - TEST MOODLE", "", EventType.EXAM],
    ["Biologie - Seconde chance", "", EventType.EXAM],
    ["RATTRAPAGE EVALS", "", EventType.EXAM],
    ["RATTRAPAGE compta", "", EventType.CLASS],
    ["Mathématiques - TD2 (Test positionnement)", "", EventType.TD],
    ["Interrogation BDD - TP1", "", EventType.TP],
    ["Distribution étiquettes examens", "", EventType.CLASS],
    ["Préparation Oral 2 - CM1", "", EventType.CM],
  ])("reads the type of %s (%s)", (title, description, type) => {
    expect(read(title, description).type).toBe(type)
  })

  it.each([
    ["Soutenance de stage", EventType.CLASS],
    ["Énergie solaire - Soutenances Projets", EventType.PROJECT],
    ["Soutenance orale - Relation média - TD1", EventType.TD],
  ])("does not take %s for an exam", (title, type) => {
    expect(read(title)).toMatchObject({ type, labels: ["Soutenance"] })
  })

  it("does not list a group twice in two spellings", () => {
    expect(read("Portfolio 1 - TD2", "TD 2 TC 1").groups).toEqual(["TD 2 TC 1"])
    expect(read("Droit TD - TD3", "Droit TD - Gr. TD3").groups).toEqual(["TD3"])
    expect(read("Forum", "L2 Droit\nL2 Droit AS").groups).toEqual([
      "L2 Droit",
      "L2 Droit AS",
    ])
  })

  it.each([
    ["CM TC3", "CM TC3"],
    ["Darwin LAS02", "Darwin LAS02"],
    ["GEA - BUT 1ère année", "GEA - BUT 1ère année"],
    ["TD alternance - MLT3", "TD alternance - MLT3"],
    ["Anglais L3PB- Gr. TD3", "L3PB TD3"],
    ["STA - L2 - LV Anglais - GR TDB -TD", "STA - L2 TDB"],
  ])("reads the group %s", (line, group) => {
    expect(read("Réunion", line)).toMatchObject({ groups: [group], notes: [] })
  })

  it("drops what the planners tell each other", () => {
    expect(read("Finance", "DS ne pas changer de salle").notes).toEqual(["DS"])
    expect(read("Finance", "NE PAS CHANGER SALLE DEVOIR").notes).toEqual([])
  })

  it("reads the visiting teacher", () => {
    expect(read("Géologie", "Intervenant : Marie DUPONT")).toMatchObject({
      teachers: ["DUPONT Marie"],
      notes: [],
    })
  })

  it.each([
    ["Athlétisme - TP L2 - Marie", "Athlétisme", "Athlétisme - L2"],
    ["Droit comm - TD3", "Droit commercial CM+TD", "Droit commercial"],
    ["Biologie@ - TD1", "Biologie@", "Biologie"],
    ["Intervention - TD1", "Intervention APAS (APAS)", "Intervention APAS"],
  ])("leaves no leftover in the title %s", (title, course, name) => {
    const lines = `DUPONT Marie\n${course} - ABCD1EF2`
    expect(read(title, lines).title).toBe(name)
  })

  it("tells an exam for the students with extra time from one for all", () => {
    expect(read("1/3 tps Droit budgétaire - EXAM1").labels).toEqual([
      "Tiers temps",
    ])
    expect(read("Génétique - EXAMEN CT2 - Tiers temps inclus").labels).toEqual(
      [],
    )
  })

  it("reads a remote class", () => {
    expect(read("Droit - CM", "", "En distanciel").labels).toEqual([
      "À distance",
    ])
  })

  it("reads two groups in one title", () => {
    expect(
      read("Anglais - TD1_TD2", "4ème année S8 - TD2\n4ème année S8 - TD1"),
    ).toMatchObject({
      title: "Anglais",
      groups: ["4ème année S8 - TD2", "4ème année S8 - TD1"],
    })
  })

  it("reads the groups that come to a meeting", () => {
    expect(
      read(
        "Certification - L3",
        "REUNION - L3 -- EM TD2\nREUNION - L2 - GR APAS\nREUNION - L3",
      ),
    ).toMatchObject({ groups: ["L3 EM TD2", "L2 APAS", "L3"], notes: [] })
  })

  it("removes the dash at the end of a group", () => {
    expect(
      read("Mécanique - CM", "L1 Physique - Mécanique - Gr. CM1 -").groups,
    ).toEqual(["L1 Physique CM1"])
  })

  it("does not repeat the course, but gives its full name", () => {
    const notes = (title: string, course: string) =>
      read(`EXAMEN - ${title}`, `${course} - ABCD1EF2`).notes
    expect(
      notes("Histoire droit des biens", "Histoire du droit des biens"),
    ).toEqual([])
    expect(
      notes("Droit admin général 1", "Droit administratif général 1"),
    ).toEqual(["Droit administratif général 1"])
    expect(notes("Droit pénal général 2", "Droit pénal général 1")).toEqual([
      "Droit pénal général 1",
    ])
  })

  it("reads no school as a teacher", () => {
    expect(read("Forum", "LEAP Bellevue\nMARTIN Paul").teachers).toEqual([
      "MARTIN Paul",
    ])
  })
})
