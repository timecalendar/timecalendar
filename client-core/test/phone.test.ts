import { readFileSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import * as limits from "../src/limits"
import {
  describeExamples,
  type ExamMarks,
  type ExamDetection,
  type RuleCopy,
} from "./examples"
import { packageRules } from "./package"

// The phone keeps its own copy of these rules for now. These tests read its
// files and fail as soon as the two copies give different answers.
// ci-build-deploy.yml lists the same files: a change there runs this test.
const FEATURES = "../../mobile/src/features"
const EXAM_DETECTION = `${FEATURES}/calendar/data/exam-detection.ts`

type KeyOf = (title: string | undefined) => string
type PhoneStyle = { customTitle?: string; note?: string }

const detection = await vi.importActual<ExamDetection>(EXAM_DETECTION)
const overrides = await vi.importActual<
  ExamMarks & { normalizeExamSubjectKey: KeyOf }
>(`${FEATURES}/calendar/data/exam-overrides.ts`)
const { normalizeSubjectKey } = await vi.importActual<{
  normalizeSubjectKey: KeyOf
}>(`${FEATURES}/subject-customization/data/normalize.ts`)
const subjects = await vi.importActual<{
  SUBJECT_TITLE_MAX_LENGTH: number
  SUBJECT_NOTE_MAX_LENGTH: number
  normalizeHexColor: RuleCopy["cleanColor"]
  buildSubjectOverride: (
    input: PhoneStyle & { rawTitle: string },
    now: Date,
  ) => PhoneStyle | null
}>(`${FEATURES}/subject-customization/data/types.ts`)
const draft = await vi.importActual<{ NAME_MAX_LENGTH: number }>(
  `${FEATURES}/onboarding/draft/types.ts`,
)

const styled = (style: PhoneStyle) =>
  subjects.buildSubjectOverride({ rawTitle: "X", ...style }, new Date(0))

const phoneRules: RuleCopy = {
  subjectKeys: [normalizeSubjectKey, overrides.normalizeExamSubjectKey],
  cleanTitle: (customTitle) => styled({ customTitle })?.customTitle,
  cleanNote: (note) => styled({ note })?.note,
  cleanColor: subjects.normalizeHexColor,
  exams: { ...detection, ...overrides },
}

describeExamples("the phone's rules", phoneRules)

/** The words in the literals of a rule file, so a new keyword is compared. */
function vocabulary(path: string): string[] {
  const code = readFileSync(new URL(path, import.meta.url), "utf8").replace(
    /^\s*\/\/.*$/gmu,
    "",
  )
  const literals = code.match(/"[^"\n]*"|\/\^[^\n]*\$\//gu) ?? []
  return literals.flatMap((literal) => literal.match(/[a-z]+/gu) ?? [])
}

describe("the phone's copy and the shared rules", () => {
  it("agree on every pair of words either copy names", () => {
    const words = [
      ...new Set([
        ...vocabulary(EXAM_DETECTION),
        ...vocabulary("../src/exams/detection.ts"),
        "algebre",
        "n",
        "2",
      ]),
    ]
    expect(words).toEqual(expect.arrayContaining(["jury", "kholle", "blanc"]))

    const differences: string[] = []
    const compare = (title: string) => {
      if (
        detection.findExamKeyword(title) !==
        packageRules.exams.findExamKeyword(title)
      )
        differences.push(title)
    }
    for (const first of words) {
      for (const text of [first, `${first}s`, `${first}2`]) compare(text)
      for (const second of words) {
        for (const tail of ["", " table", " connaissances", " 2"])
          compare(`${first} ${second}${tail}`)
      }
    }
    expect(differences).toEqual([])
  })

  it("fold a title alike, whatever character it holds", () => {
    const differences: string[] = []
    for (let code = 0; code <= 0xffff; code += 1) {
      const title = ` A${String.fromCharCode(code)}  É `
      const [key] = packageRules.subjectKeys.map((keyOf) => keyOf(title))
      if (
        phoneRules.subjectKeys.some((keyOf) => keyOf(title) !== key) ||
        detection.foldExamText(title) !== packageRules.exams.foldExamText(title)
      )
        differences.push(`U+${code.toString(16)}`)
    }
    expect(differences).toEqual([])
  })

  it("have the same limits on the screens", () => {
    // The phone's own rules know nothing of an account.
    const { ACCOUNT_LIMITS: _, ...screens } = limits
    expect({
      SUBJECT_TITLE_MAX_LENGTH: subjects.SUBJECT_TITLE_MAX_LENGTH,
      SUBJECT_NOTE_MAX_LENGTH: subjects.SUBJECT_NOTE_MAX_LENGTH,
      CALENDAR_NAME_MAX_LENGTH: draft.NAME_MAX_LENGTH,
    }).toEqual(screens)
  })
})
