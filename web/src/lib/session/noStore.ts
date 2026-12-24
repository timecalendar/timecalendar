/**
 * For every answer about an account: neither the browser nor the edge keeps it.
 * `vite.config.ts` adds it to the pages and routes.
 */
export const NO_STORE = {
  "Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "Cloudflare-CDN-Cache-Control": "no-store",
} as const
