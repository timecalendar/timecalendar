export {
  type DateOnScreen,
  eventAtDate,
  type EventSeries,
  firstDates,
  isSamePlace,
  type MarkedDay,
  nextDates,
  ofSeenDate,
  type PersonalEventRow,
  readRule,
  type StoredEvents,
  studentClock,
  toDateOnScreen,
  toSeenDate,
} from "./dates"
export {
  type DateOfForm,
  type DatesOfList,
  type DateToFollow,
  type FollowedDate,
  type LastShown,
  useDateOfForm,
  useFollowedDate,
} from "./followed-date"
export {
  usePersonalEventRow,
  usePersonalEventRows,
  usePersonalEventRowsInRange,
  usePersonalEvents,
  useMarkedDays,
} from "./hooks"
export { onMovedDate, type SayMoved, tellAfter, tellMoved } from "./moved-dates"
export { canHoldDate, isReadOnly, UnknownRuleError } from "./read-only"
export {
  type DateInRows,
  isOnlyThisDate,
  readRepeatOf,
  type TypedEvent,
} from "./repeat-form"
export {
  create,
  findAll,
  getById,
  readPersonalEventRowsInRange,
  readWrongPersonalEventRowsInRange,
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
  type LostDate,
  refuseManyDates,
  refuseOtherDate,
  refuseUnlessGone,
} from "./series-edits"
export {
  formValuesOf,
  type NewPersonalEvent,
  type PersonalEvent,
  rowToEvent,
} from "./types"
export { GONE_AFTER_MS } from "./use-when-missing"
// The uid generator lives on the @/db seam (newId); re-exported here so form/ and
// ui/ reach it through this data/ barrel (only data/ may import @/db — B-1).
export { newId } from "@/db"
