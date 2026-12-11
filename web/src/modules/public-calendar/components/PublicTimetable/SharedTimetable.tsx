import { usePublicCalendarQuery } from "../../data/queries/publicCalendars"
import { PublicTimetableNotFoundUI } from "../PublicTimetableStates/PublicTimetableNotFoundUI"
import { PublicTimetable } from "./PublicTimetable"

/** Loads the timetable behind a well-formed token. Suspends while it loads. */
export function SharedTimetable({ token }: { token: string }) {
  const { data } = usePublicCalendarQuery(token)
  if (!data.synced) return <PublicTimetableNotFoundUI />
  return <PublicTimetable synced={data.synced} syncedAt={data.syncedAt} />
}
