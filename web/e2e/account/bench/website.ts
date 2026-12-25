import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"
import { getPerson } from "@timecalendar/client-core/sync"
import {
  KEYCLOAK_URL,
  admin,
  createRealm,
  createStudent,
  dropRealm,
} from "../../../../server/keycloak/tokens.mjs"
import { startHttps } from "../../session/https"
import { freePort, startAll, startProcess } from "./process"
import { startRealServer } from "./realServer"
import { forgetKeys, startWayToRedis } from "./redis"

// The built website with a sign-in and our real server behind it, for one
// Playwright worker: a realm of its own on the local login server, its own keys
// in Redis, and https in front, because WebKit refuses the cookies of the
// session over http.

/** Only for this file: the local secret of the realm file. */
const CLIENT_SECRET = "timecalendar-local-web-secret"

const start = async (slot: number, onStop: (stop: () => unknown) => void) => {
  const realm = await createRealm()
  onStop(() => dropRealm(realm))
  const issuer = `${KEYCLOAK_URL}/realms/${realm}`
  const server = await startRealServer(realm, slot, onStop)
  const wayToRedis = await startWayToRedis()
  onStop(() => forgetKeys(`${realm}:`))
  onStop(wayToRedis.stop)
  const port = await freePort()
  const https = await startHttps(port)
  onStop(() => {
    https.server.closeAllConnections()
    https.server.close()
  })
  const origin = `https://localhost:${https.port}`

  const [client] = await admin<{ id: string; redirectUris: string[] }[]>(
    "GET",
    `/${realm}/clients?clientId=app`,
  )
  if (!client) throw new Error("The realm file has no web client")
  await admin("PUT", `/${realm}/clients/${client.id}`, {
    ...client,
    redirectUris: [`${origin}/auth/callback`],
  })

  const app = await startProcess({
    name: "website",
    port,
    cwd: fileURLToPath(new URL("../../../", import.meta.url)),
    main: ".output/server/index.mjs",
    path: "/csp-report",
    env: {
      HOST: "127.0.0.1",
      VITE_BACKEND_URL: server.url,
      VITE_FRONTEND_URL: origin,
      VITE_ACCOUNT_SIGN_IN: "on",
      OIDC_ISSUER: issuer,
      OIDC_CLIENT_ID: "app",
      OIDC_CLIENT_SECRET: CLIENT_SECRET,
      WEB_SESSION_KEY: randomBytes(32).toString("base64"),
      REDIS_URL: `redis://127.0.0.1:${wayToRedis.port}`,
      REDIS_KEY_PREFIX: `${realm}:`,
    },
  })
  onStop(app.stop)

  return {
    origin,
    realm,
    server,
    redis: wayToRedis,
    /** All that the web server wrote. */
    output: app.output,
    /** Moves the clock of the web server, from the real time. */
    setClock: (clockOffset: number) => app.set({ clockOffset }),
    /** For the website. Our server keeps the keys it has read. */
    setLoginServerAway: (isLoginServerAway: boolean) =>
      app.set({ isLoginServerAway }),
    newStudent: async () => {
      const { id, email } = await createStudent({ realm })
      return { email, person: getPerson(issuer, id) }
    },
  }
}

/** `slot`: the `parallelIndex` of the worker. */
export const startSite = (slot: number) =>
  startAll((onStop) => start(slot, onStop))

export type Site = Awaited<ReturnType<typeof startSite>>
