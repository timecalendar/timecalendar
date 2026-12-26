import { EventType } from "modules/fetch/models/event.model"
import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { SchoolReader } from "modules/fetch/readers/school-reader"

/** "ING-P-S05-FISE-EXAM-GPE-31-A": groups that only exist for the exams. */
const EXAM_GROUP = /-EXAM-GPE-/

/** The staff field of an exam with nobody named yet: "SURVEILLANT 5A". */
const INVIGILATOR = /^Enseignants? : .*\bSURVEILLANT\b/m

export const esieaReader: SchoolReader = (event) => {
  const reading = hyperplanningReader(event)
  const isExam =
    (INVIGILATOR.test(event.description) ||
      reading.groups?.some((group) => EXAM_GROUP.test(group))) &&
    !reading.labels?.includes("Soutenance")
  return isExam ? { ...reading, type: EventType.EXAM } : reading
}
