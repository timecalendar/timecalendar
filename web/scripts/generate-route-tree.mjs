// Writes src/routeTree.gen.ts without starting Vite, so typecheck and lint see
// the route tree `vite dev` and `vite build` generate. The footer is the one the
// TanStack Start plugin appends: it registers the router and SSR with Start.
import { resolve } from "node:path"
import { Generator, getConfig } from "@tanstack/router-generator"

const root = resolve(import.meta.dirname, "..")

const config = getConfig(
  {
    target: "react",
    routesDirectory: "./src/routes",
    generatedRouteTree: "./src/routeTree.gen.ts",
    routeFileIgnorePattern: "\\.(test|stories)\\.",
    routeTreeFileFooter: [
      [
        "import type { getRouter } from './router.tsx'",
        "import type { createStart } from '@tanstack/react-start'",
        "declare module '@tanstack/react-start' {",
        "  interface Register {",
        "    ssr: true",
        "    router: Awaited<ReturnType<typeof getRouter>>",
        "  }",
        "}",
      ].join("\n"),
    ],
  },
  root,
)

await new Generator({ config, root }).run()
