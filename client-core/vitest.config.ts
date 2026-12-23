import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const stub = (name: string) =>
  fileURLToPath(new URL(`./test/phone-stubs/${name}.ts`, import.meta.url))

export default defineConfig({
  // The phone's rule files import its storage and database: phone.test.ts reads
  // the rules alone.
  resolve: { alias: { "@/storage": stub("storage"), "@/db": stub("db") } },
  test: { include: ["test/**/*.test.ts"] },
})
