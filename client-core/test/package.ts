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
  exams,
}
