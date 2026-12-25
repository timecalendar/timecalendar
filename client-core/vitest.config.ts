import { defineConfig } from "vitest/config"

export default defineConfig({
  // Otherwise Vite reads the phone's tsconfig.json for the phone's file that
  // tasks.test.ts reads, which extends a package that only an install of the phone
  // provides.
  tsconfig: "tsconfig.json",
  test: { include: ["test/**/*.test.ts"] },
})
