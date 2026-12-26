import { createContext, use } from "react"

/** True without tabs, on a wide screen: Calendar is then only mounted while it is shown. */
export const CalendarShownContext = createContext(true)

/**
 * Whether Calendar is what the student sees, or what is under the sheet, the question or
 * the event page that they see. The focus of the route is false in these last cases.
 */
export const useIsCalendarShown = (): boolean => use(CalendarShownContext)
