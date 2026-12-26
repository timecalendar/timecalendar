export {
  eventAtDate,
  type EventSeries,
  firstDates,
  nextDates,
  type PersonalEventRow,
  readRule,
  type StoredEvents,
} from "./dates"
export {
  useIsOnlyThisDate,
  usePersonalEventRow,
  usePersonalEventRows,
  usePersonalEventRowsInRange,
  usePersonalEvents,
} from "./hooks"
export { isReadOnly, isWholeSeries, RepeatingEventError } from "./read-only"
export {
  create,
  findAll,
  getById,
  readPersonalEventRowsInRange,
  refuseWholeSeries,
  withMarks,
} from "./repository"
export {
  type Asked,
  askSeries,
  type DateOnScreen,
  editSeries,
  EventChangedError,
  holdDate,
  toOpenDate,
} from "./series-edits"
export { type PersonalEvent, rowToEvent } from "./types"
// The uid generator lives on the @/db seam (newId); re-exported here so form/ and
// ui/ reach it through this data/ barrel (only data/ may import @/db — B-1).
export { newId } from "@/db"
