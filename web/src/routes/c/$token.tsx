import fullCalendarSkeletonCss from "@fullcalendar/react/skeleton.css?url"
import fullCalendarThemeCss from "@fullcalendar/react/themes/classic/theme.css?url"
import { createFileRoute } from "@tanstack/react-router"
import { siteUrl } from "@/lib/env"
import { LOGO_PATH } from "@/lib/seo"
import { PublicTimetableSkeletonUI } from "@/modules/public-calendar/components/PublicTimetableStates/PublicTimetableSkeletonUI"
import { PublicTimetablePage } from "@/modules/public-calendar/pages/PublicTimetablePage"

// A shared timetable (`/c/<token>`): read-only, rendered in the browser, which
// fetches it through a POST server function. The token is a bearer secret:
// search engines and archives stay out, no Referer carries it to the sites the
// page links to, and no Open Graph tag repeats it (no og:url; the root route
// drops its own on this page).
const PUBLIC_TIMETABLE_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "private, no-store",
} as const

const TITLE = "Emploi du temps partagé - TimeCalendar"
const DESCRIPTION =
  "Consultez cet emploi du temps partagé avec TimeCalendar, sur le web ou dans l’application mobile."

export const Route = createFileRoute("/c/$token")({
  ssr: false,
  headers: () => ({ ...PUBLIC_TIMETABLE_HEADERS }),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "noindex, nofollow, noarchive" },
      { name: "referrer", content: "no-referrer" },
      { property: "og:title", content: "Emploi du temps partagé" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:image", content: siteUrl(LOGO_PATH) },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Emploi du temps partagé" },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [
      { rel: "stylesheet", href: fullCalendarSkeletonCss },
      { rel: "stylesheet", href: fullCalendarThemeCss },
    ],
  }),
  pendingComponent: PublicTimetableSkeletonUI,
  component: PublicTimetableRoute,
})

function PublicTimetableRoute() {
  const { token } = Route.useParams()
  // A new token is a new page: no state carries over between timetables.
  return <PublicTimetablePage key={token} token={token} />
}
