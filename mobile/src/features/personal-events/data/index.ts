export {
  type DateOnScreen,
  eventAtDate,
  type EventSeries,
  firstDates,
  nextDates,
  ofSeenDate,
  type PersonalEventRow,
  readRule,
  type StoredEvents,
  toDateOnScreen,
  toSeenDate,
} from "./dates"
export {
  useIsOnlyThisDate,
  usePersonalEventRow,
  usePersonalEventRows,
  usePersonalEventRowsInRange,
  usePersonalEvents,
} from "./hooks"
export { canHoldDate, isReadOnly, UnknownRuleError } from "./read-only"
export {
  create,
  findAll,
  getById,
  readPersonalEventRowsInRange,
  withMarks,
} from "./repository"
export {
  type Asked,
  askSeries,
  type DateOfTasks,
  dateOfTasks,
  type DateToHold,
  editSeries,
  EventChangedError,
  holdDate,
  isOnlyDate,
  refuseManyDates,
  refuseOtherDate,
} from "./series-edits"
export { type PersonalEvent, rowToEvent } from "./types"
// The uid generator lives on the @/db seam (newId); re-exported here so form/ and
// ui/ reach it through this data/ barrel (only data/ may import @/db — B-1).
export { newId } from "@/db"
