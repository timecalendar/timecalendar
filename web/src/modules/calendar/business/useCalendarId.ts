import { useState } from "react"
import { useReadServerCalendarId } from "../data/queries/calendars"
import type { SavedCalendar } from "../types"

type Asked = { token: string; serverId: string }

/** The calendar whose server id the student asked to see, and how to ask. */
export function useCalendarId(calendars: readonly SavedCalendar[]) {
  const read = useReadServerCalendarId()
  const [asked, setAsked] = useState<Asked | null>(null)
  // None once the page is emptied, or the calendar removed or replaced.
  const calendar = calendars.find(({ token }) => token === asked?.token)
  return {
    /** The props of the sheet. */
    sheet: {
      calendar:
        asked && calendar
          ? { name: calendar.name, serverId: asked.serverId }
          : null,
      onClose: () => setAsked(null),
    },
    /** What shows the id of a calendar; none while the server's is not known. */
    idShowerOf: ({ token }: SavedCalendar) => {
      const serverId = read(token)
      return serverId ? () => setAsked({ token, serverId }) : undefined
    },
  }
}
