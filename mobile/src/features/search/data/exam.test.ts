import { hasExamKeyword, isExamEvent } from "./exam"

describe("hasExamKeyword", () => {
  it.each([
    "Examen final d'analyse",
    "EXAMS week",
    "Partiel de droit",
    "Partiels S1",
    "DS Mathématiques",
    "Contrôle continu",
    "CONTRÔLE de physique",
    "Galop d'essai",
    "Évaluation orale",
    "CC2 - Anglais",
    "Rattrapage CT",
    "Midterm review",
  ])("detects %s", (title) => {
    expect(hasExamKeyword(title)).toBe(true)
  })

  it.each([
    "Cours magistral",
    "DSI - Systèmes d'information",
    "Accès réseau",
    "Contrôle de gestion",
    "TD Accessibilité",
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
