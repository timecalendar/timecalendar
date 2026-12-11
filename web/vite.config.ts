import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { nitro } from "nitro/vite"
import { defineConfig, loadEnv } from "vite"

export default defineConfig(({ mode }) => {
  // `.env.local` uses the deployment's variable names (VITE_*, or the legacy
  // NEXT_PUBLIC_* ones): the server reads them from process.env at request
  // time, exactly like the container does in Kubernetes, so the dev server
  // copies them there.
  const fileEnv = loadEnv(mode, import.meta.dirname, ["VITE_", "NEXT_PUBLIC_"])
  for (const [key, value] of Object.entries(fileEnv)) process.env[key] ??= value

  return {
    server: { port: 3006, strictPort: true },
    resolve: { tsconfigPaths: true },
    // The generated API client is CommonJS: pre-bundle it for the browser.
    optimizeDeps: { include: ["@timecalendar/api-client"] },
    plugins: [
      tanstackStart({
        router: { routeFileIgnorePattern: "\\.(test|stories)\\." },
      }),
      nitro({
        // Baseline response headers for every route, set by the app so they
        // hold behind any ingress or none. A route rule *overrides* the
        // headers a route sets itself, so only headers no route sets belong
        // here: a Referrer-Policy would replace the shared timetable's
        // `no-referrer` (`/c/$token`), and browsers already default to
        // strict-origin-when-cross-origin.
        routeRules: {
          "/**": { headers: { "X-Content-Type-Options": "nosniff" } },
        },
      }),
      viteReact(),
    ],
  }
})
