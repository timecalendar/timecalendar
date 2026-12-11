import { isValidCalendarToken } from "@/modules/calendar/business/calendarToken"
import { PublicTimetableNotFoundUI } from "../PublicTimetableStates/PublicTimetableNotFoundUI"
import { SharedTimetable } from "./SharedTimetable"

/**
 * The page behind a share link. A malformed token is never sent anywhere; no
 * token is ever shown, logged or put in a toast.
 */
export function PublicTimetableContent({ token }: { token: string }) {
  if (!isValidCalendarToken(token)) return <PublicTimetableNotFoundUI />
  return <SharedTimetable token={token} />
}
