import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { EventType } from "modules/fetch/models/event.model"
import { univbordeauxReader } from "./univbordeaux-reader"

const readSheet = (lines: string[], uid = "Cours-1-2-3-Index-Education") =>
  univbordeauxReader(
    fetcherCalendarEventFactory.build({
      uid,
      title: "CM Droit pénal - M. Dupont Paul - L2 Droit",
      location: "",
      description: lines.join("\n"),
    }),
  )

const read = (title: string, lines: string[] = [], location = "") =>
  univbordeauxReader(
    fetcherCalendarEventFactory.build({
      uid: "123456",
      title,
      location,
      description: lines.join("\n"),
    }),
  )

describe("univbordeauxReader", () => {
  describe("on Hyperplanning", () => {
    it("reads a class", () => {
      expect(
        readSheet([
          "Matière : CM Droit pénal",
          "Enseignants : M. Dupont Paul, Mme Martin A.",
          "Salle : Z9-999 (mixte info 32 postes)",
          "Promotions : L2 Droit-S2, 1TEST",
          "Type : CM",
        ]),
      ).toEqual({
        title: "Droit pénal",
        location: "Z9-999",
        teachers: ["Dupont Paul", "Martin A."],
        type: EventType.CM,
        labels: [],
        groups: ["L2 Droit-S2"],
        canceled: false,
        notes: [],
      })
    })

    it("does not take the other names of the course for groups", () => {
      expect(
        readSheet([
          "Matière : CM Droit pénal",
          "Options : &lt;Liste UE DSPEG&gt; CM Finance, UE Criminologie",
        ]).groups,
      ).toEqual(["Liste UE DSPEG"])
    })

    it("repairs a bracket and drops the words of the planner", () => {
      expect(
        readSheet([
          "Matière : TD Dt des biens (Cts usuels",
          "Promotions : L2 Droit-S2 NE PAS SUPPRIMER",
        ]),
      ).toMatchObject({
        title: "Dt des biens (Cts usuels)",
        groups: ["L2 Droit-S2"],
      })
      expect(
        readSheet(["Matière : Examen", "Mémo : IAE - M1 ABC - 9 étu - Résa AP"])
          .title,
      ).toBe("Examen - IAE - M1 ABC")
    })

    it("reads a cancelled class", () => {
      const lines = ["ANNULÉ : ", "Matière : TD Droit civil"]
      expect(readSheet(lines, "COURSANNULE-1-2-Index-Education")).toMatchObject(
        {
          title: "Droit civil",
          type: EventType.TD,
          canceled: true,
        },
      )
    })

    it.each([
      ["Type : EXAMEN BLANC", "Mémo : épreuve de 3h"],
      ["Type : Contrôle cont", ""],
      ["Mémo : 2026 EXAMEN", ""],
      ["Mémo : Concours blanc 3", ""],
    ])("sees an exam in %s", (...lines) => {
      expect(readSheet(["Matière : CM Droit pénal", ...lines])).toMatchObject({
        title: "Droit pénal",
        type: EventType.EXAM,
      })
    })
  })

  describe("on the other tool", () => {
    it("reads the group, the type and the number of a class", () => {
      expect(
        read(
          "UE 2 Economie du livre CM n°9 (M2 ZZDT, Master 2 ZZS)",
          ["UE 2 Economie du livre CM n°9"],
          "Salle C",
        ),
      ).toEqual({
        title: "UE 2 Economie du livre",
        location: "Salle C",
        teachers: [],
        type: EventType.CM,
        labels: [],
        groups: ["M2 ZZDT", "Master 2 ZZS"],
        canceled: false,
        notes: ["CM n°9"],
      })
    })

    it("keeps the brackets that are a part of the course", () => {
      expect(
        read("QUAL101 - Entretien (exemples) (QUAL101 - Gr. 1 (AR))"),
      ).toMatchObject({
        title: "QUAL101 - Entretien (exemples)",
        groups: ["QUAL101 - Gr. 1 (AR)"],
      })
    })

    it("does not take 'sans TD' for a type", () => {
      expect(read("Procédure civile sans TD")).toMatchObject({
        title: "Procédure civile sans TD",
        type: EventType.CLASS,
      })
    })

    it("reads a teacher, a cancelled class and a remote one", () => {
      expect(read("Cognition (Promo M1)", ["Avec Marie DUPONT"])).toMatchObject(
        { teachers: ["Marie DUPONT"], notes: [] },
      )
      expect(
        read("Laïcité (Promo M1)", ["TD annulé, enseignant absent"]).canceled,
      ).toBe(true)
      expect(
        read("Cognition (Promo M1)", ["distanciel asynchrone"]).labels,
      ).toEqual(["À distance"])
    })

    it.each([
      ["Examen CT M1 (M1 Sci. Comport.)", true],
      ["SHS102 - Contrôle Continu: Indicateurs (Promo M1)", true],
      ["Révisions examens - M1 (Promo M1)", false],
      ["Examens semestre 2 - soutenance mémoire (Promo M1)", false],
      ["Présentation du travail pour le contrôle continu (A)", false],
      ["Implémentation et évaluation d'une intervention (A)", false],
    ])("knows whether %s is an exam: %s", (title, isExam) => {
      expect(read(title).type === EventType.EXAM).toBe(isExam)
    })

    it("reads a room on two lines", () => {
      expect(
        read("Rentrée", [], "Batiment : Droit - Pessac\nSalle : Amphi 1")
          .location,
      ).toBe("Amphi 1 (Droit - Pessac)")
    })
  })
})
