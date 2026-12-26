import { useNavigationState } from "expo-router/react-navigation"
import type { ReactNode } from "react"

import { CalendarShownContext } from "@/features/calendar/data"

/** Tells the screens of the Calendar tab whether it is the open tab. */
export function CalendarTab({ children }: { children: ReactNode }) {
  const isOpen = useNavigationState(
    ({ routes, index }) => routes[index]?.name === "calendar",
  )
  return <CalendarShownContext value={isOpen}>{children}</CalendarShownContext>
}
