import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const stub = (name: string) =>
  fileURLToPath(new URL(`./test/phone-stubs/${name}.ts`, import.meta.url))

export default defineConfig({
  // Otherwise Vite reads the phone's tsconfig.json for the phone's files, which
  // extends a package that only an install of the phone provides.
  tsconfig: "tsconfig.json",
  // The phone's files import its database and its libraries: events.test.ts
  // reads the rules alone.
  resolve: {
    alias: {
      "@/features/personal-events/data": stub("personal-events"),
      "date-fns-tz": stub("date-fns-tz"),
    },
  },
  test: { include: ["test/**/*.test.ts"] },
})
