import { router, useNavigation } from "expo-router"
import { useNavigationState } from "expo-router/react-navigation"
import { type ReactNode, useEffect } from "react"

import { CalendarShownContext } from "@/features/calendar/data"

const NAME = "calendar"

interface Tabs {
  addListener: (
    type: "tabPress",
    listener: (event: { data?: { isPrevented?: boolean } }) => void,
  ) => () => void
}

/**
 * What the Calendar tab adds around its screens: it tells them whether it is the open tab.
 *
 * The native bar shows a tab before our code hears of the press. A Calendar that is behind
 * would show its old week for a moment, so its tab is then closed to the bar (`app-tabs`)
 * and opened from here, in the draw that reads the new one.
 */
export function CalendarTab({ children }: { children: ReactNode }) {
  const tabs = useNavigation<Tabs>()
  const isOpen = useNavigationState(
    ({ routes, index }) => routes[index]?.name === NAME,
  )
  useEffect(
    () =>
      tabs.addListener("tabPress", ({ data }) => {
        // `router`, since a tab that was never open may not navigate by itself.
        if (data?.isPrevented) router.navigate("/calendar")
      }),
    [tabs],
  )
  return <CalendarShownContext value={isOpen}>{children}</CalendarShownContext>
}
