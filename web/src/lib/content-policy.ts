import { createIsomorphicFn } from "@tanstack/react-start"

// The Content Security Policy of every HTML page: the browser runs only the
// scripts this site serves or marks with the nonce of the answer, so markup
// injected in a page cannot run anything.

/** Where a browser posts what it blocked (src/app/csp-report.ts). */
export const CONTENT_POLICY_REPORT_PATH = "/csp-report"

/** The public buckets that hold the school logos, one per environment. */
const SCHOOL_LOGO_ORIGINS = [
  "https://timecalendar-dev-public.fra1.digitaloceanspaces.com",
  "https://timecalendar-preprod-public.fra1.digitaloceanspaces.com",
  "https://timecalendar-public.fra1.digitaloceanspaces.com",
]

/** Cryptographic 128-bit base64 nonce for CSP and inline scripts. */
export const generateNonce = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))

/** A new nonce on the server; the browser reads its own from the page. */
export const createNonce = createIsomorphicFn().server(generateNonce)

/**
 * The origin of a configured URL, or nothing. URL keeps `;` and `,` in a host
 * name, and either would end the directive, so only plain hosts pass.
 */
const plainOrigin = (value: string) => {
  const origin = URL.canParse(value) ? new URL(value).origin : ""
  return /^https?:\/\/[a-z0-9.-]+(:\d+)?$/.test(origin) ? [origin] : []
}

export const contentPolicy = ({
  nonce,
  backendUrl,
  hotReload,
}: {
  nonce: string
  backendUrl: string
  /** Only for the development server, whose hot reload needs a web socket. */
  hotReload: boolean
}) =>
  Object.entries({
    "default-src": ["'none'"],
    // 'self' covers the lazy chunks, and the script that Cloudflare adds under
    // /cdn-cgi/ to show the mail addresses it hides in the HTML.
    "script-src": ["'self'", `'nonce-${nonce}'`],
    // MUI writes style elements and style attributes. A nonce here would make
    // browsers ignore 'unsafe-inline'.
    "style-src": ["'self'", "'unsafe-inline'"],
    // data: for the small images and fonts that the build inlines.
    "img-src": ["'self'", "data:", ...SCHOOL_LOGO_ORIGINS],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      ...plainOrigin(backendUrl),
      ...(hotReload ? ["ws:"] : []),
    ],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    // Deprecated in favour of report-to, but the only one that Chromium,
    // Firefox and Safari all send, and at once.
    "report-uri": [CONTENT_POLICY_REPORT_PATH],
  })
    .map(([directive, sources]) => `${directive} ${sources.join(" ")}`)
    .join("; ")
