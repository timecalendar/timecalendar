import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univtoulouse3Reader } from "modules/fetch/schools/univtoulouse3/univtoulouse3-reader"

const read = (title: string, description = "", location = "") =>
  univtoulouse3Reader(
    fetcherCalendarEventFactory.build({ title, description, location }),
  )

const ID = "\n\nEvent id: 1, Register id: 2"

describe("univtoulouse3Reader", () => {
  describe("faculty of sciences", () => {
    it("reads the modules, the people and the groups", () => {
      expect(
        read(
          "KABC1AD1 - Zoologie 1; Contrôle Continu",
          `DUPONT MARIE; MARTIN Paul; ABC1AD1D; M2 CHIMIE PARC VERTE${ID}`,
          "FSI / Amphi (U2); FSI / U6-316",
        ),
      ).toEqual({
        title: "Zoologie 1",
        location: "Amphi (U2), U6-316",
        teachers: ["DUPONT MARIE", "MARTIN Paul"],
        type: EventType.EXAM,
        labels: [],
        canceled: false,
        groups: ["ABC1AD1D", "M2 CHIMIE PARC VERTE"],
        notes: ["Contrôle Continu"],
      })
    })

    it.each([
      ["Cours", EventType.CM, [], false],
      ["Cours/TD", EventType.CLASS, ["CM-TD"], false],
      ["TD_LV", EventType.TD, [], false],
      ["TD en Distanciel", EventType.TD, ["À distance"], false],
      ["Annulation TP", EventType.TP, [], true],
      ["Interrogation Orale", EventType.EXAM, ["Oral"], false],
      ["Consultation de Copies", EventType.CLASS, [], false],
    ])("reads the category %s", (category, type, labels, canceled) => {
      expect(
        read(`KABC1AD1 - Mécanique; ${category}`, `ABC1AD1D${ID}`),
      ).toMatchObject({ title: "Mécanique", type, labels, canceled })
    })

    it("keeps the name of an event without a module", () => {
      expect(read("Réunion", `K9ZZPR9${ID}`)).toMatchObject({
        title: "Réunion",
        type: EventType.CLASS,
        groups: ["K9ZZPR9"],
        notes: [],
      })
    })
  })

  describe("institute of technology", () => {
    it("takes the type and the rooms out of the title", () => {
      expect(
        read(
          "TP; TP Production/Méthodes 2A; 322-XAO; Atelier",
          `Catégorie: TP\nTuteur: DUPONT Marie; Intervenant GEII 4\nGroupe: BUT2-G3; BUT2-G4\nSalle: 322-XAO; Atelier\nDescription: Salle inversée${ID}`,
          "322-XAO; Atelier",
        ),
      ).toEqual({
        title: "Production/Méthodes 2A",
        location: "322-XAO, Atelier",
        teachers: ["DUPONT Marie"],
        type: EventType.TP,
        labels: [],
        canceled: false,
        groups: ["BUT2-G3", "BUT2-G4"],
        notes: ["Salle inversée"],
      })
    })

    it("does not show the room or the word exam as a class", () => {
      expect(
        read("TP; GC24", `Catégorie: TP\nSalle: GC24${ID}`, "GC24").title,
      ).toBe("TP")
      expect(
        read(
          "Examen; Examen; Optique; B07",
          `Catégorie: Examen\nSalle: B07${ID}`,
        ),
      ).toMatchObject({ title: "Optique", type: EventType.EXAM })
    })

    it.each([
      ["GC-S1_BC2_R1.07_TTP1-CM", "R1.07 TTP1", []],
      ["GC-S1_TRA_R1.01_MTUOI_Info-TP", "R1.01 MTUOI Info", []],
      ["GC-S1_SAE1.02_BC2_AUTONOM_DOS-TP", "SAE1.02 DOS", ["En autonomie"]],
      ["SAé 1.3 Autonomie", "SAé 1.3", ["En autonomie"]],
      ["SAE1_2_Filtrage", "SAE1.2 Filtrage", []],
      ["S4_Vie de l'entreprise", "S4 Vie de l'entreprise", []],
    ])("cleans the name %s", (name, title, labels) => {
      expect(
        read(`TD; ${name}; B07`, `Catégorie: TD\nSalle: B07${ID}`),
      ).toMatchObject({ title, labels })
    })

    it("drops what the planners write", () => {
      expect(
        read(
          "TD; Optique; B07",
          `Catégorie: TD\nSalle: B07\nDescription: Problème disponibilité salles${ID}`,
        ).notes,
      ).toEqual([])
    })

    it("does not take management control for a test", () => {
      expect(
        read("CM; Contrôle de gestion; B07", `Catégorie: CM\nSalle: B07${ID}`),
      ).toMatchObject({ title: "Contrôle de gestion", type: EventType.CM })
    })

    it("tells work alone from a class", () => {
      expect(
        read(
          "travail libre; GC-S1_SAE1.02_PROJ-TP; GC AUTONOM",
          `Catégorie: travail libre\nTuteur: GC AUTONOM\nGroupe: GC1\nSalle: GC AUTONOM${ID}`,
        ),
      ).toMatchObject({
        title: "SAE1.02 PROJ",
        type: EventType.CLASS,
        labels: ["En autonomie"],
        teachers: [],
      })
    })
  })

  describe("older export of the institute", () => {
    it("puts the lost spaces back", () => {
      expect(
        read(
          "Examen - Role et organisation (ROM), TC1-PROMO",
          "Mati\uFFFDre : Role et organisation(ROM)\nPersonnel : DUPONTMarie, MARTIN Paul\nGroupe :TC1-PROMO\nSalle : 201\nRemarques : Tiers-temps",
        ),
      ).toEqual({
        title: "Role et organisation (ROM)",
        teachers: ["DUPONT Marie", "MARTIN Paul"],
        type: EventType.EXAM,
        labels: ["Tiers temps"],
        canceled: false,
        groups: ["TC1-PROMO"],
        notes: [],
      })
    })

    it.each([
      ["Contr\uFFFDle de gestion", "Contrôle de gestion"],
      ["Math\uFFFDmatiques financi\uFFFDres", "Mathématiques financières"],
      ["M\uFFFDthodes d'enqu\uFFFDtes", "Méthodes d'enquêtes"],
      ["Environnement \uFFFDconomique", "Environnement économique"],
      ["SA\uFFFD Sp\uFFFD\uFFFDcifique", "SAÉ Spécifique"],
    ])("puts the accents back in %s", (subject, title) => {
      expect(
        read(`TD - ${subject}, TC1`, `Mati\uFFFDre : ${subject}`).title,
      ).toBe(title)
    })

    it("does not trust the categories of meetings and holidays", () => {
      expect(
        read(
          "Reunion - GC-S1_ANG1-TD, GC1",
          "Mati\uFFFDre : GC-S1_ANG1-TD\nGroupe : GC1",
        ),
      ).toMatchObject({ title: "ANG1", type: EventType.TD, notes: ["Réunion"] })
      expect(
        read("Cong\uFFFDs -", "Remarques : Vacances de printemps"),
      ).toMatchObject({ title: "Congés", notes: ["Vacances de printemps"] })
    })
  })

  it.each([
    ["projet tutoré", "Projets", "Projets", []],
    ["Enseignement à Distance", "Cours Optique", "Optique", []],
    ["Atelier", "Cours Optique", "Optique", ["Atelier"]],
    ["Examen", "TP Optique", "TP Optique", []],
  ])("reads the category %s", (category, subject, title, notes) => {
    expect(
      read(`${category}; ${subject}`, `Catégorie: ${category}${ID}`),
    ).toMatchObject({ title, notes })
  })
})
