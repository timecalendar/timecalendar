// Feature barrel — subject customization (F1-3): a student renames and restyles
// a synced course locally (custom name, color, emoji, note), keyed by the
// normalized course title so it survives every drop+replace sync and covers
// every recurring occurrence.
//
// Read-side wiring (done in calendar/data for Calendar, Agenda and Home):
// `useSubjectOverrideSnapshot()` once per surface, then `withSubjectOverrides`
// on the SYNCED rows after the hidden/visibility filter (hide-by-name matches
// the feed title) and before presentation. `applySubjectOverride` gives the
// full effective subject (title, color, emoji, note, original title).
export {
  applySubjectOverride,
  type EffectiveSubject,
  type EventSubjectState,
  normalizeSubjectKey,
  subjectDisplayTitle,
  type SubjectOverride,
  type SubjectOverrideMap,
  type SubjectSource,
  toSubjectOverrideMap,
  useEventSubject,
  useSubjectOverrideMap,
  useSubjectOverrideSnapshot,
  withSubjectOverride,
  withSubjectOverrides,
} from "./data"
export {
  EventSubjectNoteSection,
  subjectEditorRoute,
  SubjectEditorScreen,
  SubjectsScreen,
  SubjectsView,
} from "./ui"
