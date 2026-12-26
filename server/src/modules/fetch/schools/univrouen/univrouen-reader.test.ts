import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univrouenReader } from "./univrouen-reader"

const read = (
  title: string,
  lines: string[] = [],
  location = "",
  hours = 2,
) => {
  const start = new Date("2026-01-12T08:00:00Z")
  return univrouenReader(
    fetcherCalendarEventFactory.build({
      title,
      description: lines.join("\n"),
      location,
      start,
      end: new Date(start.getTime() + hours * 3_600_000),
    }),
  )
}

describe("univrouenReader", () => {
  it("reads the kind, the group, the code, the teacher and the room", () => {
    expect(
      read(
        "TD02 UE5 biologie des plantes",
        ["TD 2", "L2 SV-TD2", "DUPONT MARIE"],
        "A110 - Bât Exemple (30 places)",
      ),
    ).toEqual({
      title: "Biologie des plantes",
      location: "A110 - Bât Exemple",
      teachers: ["DUPONT MARIE"],
      type: EventType.TD,
      labels: [],
      groups: ["TD 2", "L2 SV-TD2"],
      canceled: false,
      notes: ["UE5"],
    })
  })

  it("never shows a group, a track or a course as a teacher", () => {
    const { teachers, groups } = read("CM Chimie", [
      "BISE B",
      "GC1AB",
      "RT1 CD",
      "BUT GEII ALT",
      "CULTURE NUMERIQUE",
      "VACATAIRE",
    ])
    expect(teachers).toEqual([])
    expect(groups).toEqual(["BISE B", "GC1AB", "RT1 CD", "BUT GEII ALT"])
  })

  it("reads the teachers in all the ways the school writes them", () => {
    expect(
      read("CM Chimie", ["DUPONT Marie", "DE LA TOUR PAUL", "Mme MARTIN"])
        .teachers,
    ).toEqual(["DUPONT Marie", "DE LA TOUR PAUL", "MARTIN"])
  })

  it("takes the teacher out of the title, not out of a sentence", () => {
    expect(read("TD Droit civil - Mme DUPONT")).toMatchObject({
      title: "Droit civil",
      teachers: ["Mme DUPONT"],
    })
    expect(read("Voies d'accès avec M. DUPONT")).toMatchObject({
      title: "Voies d'accès avec M. DUPONT",
      teachers: [],
    })
  })

  it("reads the graded tests as exams", () => {
    for (const title of [
      "CC2 Chimie",
      "TD Anglais CC",
      "Examen de biologie",
      "Contrôle continu Algèbre",
      "Rattrapage QCM TP Matériaux",
      "Examen Équations aux dérivées partielles",
      "TD Écologie (CC)",
      "Concours blancs Maths",
    ])
      expect(read(title).type).toEqual(EventType.EXAM)
  })

  it("does not read these classes as exams", () => {
    for (const title of [
      "CM Contrôle de gestion",
      "TD Correction CC2",
      "TD Révisions examen",
      "TP Examens cliniques",
      "TD Préparation oral",
      "Soutenances de stage",
      "Rattrapage Chimie",
      // The course "Culture & Communication 2" of one department.
      "TP CC2",
      "Distanciel TD-CD CC5",
    ])
      expect(read(title).type).not.toEqual(EventType.EXAM)
  })

  it("tells a test without a course from the days of the exams", () => {
    const type = (title: string, location: string, hours: number) =>
      read(title, [], location, hours).type
    expect(type("PH2 - EXAMENS Session 1", "Amphi 2", 10)).toEqual(
      EventType.CLASS,
    )
    expect(type("CCi n°2 - Semestre pair", "", 3)).toEqual(EventType.EXAM)
    expect(type("DS1", "Amphi 2", 2)).toEqual(EventType.EXAM)
    expect(type("Examen de biologie", "", 8)).toEqual(EventType.EXAM)
  })

  it("reads the groups written with the name of a course", () => {
    const groups = (title: string, ...lines: string[]) =>
      read(title, lines).groups
    expect(groups("TD Grammaire", "TD rouge")).toEqual(["TD rouge"])
    expect(groups("CM [SV] Génétique", "CM Section 2 SV", "L2 SV S4")).toEqual([
      "Section 2 SV",
      "L2 SV S4",
    ])
    expect(groups("CM Neurosciences", "TP N1 Neurosciences")).toEqual(["TP N1"])
    expect(groups("Remédiation", "TD15 LAS", "TD 16")).toEqual([
      "TD 16",
      "TD15 LAS",
    ])
    expect(groups("CM Génie", "Outils indus TDA")).toEqual(["TDA"])
  })

  it("shows a group once, and no kind or semester alone", () => {
    const groups = (title: string, ...lines: string[]) =>
      read(title, lines).groups
    expect(groups("UE 3 Physiologie ED", "Groupe ED1-TP1", "S3")).toEqual([
      "Groupe ED1-TP1",
    ])
    expect(groups("TDAD 05A Droit civil", "GR05 DIV A")).toEqual(["GR05 DIV A"])
    expect(groups("TD3 Droit civil", "GR3", "TD 3")).toEqual(["GR3"])
    expect(groups("CM Chimie", "Groupe A", "cohorte A")).toEqual(["Groupe A"])
    expect(groups("CC TD ETP", "ETP", "Master APAS")).toEqual(["Master APAS"])
  })

  it("reads a teacher at the end of the title or in small letters", () => {
    expect(read("TD Consolidation - DUPONT Marie")).toMatchObject({
      title: "Consolidation",
      teachers: ["DUPONT Marie"],
    })
    expect(
      read("TD Contrats spéciaux M. DUPONT Paul", ["DUPONT Paul"]).title,
    ).toEqual("Contrats spéciaux")
    expect(read("TD Anglais", ["Dupont Marie"]).teachers).toEqual([
      "Dupont Marie",
    ])
    expect(read("Soutenance", ["Dupont Marie"]).teachers).toEqual([])
    expect(read("TD Débat", ["Economie Publique"]).teachers).toEqual([])
  })

  it("keeps the full name of a course and drops the internal words", () => {
    expect(
      read("CM VE3", ["CM R3.03 - Vie de l'entreprise", "Ts_VH"]).notes,
    ).toEqual(["R3.03 - Vie de l'entreprise"])
  })

  it("keeps a title that would lose its meaning", () => {
    expect(read("TP de chimie").title).toEqual("TP de chimie")
    expect(read("TP C avancé").title).toEqual("C avancé")
    expect(read("UE5 - Réunion").title).toEqual("UE5 - Réunion")
    expect(read("CC2 Chimie TD3").title).toEqual("CC2 Chimie TD3")
  })

  it("removes the word of a cancelled class", () => {
    expect(read("ANNULE - CM Algèbre")).toMatchObject({
      title: "Algèbre",
      type: EventType.CM,
      canceled: true,
    })
  })

  it("marks a class at a distance, not a room with a camera", () => {
    expect(read("Distanciel CM Algèbre")).toMatchObject({
      title: "Algèbre",
      labels: ["À distance"],
    })
    expect(
      read("CM Algèbre", [], "Amphi 2 équipée visioconférence"),
    ).toMatchObject({ location: "Amphi 2", labels: [] })
  })

  it("reads the teacher after two slashes or by initials", () => {
    expect(read("TD3 Analyse financière // DUPONT Marie")).toMatchObject({
      title: "Analyse financière",
      teachers: ["DUPONT Marie"],
    })
    expect(read("CM Virologie - MD", ["DUPONT MARIE"]).title).toBe("Virologie")
    expect(read("CM Virologie - KL", ["DUPONT MARIE"]).title).toBe(
      "Virologie - KL",
    )
  })

  it("keeps the place of an online test, not half of it", () => {
    expect(read("CT Algèbre - En distanciel - Voir Universitice").title).toBe(
      "CT Algèbre - En distanciel - Voir Universitice",
    )
    expect(read("Algèbre COURS SUR UNIVERSITICE").title).toBe("Algèbre")
  })

  it("does not show the students of a room booked for a test", () => {
    const students = ["DUPONT MARIE", "MARTIN PAUL", "PETIT ANNE", "ROUX LEO"]
    expect(read("SC Tiers-temps Droit fiscal", students)).toMatchObject({
      teachers: [],
      notes: [],
    })
    expect(
      read("Résa CC Droit fiscal petit effectif", students).teachers,
    ).toEqual([])
    expect(read("TT CC1 Droit fiscal", students).teachers).toHaveLength(4)
  })

  it("cuts a length or a group, not the end of a name", () => {
    expect(read("TD Anglais en GRH").title).toBe("Anglais en GRH")
    expect(read("TRAITEMENT DES DONNEES CM 2h").title).toBe(
      "TRAITEMENT DES DONNEES",
    )
    expect(
      read("TDAD asynchrone 01 Culture numérique", ["Culture num GR01"]),
    ).toMatchObject({ title: "Culture numérique", groups: ["GR01"] })
    expect(read("TP Optique", ["PS3 Gr. 2 / B"]).groups).toEqual([
      "PS3 Gr. 2 / B",
    ])
  })
})
