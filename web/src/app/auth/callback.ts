import { createFileRoute } from "@tanstack/react-router"
import { getSessionServices } from "@/lib/session/services.server"
import { finishSignIn } from "@/lib/session/signIn.server"

export const Route = createFileRoute("/auth/callback")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const services = getSessionServices()
        return services
          ? finishSignIn(request, services)
          : new Response(null, { status: 404 })
      },
      ANY: () => new Response(null, { status: 405, headers: { Allow: "GET" } }),
    },
  },
})
