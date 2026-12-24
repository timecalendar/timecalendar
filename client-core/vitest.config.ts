import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const stub = (name: string) =>
  fileURLToPath(new URL(`./test/phone-stubs/${name}.ts`, import.meta.url))

export default defineConfig({
  // Otherwise Vite reads the phone's tsconfig.json for the phone's files, which
  // extends a package that only an install of the phone provides.
  tsconfig: "tsconfig.json",
  // The phone's rule files import its storage, its database and its libraries:
  // phone.test.ts and events.test.ts read the rules alone.
  resolve: {
    alias: {
      "@/storage": stub("storage"),
      "@/db": stub("db"),
      "@/features/personal-events/data": stub("personal-events"),
      "date-fns-tz": stub("date-fns-tz"),
    },
  },
  test: { include: ["test/**/*.test.ts"] },
})
