import { hasExamKeyword, isExamEvent } from "./exam"

describe("hasExamKeyword", () => {
  it.each([
    "Examen final d'analyse",
    "EXAMS week",
    "Partiel de droit",
    "Partiels S1",
    "DS Mathématiques",
    "Contrôle continu",
    "Galop d'essai",
    "Évaluation orale",
    "CC2 - Anglais",
    "Rattrapage CT",
    "Midterm review",
    "Exam1",
    "Contrôle",
    "Évaluation 2",
    "Contrôle2",
    "Contrôle n°3",
    "Contrôle terminal",
    "Évaluation finale",
    "Évaluation écrite d'anglais",
    "Contrôle sur table",
    "Contrôle des connaissances",
    "Évaluation intermédiaire",
    "Anglais - évaluation orale",
  ])("detects %s", (title) => {
    expect(hasExamKeyword(title)).toBe(true)
  })

  it.each([
    "Cours magistral",
    "DSI - Systèmes d'information",
    "Accès réseau",
    "Contrôle de gestion",
    "TD Accessibilité",
    "Évaluation financière",
    "Contrôle qualité",
    "Contrôle interne",
    "Contrôle commande",
    "Contrôle moteur",
    "Contrôle fiscal",
    "Example project",
    "Examinateur",
    "Temps partiel",
    "Travail à temps partiel",
    "Anglais oral",
    "Évaluation des politiques publiques",
    // A subject-only "contrôle de X" reads exactly like a course name
    // ("Contrôle de gestion"): weak words need a qualifier or a number.
    "CONTRÔLE de physique",
  ])("does not flag %s", (title) => {
    expect(hasExamKeyword(title)).toBe(false)
  })

  it("is false for missing text", () => {
    expect(hasExamKeyword(undefined)).toBe(false)
  })

  it("still detects an exam word next to the excluded phrase", () => {
    expect(hasExamKeyword("Partiel - Contrôle de gestion")).toBe(true)
  })
})

describe("isExamEvent", () => {
  it("trusts the server exam type regardless of title", () => {
    expect(isExamEvent({ type: " Exam ", title: "Maths", tags: [] })).toBe(true)
  })

  it("falls back to title keywords for other types", () => {
    expect(isExamEvent({ type: "cm", title: "Partiel", tags: [] })).toBe(true)
    expect(isExamEvent({ type: "cm", title: "Maths", tags: [] })).toBe(false)
  })

  it("reads tags", () => {
    expect(
      isExamEvent({ type: undefined, title: undefined, tags: ["Examen"] }),
    ).toBe(true)
  })
})
