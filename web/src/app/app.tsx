import fullCalendarSkeletonCss from "@fullcalendar/react/skeleton.css?url"
import fullCalendarThemeCss from "@fullcalendar/react/themes/classic/theme.css?url"
import Box from "@mui/material/Box"
import { createFileRoute } from "@tanstack/react-router"
import { BrandGlyph } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"
import { loadNamespaces } from "@/lib/i18n"
import { preloadRepeatOffer } from "@/modules/calendar/components/PersonalEvents/repeatPreload"
import { preloadGridForDesktop } from "@/modules/calendar/components/TimedCalendarGrid/DownloadedGrid"
import { CalendarWorkspacePage } from "@/modules/calendar/pages/CalendarWorkspacePage"

/** Lightweight static shell rendered during SSR before client hydration. */
function AppLoadingShell() {
  const { t } = useTranslation("common")
  return (
    <Box
      role="status"
      aria-label={t("loading.label")}
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "calendar.canvas",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          height: 56,
          px: 4,
          display: "flex",
          alignItems: "center",
          gap: 3,
          borderBottom: 1,
          borderColor: "border.subtle",
          bgcolor: "bg.surface",
        }}
      >
        <BrandGlyph size={28} />
        <Box
          aria-hidden
          sx={{
            width: 140,
            height: 16,
            borderRadius: 1,
            bgcolor: "bg.sunken",
          }}
        />
      </Box>
      <Box sx={{ flex: 1, display: "grid", placeItems: "center" }}>
        <BrandGlyph size={44} />
      </Box>
    </Box>
  )
}

// The student's personal workspace: its calendars live in this browser's
// storage, so the page renders in the browser only. The document shell, title,
// loading chrome and stylesheets are still server-rendered, and search engines
// stay out.
export const Route = createFileRoute("/app")({
  ssr: false,
  staticData: { i18n: [["fr", ["calendar"]]] },
  beforeLoad: ({ context }) => {
    preloadGridForDesktop(context.queryClient)
    preloadRepeatOffer(context.queryClient)
    // Never block offline access to locally stored calendars if the locale
    // chunk cannot be fetched; CalendarWorkspacePage also bundles fr/calendar.
    return loadNamespaces("fr", ["calendar"]).catch(() => undefined)
  },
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
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: AppLoadingShell,
  component: CalendarWorkspacePage,
})
