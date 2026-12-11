import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { nitro } from "nitro/vite"
import { defineConfig, loadEnv } from "vite"

export default defineConfig(({ mode }) => {
  // `.env.local` keeps the deployment's variable names (NEXT_PUBLIC_*): the
  // server reads them from process.env at request time, exactly like the
  // container does in Kubernetes, so the dev server copies them there.
  const fileEnv = loadEnv(mode, import.meta.dirname, ["NEXT_PUBLIC_", "VITE_"])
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
      nitro(),
      viteReact(),
    ],
  }
})
