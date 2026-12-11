// Runtime public configuration. The Kubernetes deployment injects
// NEXT_PUBLIC_BACKEND_URL and NEXT_PUBLIC_FRONTEND_URL into the container, so
// they are read when a request is served, never inlined at build time. The
// server reads process.env; the root route serialises the same values into
// `window.__TIMECALENDAR_ENV__` so browser code reads them synchronously.

export const PUBLIC_ENV_KEYS = [
  "NEXT_PUBLIC_BACKEND_URL",
  "NEXT_PUBLIC_FRONTEND_URL",
] as const

export type PublicEnvKey = (typeof PUBLIC_ENV_KEYS)[number]
export type PublicEnv = Record<PublicEnvKey, string>

export const PUBLIC_ENV_GLOBAL = "__TIMECALENDAR_ENV__"

declare global {
  interface Window {
    [PUBLIC_ENV_GLOBAL]?: Partial<PublicEnv>
  }
}

/** Reads the public env from the server process (Vite-style names as fallback). */
export const readServerPublicEnv = (
  source: Record<string, string | undefined> = process.env,
): PublicEnv => ({
  NEXT_PUBLIC_BACKEND_URL:
    source.NEXT_PUBLIC_BACKEND_URL ?? source.VITE_BACKEND_URL ?? "",
  NEXT_PUBLIC_FRONTEND_URL:
    source.NEXT_PUBLIC_FRONTEND_URL ?? source.VITE_FRONTEND_URL ?? "",
})

/** The public env on either side: process.env on the server, the injected script in the browser. */
export const readPublicEnv = (): PublicEnv => {
  if (typeof window === "undefined") return readServerPublicEnv()
  const injected = window[PUBLIC_ENV_GLOBAL] ?? {}
  return {
    NEXT_PUBLIC_BACKEND_URL: injected.NEXT_PUBLIC_BACKEND_URL ?? "",
    NEXT_PUBLIC_FRONTEND_URL: injected.NEXT_PUBLIC_FRONTEND_URL ?? "",
  }
}

export const getPublicEnv = (key: PublicEnvKey): string => readPublicEnv()[key]

/** The absolute site URL for a path, for canonical links, Open Graph and JSON-LD. */
export const siteUrl = (path = "") =>
  `${getPublicEnv("NEXT_PUBLIC_FRONTEND_URL")}${path}`

/**
 * The inline script that hands the public env to the browser. JSON is valid
 * JavaScript; `<` is escaped so a value can never close the script element, and
 * U+2028/U+2029 so older parsers do not read them as line terminators.
 */
export const publicEnvScript = (env: PublicEnv) =>
  `window.${PUBLIC_ENV_GLOBAL}=${JSON.stringify(env)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")}`
