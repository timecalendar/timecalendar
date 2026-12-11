import { createFileRoute } from "@tanstack/react-router"
import { CalendarConfettiPage } from "@/modules/mockups/calendar-confetti/pages/CalendarConfettiPage"

// A design exploration, kept reachable for the team but out of search results.
export const Route = createFileRoute("/mockups/calendar-confetti")({
  head: () => ({
    meta: [
      { title: "Calendar confetti mockup - TimeCalendar" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CalendarConfettiPage,
})
