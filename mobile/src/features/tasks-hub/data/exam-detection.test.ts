import { timedEvent } from "@/test-support/tasks-hub-fixtures"

import { foldText, hasExamKeyword, isExamEvent } from "./exam-detection"

describe("foldText", () => {
  it("lower-cases and strips accents", () => {
    expect(foldText("Contrôle ÉVALUATION")).toBe("controle evaluation")
  })
})

describe("hasExamKeyword", () => {
  it.each([
    "Partiel BDD",
    "Examen final",
    "EXAMENS de rattrapage",
    "Final exam",
    "DS Physique",
    "ds2 Maths",
    "Contrôle continu",
    "CONTROLES",
    "Galop 3",
    "Évaluation orale",
    "Oral d'anglais",
    "Soutenance de stage",
    "Midterm",
    "Contrôle de maths",
    "Contrôle final",
    "Contrôle écrit d'économie",
    "Contrôle des connaissances",
    "Évaluation",
    "Évaluation finale",
    "Évaluation de mathématiques",
    "Épreuve orale",
    "Examen oral",
    "Oral",
  ])("detects %s", (title) => {
    expect(hasExamKeyword(title)).toBe(true)
  })

  it.each([
    "TD Bases de Données",
    "Words and grammar",
    "Morale et politique",
    "Examples of DSL",
    "Floral design",
    "",
    // Course names built on exam-ish words (review regressions).
    "Contrôle de gestion",
    "TD Contrôle de gestion",
    "Contrôle qualité",
    "Évaluation financière",
    "Évaluation des enseignements",
    "Évaluation de projets",
    "Anglais oral",
    "Expression orale",
    "Communication orale et écrite",
  ])("ignores %s", (title) => {
    expect(hasExamKeyword(title)).toBe(false)
  })

  it("treats a missing text as no keyword", () => {
    expect(hasExamKeyword(undefined)).toBe(false)
  })
})

describe("isExamEvent", () => {
  const range = ["2026-12-15T08:00:00Z", "2026-12-15T10:00:00Z"] as const

  it("trusts the server exam type for a synced event", () => {
    expect(
      isExamEvent(
        timedEvent("typed", ...range, { title: "BDD" }),
        new Set(["typed"]),
      ),
    ).toBe(true)
  })

  it("ignores the type set for a personal event with the same uid", () => {
    const personal = timedEvent("typed", ...range, {
      title: "Révisions",
      identity: { source: "personal", uid: "typed" },
    })
    expect(isExamEvent(personal, new Set(["typed"]))).toBe(false)
  })

  it("detects a keyword in the title", () => {
    expect(
      isExamEvent(
        timedEvent("a", ...range, { title: "Partiel BDD" }),
        new Set(),
      ),
    ).toBe(true)
  })

  it("detects a keyword in a tag", () => {
    expect(
      isExamEvent(
        timedEvent("a", ...range, {
          title: "BDD",
          tags: ["Groupe 1", "Examen"],
        }),
        new Set(),
      ),
    ).toBe(true)
  })

  it("returns false for an ordinary class", () => {
    expect(
      isExamEvent(
        timedEvent("a", ...range, { title: "TD BDD", tags: ["TD"] }),
        new Set(),
      ),
    ).toBe(false)
  })

  it("handles an untitled event", () => {
    expect(
      isExamEvent(timedEvent("a", ...range, { title: undefined }), new Set()),
    ).toBe(false)
  })
})
