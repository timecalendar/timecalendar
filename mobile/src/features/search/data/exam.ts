// Search's "Exams" filter uses the one canonical detector (server type first,
// then unambiguous French/English keywords): see
// @/features/calendar/data/exam-detection.
export {
  type ExamSignals,
  hasExamKeyword,
  isExamEvent,
} from "@/features/calendar/data"
