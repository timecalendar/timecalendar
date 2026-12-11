import { setupServer } from "msw/node"

/**
 * The MSW server every Vitest file shares. It starts with no handlers; a test
 * registers the ones it needs with `server.use(...)`, and they are cleared
 * after each test (see setup.ts). Unhandled requests fail the test.
 */
export const server = setupServer()
