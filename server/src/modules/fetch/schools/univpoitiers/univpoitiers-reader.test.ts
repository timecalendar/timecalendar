import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univpoitiersReader } from "./univpoitiers-reader"

const read = (title: string, description = "", location = "") =>
  univpoitiersReader(
    fetcherCalendarEventFactory.build({
      title,
      description,
      location,
      start: new Date("2027-01-11T08:00:00Z"),
      end: new Date("2027-01-11T10:00:00Z"),
    }),
  )

describe("univpoitiersReader", () => {
  it("reads the whole event", () => {
    expect(
      read(
        "S4-UE1 Sociologie TD4",
        "\nApporter le livre\nL2 STAPS TD4\nDUPONT MARIE\nMARTIN PAUL HENRI\n(Updated :05/10/2026 00:21)",
        "*Salle A [B09],*Salle A [B09]",
      ),
    ).toEqual({
      title: "Sociologie",
      location: "Salle A [B09]",
      teachers: ["DUPONT MARIE", "MARTIN PAUL HENRI"],
      type: EventType.TD,
      labels: [],
      groups: ["L2 STAPS TD4"],
      notes: ["S4-UE1", "Apporter le livre"],
    })
  })

  it.each([
    "CALCULATRICE OBLIGATOIRE",
    "PC PERSO OBLIGATOIRE",
    "SYSTEMES TRADITIONNELS",
    "TC TD A",
    "M1 SV",
    "Marie Dupont",
  ])("does not take %s for a teacher", (line) => {
    expect(read("Chimie", line).teachers).toEqual([])
  })

  it.each([
    "CC2 Algèbre 1",
    "*CC1 ICM",
    "Chimie organique / CCR1",
    "Droit R3.02 DS",
    "S5 - ET-Mathématiques",
    "Examen de robotique",
    "UE5 Chimie - Evaluation - 2ème session",
    "Contrôle continu Statistiques",
  ])("reads %s as an exam and keeps its title", (title) => {
    const { type, title: name } = read(title)
    expect(type).toBe(EventType.EXAM)
    expect(name).toBe(title.replace("*", ""))
  })

  it.each([
    "Consultation copies CC2",
    "Correction CC Biologie",
    "TD3 Prépa CC Biologie",
    "Bases du contrôle de gestion",
    "Créneaux pouvant être utilisés pour les examens",
    "Examen clinique",
    "SAE 1.4 : Autonomie partielle",
    "Evaluation énergétique",
    "Expression orale",
    "Soutenances de stage",
    "Oraux projets S6",
    "Rattrapage Chimie",
  ])("does not take %s for an exam", (title) => {
    expect(read(title).type).not.toBe(EventType.EXAM)
  })

  it.each(["Rattrapage Chimie", "Soutenances de stage - session 2"])(
    "labels the catch-up of %s",
    (title) => {
      expect(read(title).labels).toContain("Rattrapage")
    },
  )

  it("does not take the banner of an exam day for an exam", () => {
    const reading = univpoitiersReader(
      fetcherCalendarEventFactory.build({
        title: "EXAMENS",
        start: new Date("2027-01-11T07:00:00Z"),
        end: new Date("2027-01-11T17:00:00Z"),
      }),
    )
    expect(reading.type).toBe(EventType.CLASS)
  })

  it.each([
    ["TD3", "TD3"],
    ["CM Ecologie BA", "Ecologie BA"],
    ["R2.04 - Mathématiques TDB DM", "Mathématiques"],
    ["Histoire moderne - GP3", "Histoire moderne"],
    ["Herborisation, préparation aux TP", "Herborisation, préparation aux TP"],
    ["Troubles du TDAH", "Troubles du TDAH"],
    ["SAE21_TP3", "SAE21"],
  ])("cleans the title %s", (title, expected) => {
    expect(read(title).title).toBe(expected)
  })

  it("keeps in the notes what tells two classes apart", () => {
    expect(read("Histoire moderne - GP3").notes).toEqual(["GP3"])
    expect(read("Histoire moderne - GP3", "L1 Histoire GP3").notes).toEqual([])
  })

  it("reads a lecture theatre as a lecture, but not for a group of TD", () => {
    const room = "*Amphi 250 [A01]"
    expect(read("Droit civil", "L1 Droit promo", room).type).toBe(EventType.CM)
    expect(read("Droit civil", "L3 Gestion", room).type).toBe(EventType.CLASS)
    expect(read("Droit civil", "L1 Droit TD2\nL1 Droit TD3", room).type).toBe(
      EventType.CLASS,
    )
  })

  it("labels a catch-up test and an online class", () => {
    expect(read("CCR1 Génétique 1/3 temps").labels).toEqual([
      "Rattrapage",
      "Tiers temps",
    ])
    expect(read("Anglais", "", "Cours à distance").labels).toEqual([
      "À distance",
    ])
  })

  it("reads a cancelled class", () => {
    expect(read("ANNULE - Anglais", "")).toMatchObject({
      title: "Anglais",
      canceled: true,
    })
    expect(read("Anglais", "Cours annulé")).toMatchObject({ canceled: true })
    expect(read("Annulation du mariage")).not.toHaveProperty("canceled")
  })

  it("reads a TD from its lone group, but not from half a group", () => {
    expect(read("Chimie", "L2SV-S3-TD9").type).toBe(EventType.TD)
    expect(read("Chimie", "L2SV-S3-TD9a").type).toBe(EventType.CLASS)
    expect(read("Chimie", "L2SV-S3-TD9", "Labo 2").type).toBe(EventType.CLASS)
    expect(read("Pré colle Droit civil 1/3 TPS").type).toBe(EventType.CLASS)
  })

  it("reads an exam from a line of the description", () => {
    expect(read("Langues", "BUT GMP S2\nEvaluation").type).toBe(EventType.EXAM)
    expect(read("Langues", "Evaluation énergétique").type).toBe(EventType.CLASS)
  })

  it("labels a defence, which is an exam only with the code of a test", () => {
    expect(read("Soutenances de stage")).toMatchObject({
      type: EventType.CLASS,
      labels: ["Soutenance"],
    })
    expect(read("Pharmaco CC1 Soutenances").type).toBe(EventType.EXAM)
  })

  it.each([
    [
      "PVA - CM",
      "S1-PVA [Pathogènes, virulence et antimicrobiens]",
      "Pathogènes, virulence et antimicrobiens (PVA)",
    ],
    [
      "CM MITBS",
      "S1-M1 BS-IdlS Méthodologies et Innovations Technologiques en Biologie-Santé",
      "Méthodologies et Innovations Technologiques en Biologie-Santé (MITBS)",
    ],
  ])("gives %s its full name", (title, description, expected) => {
    expect(read(title, description)).toMatchObject({
      title: expected,
      type: EventType.CM,
      groups: [],
      notes: [],
    })
  })

  it("keeps the title of a test and adds the full name to the notes", () => {
    expect(read("CC1 REG1", "S1-REG1 [Régulation des gènes 1]")).toMatchObject({
      title: "CC1 REG1",
      notes: ["Régulation des gènes 1 (REG1)"],
    })
  })

  it("takes the teacher and the initials out of the title and notes", () => {
    const description = "TDA - BUT GMP S1\nDUPONT MARIE"
    expect(read("R1.03 Algèbre TDA Dupont", description)).toMatchObject({
      title: "Algèbre",
      notes: ["R1.03"],
    })
    expect(read("R1.03 Algèbre TDA MDU", description).notes).toEqual(["R1.03"])
  })

  it.each([
    ["Etudiants Campus de Niort**", "Etudiants Campus de Niort"],
    ["etudiant(e)s_Campus de Poitiers", "Etudiants Campus de Poitiers"],
    ["PEES-MT", "PEES-MT"],
    ["S3 MT2E", "S3 MT2E"],
  ])("reads the group %s", (line, group) => {
    expect(read("Chimie", line)).toMatchObject({ groups: [group], notes: [] })
  })

  it("drops the bare code of a module", () => {
    expect(read("Chimie", "UE L3Bio-PAN-NP").notes).toEqual([])
  })

  it("does not show the student of a meeting", () => {
    expect(
      read("RFM M1 Etu 2026/2027", "DUPONT MARIE\nMARTIN PAUL\nPETIT ANNE")
        .teachers,
    ).toEqual([])
  })

  it.each([
    ["Dr Marie DUPONT", "Marie DUPONT"],
    ["DR DUPONT-MARTIN", "DUPONT-MARTIN"],
    ["Pr Martin -", "Martin"],
  ])("reads the guest %s as a teacher", (line, teacher) => {
    const { teachers, notes } = read("Neurologie", line)
    expect(teachers).toEqual([teacher])
    expect(notes).toEqual([])
  })

  it.each([
    "certification PIX",
    "EVALUATION Course d'orientation",
    "Evaluation  SAE2-1 Vente",
  ])("reads %s as an exam", (title) => {
    expect(read(title).type).toBe(EventType.EXAM)
  })

  it.each(["EVALUATION & PERFORMANCE", "S1 UE6 EC2 Certification PIX"])(
    "does not read the course %s as an exam",
    (title) => {
      expect(read(title).type).not.toBe(EventType.EXAM)
    },
  )

  it("says the number of the group only once", () => {
    expect(read("Histoire moderne - GP1", "L1 Histoire TD-1").notes).toEqual([])
    expect(read("Chimie Gr C", "L1-Ang-EO-C").notes).toEqual([])
    expect(read("Allemand TD1", "TP1 All").notes).toEqual(["TD1"])
    expect(read("Histoire moderne - GP1", "L1 Histoire").notes).toEqual(["GP1"])
  })
})
