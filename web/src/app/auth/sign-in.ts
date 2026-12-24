import { createFileRoute } from "@tanstack/react-router"
import { getSessionServices } from "@/lib/session/services.server"
import { beginSignIn } from "@/lib/session/signIn.server"

export const Route = createFileRoute("/auth/sign-in")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const services = getSessionServices()
        return services
          ? beginSignIn(request, services)
          : new Response(null, { status: 404 })
      },
      ANY: () => new Response(null, { status: 405, headers: { Allow: "GET" } }),
    },
  },
})
