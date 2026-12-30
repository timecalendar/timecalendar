import { createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { CalendarConfettiPage } from "@/modules/mockups/calendar-confetti/pages/CalendarConfettiPage"

// A design exploration, kept reachable for the team but out of search results.
export const Route = createFileRoute("/mockups/calendar-confetti")({
  staticData: { i18n: [["fr", ["mockups"]]] },
  beforeLoad: () => loadNamespaces("fr", ["mockups"]),
  head: () => ({
    meta: [
      { title: "Calendar confetti mockup - TimeCalendar" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CalendarConfettiPage,
})
