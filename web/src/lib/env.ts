// Runtime public configuration. The Kubernetes deployment injects
// VITE_BACKEND_URL and VITE_FRONTEND_URL into the container, so they are read
// when a request is served, never inlined at build time. The server reads
// process.env; the root route serialises the same values into
// `window.__TIMECALENDAR_ENV__` so browser code reads them synchronously.
//
// The deployment used to inject NEXT_PUBLIC_BACKEND_URL and
// NEXT_PUBLIC_FRONTEND_URL. Both are still accepted as fallbacks, on the server
// and in an injected script rendered by an older pod, so a rollout or an
// environment that has not switched names keeps working.

export const PUBLIC_ENV_KEYS = [
  "VITE_BACKEND_URL",
  "VITE_FRONTEND_URL",
] as const

export type PublicEnvKey = (typeof PUBLIC_ENV_KEYS)[number]
export type PublicEnv = Record<PublicEnvKey, string> & {
  /** Offers the account. Any other value is off, and then it is not sent. */
  VITE_ACCOUNT_SIGN_IN?: "on"
}

/** The former name of each key, read only when the canonical one is unset. */
export const LEGACY_PUBLIC_ENV_KEYS = {
  VITE_BACKEND_URL: "NEXT_PUBLIC_BACKEND_URL",
  VITE_FRONTEND_URL: "NEXT_PUBLIC_FRONTEND_URL",
} as const satisfies Record<PublicEnvKey, string>

type LegacyPublicEnvKey = (typeof LEGACY_PUBLIC_ENV_KEYS)[PublicEnvKey]

export const PUBLIC_ENV_GLOBAL = "__TIMECALENDAR_ENV__"

declare global {
  interface Window {
    [PUBLIC_ENV_GLOBAL]?: Partial<
      Record<PublicEnvKey | LegacyPublicEnvKey | "VITE_ACCOUNT_SIGN_IN", string>
    >
  }
}

/** The canonical value, else the legacy one, else an empty string. */
const resolvePublicEnv = (
  source: Partial<Record<string, string | undefined>>,
): PublicEnv => {
  const pick = (key: PublicEnvKey) =>
    source[key] || source[LEGACY_PUBLIC_ENV_KEYS[key]] || ""
  return {
    VITE_BACKEND_URL: pick("VITE_BACKEND_URL"),
    VITE_FRONTEND_URL: pick("VITE_FRONTEND_URL"),
    ...(source.VITE_ACCOUNT_SIGN_IN === "on" && { VITE_ACCOUNT_SIGN_IN: "on" }),
  }
}

/** Reads the public env from the server process (legacy NEXT_PUBLIC_* names as fallback). */
export const readServerPublicEnv = (
  source: Record<string, string | undefined> = process.env,
): PublicEnv => resolvePublicEnv(source)

/** The public env on either side: process.env on the server, the injected script in the browser. */
export const readPublicEnv = (): PublicEnv => {
  if (typeof window === "undefined") return readServerPublicEnv()
  return resolvePublicEnv(window[PUBLIC_ENV_GLOBAL] ?? {})
}

export const getPublicEnv = (key: PublicEnvKey): string => readPublicEnv()[key]

/**
 * The backend URL for API requests. On the server, prefers the cluster-internal
 * `BACKEND_INTERNAL_URL` when set so SSR pods talk to the API Service directly
 * without hairpinning through the public ingress and TLS; in the browser (or
 * when unset), falls back to `VITE_BACKEND_URL`.
 */
export const getBackendUrl = (): string => {
  if (typeof window === "undefined") {
    const internal = process.env.BACKEND_INTERNAL_URL?.trim()
    if (internal) return internal
  }
  return getPublicEnv("VITE_BACKEND_URL")
}

/** The sign-in switch of the website: off unless the deployment says "on". */
export const isAccountOffered = () =>
  readPublicEnv().VITE_ACCOUNT_SIGN_IN === "on"

/** The absolute site URL for a path, for canonical links, Open Graph and JSON-LD. */
export const siteUrl = (path = "") =>
  `${getPublicEnv("VITE_FRONTEND_URL")}${path}`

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
