import * as exams from "../src/exams"
import {
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
} from "../src/limits"
import {
  cleanText,
  normalizeHexColor,
  normalizeSubjectKey,
} from "../src/subjects"
import type { RuleCopy } from "./examples"

export const packageRules: RuleCopy = {
  subjectKeys: [normalizeSubjectKey],
  cleanTitle: (value) => cleanText(value, SUBJECT_TITLE_MAX_LENGTH),
  cleanNote: (value) => cleanText(value, SUBJECT_NOTE_MAX_LENGTH),
  cleanColor: normalizeHexColor,
  // The package takes the key of a subject; the examples, like the phone's
  // functions, name it by its title.
  exams: {
    ...exams,
    withForcedExamSubject: (set, title, uid) =>
      exams.withForcedExamSubject(set, normalizeSubjectKey(title), uid),
    withDismissedExamSubject: (set, title, uid) =>
      exams.withDismissedExamSubject(set, normalizeSubjectKey(title), uid),
    withClearedExamSubject: (set, title, uid) =>
      exams.withClearedExamSubject(set, normalizeSubjectKey(title), uid),
    getSubjectExamOverride: (set, title) =>
      exams.getSubjectExamOverride(set, normalizeSubjectKey(title)),
  },
}
