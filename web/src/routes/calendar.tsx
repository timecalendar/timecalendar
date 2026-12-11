import { createFileRoute, redirect } from "@tanstack/react-router"

// The workspace's former address.
export const Route = createFileRoute("/calendar")({
  beforeLoad: () => {
    throw redirect({ to: "/app", statusCode: 301 })
  },
})
