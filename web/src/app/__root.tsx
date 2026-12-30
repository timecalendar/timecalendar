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
  useRouter,
} from "@tanstack/react-router"
import { useState, type ReactNode } from "react"
import { I18nextProvider } from "react-i18next"
import plusJakartaLatinWoff2 from "@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url"
import { Toaster } from "@timecalendar/design/components"
import fontsCss from "@timecalendar/design/fonts.css?url"
import { theme } from "@timecalendar/design/theme"
import themeVarsCss from "@timecalendar/design/theme-vars.css?url"
import { contentPolicy } from "@/lib/content-policy"
import { publicEnvScript, readPublicEnv, siteUrl } from "@/lib/env"
import { i18n } from "@/lib/i18n"
import { LOGO_PATH, seoMeta } from "@/lib/seo"

const DESCRIPTION =
  "Consultez votre emploi du temps universitaire et recevez des notifications lors de modifications de cours grâce à votre nouvel assistant."

// Follow the system color scheme by default; a stored override from the footer
// toggle switches it before the first paint through InitColorSchemeScript.
const DEFAULT_MODE = "system"

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    // Runs on the server for the first request and never again: its result
    // is dehydrated into the page and the browser keeps it.
    loader: () => readPublicEnv(),
    staleTime: Infinity,
    headers: ({ ssr }) => ({
      "Content-Security-Policy": contentPolicy({
        nonce: ssr?.nonce ?? "",
        backendUrl: readPublicEnv().VITE_BACKEND_URL,
        hotReload: import.meta.env.DEV,
      }),
    }),
    head: ({ loaderData }) => ({
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "image_src", content: siteUrl(LOGO_PATH) },
        ...seoMeta({
          title: "TimeCalendar - Votre emploi du temps universitaire",
          ogTitle: "TimeCalendar",
          description: DESCRIPTION,
          url: siteUrl("/"),
          imageAlt: "TimeCalendar Logo",
          twitterCard: "summary",
        }),
      ],
      links: [
        {
          rel: "icon",
          type: "image/svg+xml",
          href: "/assets/images/favicon.svg",
        },
        { rel: "icon", type: "image/png", href: "/assets/images/favicon.png" },
        {
          rel: "preload",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
          href: plusJakartaLatinWoff2,
        },
        { rel: "stylesheet", href: themeVarsCss },
        { rel: "stylesheet", href: fontsCss },
      ],
      scripts: [{ children: publicEnvScript(loaderData ?? readPublicEnv()) }],
    }),
    shellComponent: RootShell,
  },
)

// Keep a stable array reference so Emotion's server stylis cache hits across
// requests, while disabling its legacy IE10/2012-WebKit vendor prefixer.
const NO_STYLIS_PLUGINS: [] = []

// One Emotion cache per render on the server (a shared one would skip styles
// it already emitted for an earlier request); in the browser it adopts the
// server's <style data-emotion="tc …"> tags before hydration.
const createEmotionCache = () =>
  createCache({ key: "tc", stylisPlugins: NO_STYLIS_PLUGINS })

function RootShell({ children }: { children: ReactNode }) {
  const { queryClient } = Route.useRouteContext()
  const { nonce } = useRouter().options.ssr ?? {}
  const [emotionCache] = useState(createEmotionCache)
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <InitColorSchemeScript
          attribute="data"
          defaultMode={DEFAULT_MODE}
          nonce={nonce}
        />
        <I18nextProvider i18n={i18n}>
          <CacheProvider value={emotionCache}>
            <ThemeProvider
              theme={theme}
              defaultMode={DEFAULT_MODE}
              disableStyleSheetGeneration
            >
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
