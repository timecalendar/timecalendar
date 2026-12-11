import { createFileRoute, redirect } from "@tanstack/react-router"

// A shared calendar link (`/c/<token>`) opens the workspace with the import
// dialog prefilled. The token moves to the fragment, which browsers never send
// back to a server.
export const Route = createFileRoute("/c/$token")({
  beforeLoad: ({ params }) => {
    const token = /^[A-Za-z0-9_-]{6,128}$/.test(params.token)
      ? params.token
      : undefined
    throw redirect({
      to: "/app",
      hash: token ? `import=${token}` : undefined,
      replace: true,
    })
  },
})
