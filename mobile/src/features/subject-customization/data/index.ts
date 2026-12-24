// The subject-customization data sub-barrel. The ui/ layer imports this sibling
// barrel directly, never the feature barrel (B-2).
export {
  applySubjectOverride,
  type EffectiveSubject,
  subjectDisplayTitle,
  type SubjectOverrideMap,
  type SubjectSource,
  subjectOverrideSignature,
  toSubjectOverrideMap,
  withSubjectOverride,
  withSubjectOverrides,
} from "./apply"
export { normalizeSubjectEmoji, SUBJECT_EMOJIS } from "./emojis"
export {
  type EventSubjectState,
  type SubjectActions,
  type SubjectOverrideSnapshot,
  type SubjectOverridesState,
  useDistinctSubjects,
  useEventSubject,
  useSubjectActions,
  useSubjectOverrideMap,
  useSubjectOverrides,
  useSubjectOverrideSnapshot,
} from "./hooks"
export {
  deleteSubjectOverride,
  listSubjectOccurrences,
  listSubjectOverrides,
  resetAllSubjectOverrides,
  saveSubjectOverride,
  upsertSubjectOverride,
} from "./repository"
export {
  buildSubjectList,
  filterSubjects,
  type SubjectEntry,
  type SubjectOccurrenceRow,
} from "./subjects"
export {
  buildSubjectOverride,
  hasCustomization,
  rowToSubjectOverride,
  type SubjectOverride,
  type SubjectOverrideInput,
  subjectOverrideToRow,
} from "./types"
