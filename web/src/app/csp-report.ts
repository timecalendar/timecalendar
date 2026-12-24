import { createFileRoute } from "@tanstack/react-router"
import { countReport } from "@/lib/content-policy-reports"

export const Route = createFileRoute("/csp-report")({
  server: {
    handlers: {
      POST: ({ request }) => countReport(request),
      ANY: () =>
        new Response(null, { status: 405, headers: { Allow: "POST" } }),
    },
  },
})
