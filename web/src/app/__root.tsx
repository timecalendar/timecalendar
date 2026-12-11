/// <reference types="vite/client" />
import createCache from "@emotion/cache"
import { CacheProvider } from "@emotion/react"
import CssBaseline from "@mui/material/CssBaseline"
import InitColorSchemeScript from "@mui/material/InitColorSchemeScript"
import { ThemeProvider } from "@mui/material/styles"
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router"
import { useState, type ReactNode } from "react"
import { I18nextProvider } from "react-i18next"
import { Toaster } from "@timecalendar/design/components"
import fontsCss from "@timecalendar/design/fonts.css?url"
import { theme } from "@timecalendar/design/theme"
import { publicEnvScript, readPublicEnv, siteUrl } from "@/lib/env"
import { i18n } from "@/lib/i18n"
import { LOGO_PATH, seoMeta } from "@/lib/seo"

const DESCRIPTION =
  "Consultez votre emploi du temps universitaire et recevez des notifications lors de modifications de cours grâce à votre nouvel assistant."

// The light scheme is the default; a stored choice or the toggle switches it
// before the first paint through InitColorSchemeScript.
const DEFAULT_MODE = "light"

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    // Runs on the server for the first request and never again: its result
    // is dehydrated into the page and the browser keeps it.
    loader: () => readPublicEnv(),
    staleTime: Infinity,
    head: ({ loaderData, matches }) => ({
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "image_src", content: siteUrl(LOGO_PATH) },
        ...seoMeta({
          title: "TimeCalendar - Votre emploi du temps universitaire",
          ogTitle: "TimeCalendar",
          description: DESCRIPTION,
          // A shared timetable's address holds its token: no og:url there.
          url: matches.some(
            (match) => (match.routeId as string) === "/c/$token",
          )
            ? undefined
            : siteUrl("/"),
          imageAlt: "TimeCalendar Logo",
          twitterCard: "summary",
        }),
      ],
      links: [
        { rel: "icon", href: "/assets/images/favicon.png" },
        { rel: "stylesheet", href: fontsCss },
      ],
      scripts: [{ children: publicEnvScript(loaderData ?? readPublicEnv()) }],
    }),
    shellComponent: RootShell,
  },
)

// One Emotion cache per render on the server (a shared one would skip styles
// it already emitted for an earlier request); in the browser it adopts the
// server's <style data-emotion="tc …"> tags before hydration.
const createEmotionCache = () => createCache({ key: "tc" })

function RootShell({ children }: { children: ReactNode }) {
  const { queryClient } = Route.useRouteContext()
  const [emotionCache] = useState(createEmotionCache)
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <InitColorSchemeScript attribute="data" defaultMode={DEFAULT_MODE} />
        <I18nextProvider i18n={i18n}>
          <CacheProvider value={emotionCache}>
            <ThemeProvider theme={theme} defaultMode={DEFAULT_MODE}>
              <CssBaseline />
              <QueryClientProvider client={queryClient}>
                {children}
                <Toaster />
              </QueryClientProvider>
            </ThemeProvider>
          </CacheProvider>
        </I18nextProvider>
        <Scripts />
      </body>
    </html>
  )
}
