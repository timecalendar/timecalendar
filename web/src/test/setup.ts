import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterAll, afterEach, beforeAll } from "vitest"
import { server } from "./msw"
// Initialises the app's i18next instance with all catalogs so unit tests render
// any namespace and language synchronously without route loaders.
import { i18n } from "@/lib/i18n"
import { registerAllLocales } from "./allLocales"

registerAllLocales(i18n)

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})
