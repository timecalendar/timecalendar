import fullCalendarSkeletonCss from "@fullcalendar/react/skeleton.css?url"
import fullCalendarThemeCss from "@fullcalendar/react/themes/classic/theme.css?url"
import { createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { CalendarWorkspacePage } from "@/modules/calendar/pages/CalendarWorkspacePage"

// The student's personal workspace: its calendars live in this browser's
// storage, so the page renders in the browser only. The document shell, title
// and stylesheets are still server-rendered, and search engines stay out.
export const Route = createFileRoute("/app")({
  ssr: false,
  staticData: { i18n: [["fr", ["calendar"]]] },
  beforeLoad: () => loadNamespaces("fr", ["calendar"]),
  head: () => ({
    meta: [
      { title: "Mon emploi du temps - TimeCalendar" },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [
      { rel: "stylesheet", href: fullCalendarSkeletonCss },
      { rel: "stylesheet", href: fullCalendarThemeCss },
    ],
  }),
  component: CalendarWorkspacePage,
})
