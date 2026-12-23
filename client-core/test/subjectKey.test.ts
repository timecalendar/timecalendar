import { expect, it } from "vitest"
import {
  emptyExamOverrides,
  getSubjectExamOverride,
  withClearedExamSubject,
  withDismissedExamSubject,
  withForcedExamSubject,
} from "../src/exams"
import { normalizeSubjectKey } from "../src/subjects"

// The key of this title is not the key of its key.
const TITLE = "E\u200B\u0301conomie"
const SIBLING = "Économie"

it("marks a subject under its key, never under the key of that key", () => {
  const key = normalizeSubjectKey(TITLE)
  const sibling = normalizeSubjectKey(SIBLING)
  expect(normalizeSubjectKey(key)).toBe(sibling)
  expect(key).not.toBe(sibling)

  const marks = withDismissedExamSubject(
    withForcedExamSubject(emptyExamOverrides(), key),
    sibling,
  )
  expect(marks.forcedSubjects).toEqual([key])
  expect(marks.dismissedSubjects).toEqual([sibling])
  expect(getSubjectExamOverride(marks, key)).toBe("forced")
  expect(getSubjectExamOverride(marks, sibling)).toBe("dismissed")
  expect(withClearedExamSubject(marks, key)).toMatchObject({
    forcedSubjects: [],
    dismissedSubjects: [sibling],
  })
})
