import { isExamEvent, looksLikeExam } from "./exam"

describe("looksLikeExam", () => {
  it.each([
    "Examen final Algorithmique",
    "Examen blanc",
    "Partiel d'anglais",
    "PARTIELS – Semestre 1",
    "Final exam",
    "Exam: Networks",
    "DS Maths",
    "DS",
    "DS 2 de physique",
    "Physique – DS3",
    "Contrôle terminal de Réseaux",
    "Contrôle final",
    "Contrôle écrit",
    "Épreuve écrite de droit",
    "Épreuve finale",
    "Galop d'essai",
    "Soutenance de stage",
    "Midterm",
  ])("flags %j", (title) => {
    expect(looksLikeExam(title)).toBe(true)
  })

  it.each([
    "Contrôle de gestion",
    "Contrôle continu",
    "Épreuve de sport",
    "Préparation aux examens",
    "Préparation à l'examen",
    "Correction du partiel",
    "Correction des partiels",
    "Révisions examen",
    "Master DS – Machine Learning",
    "TD Design system",
    "Examination of data",
    "CM Algorithmique",
    "",
  ])("does not flag %j", (title) => {
    expect(looksLikeExam(title)).toBe(false)
  })

  it("flags an exam named after a preparation class of another subject", () => {
    expect(looksLikeExam("Préparation physique – Examen de maths")).toBe(true)
  })

  it("ignores an absent title", () => {
    expect(looksLikeExam(undefined)).toBe(false)
  })
})

describe("isExamEvent", () => {
  const event = (uid: string, title: string, tags: string[] = []) => ({
    identity: { source: "synced" as const, uid },
    title,
    tags,
  })

  it("trusts the server exam type first, whatever the title says", () => {
    expect(isExamEvent(event("a", "Contrôle de gestion"), new Set(["a"]))).toBe(
      true,
    )
  })

  it("matches tag names with the same patterns", () => {
    expect(isExamEvent(event("b", "Réseaux", ["Partiel"]), new Set())).toBe(
      true,
    )
    expect(
      isExamEvent(event("c", "Réseaux", ["Contrôle continu"]), new Set()),
    ).toBe(false)
  })
})
