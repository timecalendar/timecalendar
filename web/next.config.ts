import type { NextConfig } from "next"
import path from "node:path"

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // The web app consumes the `@timecalendar/api-client` workspace package,
  // which lives outside `web/` (in `../openapi/javascript`). Turbopack would
  // otherwise infer the workspace root from the nearest lockfile and refuse to
  // resolve modules outside it. Pin the root to the monorepo directory so the
  // api-client resolves both locally and in the Docker build.
  turbopack: {
    root: path.join(__dirname, ".."),
  },
  // Shared timetables (/c/<token>) are private-by-link. The header backs up
  // the page's robots meta for crawlers that skip HTML, and no-referrer keeps
  // the tokenized URL out of Referer headers sent to other sites.
  headers: () =>
    Promise.resolve([
      {
        source: "/c/:token*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ]),
}

export default nextConfig
