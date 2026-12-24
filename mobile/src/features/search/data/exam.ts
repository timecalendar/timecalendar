// Search's "Exams" filter uses the one canonical detector (server type first,
// then unambiguous French/English keywords): see
// client-core/src/exams.
export {
  type ExamSignals,
  hasExamKeyword,
  isExamEvent,
} from "@timecalendar/client-core/exams"
