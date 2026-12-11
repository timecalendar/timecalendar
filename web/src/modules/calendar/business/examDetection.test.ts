import { describe, expect, it } from "vitest"
import {
  EMPTY_EXAM_OVERRIDES,
  findExamKeyword,
  foldExamText,
  hasExamKeyword,
  resolveExamStatus,
} from "./examDetection"

describe("web examDetection", () => {
  it("folds accents and ligatures consistently", () => {
    expect(foldExamText("Contrôle d’Œnologie")).toBe("controle d’oenologie")
    expect(foldExamText("E\u0301valuation finale")).toBe("evaluation finale")
  })

  it("matches unambiguous French and English exam keywords", () => {
    for (const title of [
      "Partiel d'Algèbre",
      "Examen final",
      "DS Mathématiques",
      "Physique – DS3",
      "CC2 Anglais",
      "Contrôle continu",
      "Évaluation finale",
      "Soutenance de stage",
      "Midterm",
    ]) {
      expect(hasExamKeyword(title), title).toBe(true)
    }
  })

  it("avoids false positives on ordinary courses and prep/correction classes", () => {
    for (const title of [
      "TD Algorithmique",
      "Contrôle de gestion",
      "Évaluation financière",
      "Temps partiel",
      "Master DS – Machine Learning",
      "Préparation aux examens",
      "Correction du DS 2",
      "Révisions partiel",
    ]) {
      expect(hasExamKeyword(title), title).toBe(false)
    }
  })

  it("returns the matched keyword token", () => {
    expect(findExamKeyword("Partiel Réseaux")).toBe("partiel")
    expect(findExamKeyword("TD Réseaux")).toBeUndefined()
  })

  it("enforces occurrence > subject > automatic precedence", () => {
    const overrides = {
      ...EMPTY_EXAM_OVERRIDES,
      forcedUids: ["ev-1"],
      dismissedUids: ["ev-2"],
      forcedSubjects: ["ecos"],
      dismissedSubjects: ["partiel réseaux"],
    }

    expect(
      resolveExamStatus(
        {
          uid: "ev-1",
          type: "td",
          title: "Partiel Réseaux",
          tags: [],
        },
        overrides,
      ),
    ).toMatchObject({
      isExam: true,
      source: "manual-occurrence",
      isOverridden: true,
    })

    expect(
      resolveExamStatus(
        {
          uid: "ev-2",
          type: "exam",
          title: "ECOS",
          tags: [],
        },
        overrides,
      ),
    ).toMatchObject({
      isExam: false,
      source: "dismissed-occurrence",
      autoDetected: true,
      isOverridden: true,
    })

    expect(
      resolveExamStatus(
        {
          uid: "ev-3",
          type: "class",
          title: "  ECOS  ",
          tags: [],
        },
        overrides,
      ),
    ).toMatchObject({
      isExam: true,
      source: "manual-subject",
      isOverridden: true,
    })

    expect(
      resolveExamStatus(
        {
          uid: "ev-4",
          type: "exam",
          title: "Partiel Réseaux",
          tags: [],
        },
        overrides,
      ),
    ).toMatchObject({
      isExam: false,
      source: "dismissed-subject",
      autoDetected: true,
      isOverridden: true,
    })
  })
})
