import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { nitro } from "nitro/vite"
import { defineConfig, loadEnv } from "vite"
import { NO_STORE } from "./src/lib/session/noStore.ts"

/** The pages and routes about an account: never stored, never indexed. */
const ACCOUNT_HEADERS = {
  ...NO_STORE,
  "X-Robots-Tag": "noindex, nofollow, noarchive",
}

/** Public marketing and SEO pages: revalidate in browser, short shared cache at the edge. */
const PUBLIC_PAGE_HEADERS = {
  "Cache-Control":
    "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
}

/**
 * Packages the app and @timecalendar/design must share one copy of: a second
 * React, Emotion cache, MUI theme context, i18next binding or toast store
 * would split state between the two. .storybook/vite.config.ts repeats it.
 */
const SHARED_SINGLETONS = [
  "react",
  "react-dom",
  "@emotion/react",
  "@emotion/styled",
  "@mui/material",
  "react-i18next",
  "sonner",
]

export default defineConfig(({ mode }) => {
  // `.env.local` uses the deployment's variable names (VITE_*, or the legacy
  // NEXT_PUBLIC_* ones): the server reads them from process.env at request
  // time, exactly like the container does in Kubernetes, so the dev server
  // copies them there.
  const fileEnv = loadEnv(mode, import.meta.dirname, [
    "VITE_",
    "NEXT_PUBLIC_",
    "OIDC_",
    "WEB_SESSION_KEY",
    "REDIS_",
  ])
  for (const [key, value] of Object.entries(fileEnv)) process.env[key] ??= value

  return {
    server: { port: 3006, strictPort: true },
    resolve: { tsconfigPaths: true, dedupe: SHARED_SINGLETONS },
    // The generated API client is CommonJS: pre-bundle it for the browser.
    optimizeDeps: { include: ["@timecalendar/api-client"] },
    // @timecalendar/design and @timecalendar/client-core ship TypeScript source:
    // compile them like app code.
    // @timecalendar/api-client is a workspace CommonJS build: load it through
    // Node in SSR dev rather than Vite's ESM runner (`exports is not defined`).
    ssr: {
      noExternal: ["@timecalendar/design", "@timecalendar/client-core"],
      external: ["@timecalendar/api-client"],
    },
    plugins: [
      tanstackStart({
        // File-based routes live in src/app (scripts/generate-route-tree.mjs
        // mirrors this for typecheck and lint).
        router: {
          routesDirectory: "app",
          routeFileIgnorePattern: "\\.(test|stories)\\.",
        },
      }),
      nitro({
        compressPublicAssets: { gzip: true, brotli: true },
        // Baseline response headers for every route, set by the app so they
        // hold behind any ingress or none. A route rule *overrides* the
        // headers a route sets itself, so only headers no route sets belong
        // here; browsers already default to strict-origin-when-cross-origin.
        routeRules: {
          "/**": { headers: { "X-Content-Type-Options": "nosniff" } },
          "/": { headers: PUBLIC_PAGE_HEADERS },
          "/ecoles": { headers: PUBLIC_PAGE_HEADERS },
          "/ecoles/**": { headers: PUBLIC_PAGE_HEADERS },
          "/universites/**": { headers: PUBLIC_PAGE_HEADERS },
          "/guides": { headers: PUBLIC_PAGE_HEADERS },
          "/about": { headers: PUBLIC_PAGE_HEADERS },
          "/support": { headers: PUBLIC_PAGE_HEADERS },
          "/support/**": { headers: PUBLIC_PAGE_HEADERS },
          "/privacy-policy": { headers: PUBLIC_PAGE_HEADERS },
          "/privacy-policy/**": { headers: PUBLIC_PAGE_HEADERS },
          // Legacy share URLs return 404; keep no-referrer and noindex so a
          // token in the URL never leaks to asset requests or crawlers.
          "/c/**": {
            headers: {
              "Referrer-Policy": "no-referrer",
              "X-Robots-Tag": "noindex, nofollow, noarchive",
            },
          },
          "/account-deletion/**": { headers: ACCOUNT_HEADERS },
          "/auth/**": { headers: ACCOUNT_HEADERS },
        },
      }),
      viteReact(),
    ],
  }
})
