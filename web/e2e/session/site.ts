import { execFileSync, spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { request as httpRequest } from "node:http"
import { createServer as createHttpsServer } from "node:https"
import {
  connect,
  createServer as createTcpServer,
  type AddressInfo,
  type Server,
  type Socket,
} from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { getPerson } from "@timecalendar/client-core/sync"
import { Redis } from "ioredis"
import {
  KEYCLOAK_URL,
  admin,
  createRealm,
  createStudent,
  dropRealm,
} from "../../../server/keycloak/tokens.mjs"
import { startAccountRoutes } from "./accountRoutes"

// The built website with a sign-in, for one Playwright worker: a realm of its
// own on the local login server, its own keys in Redis, and https in front,
// because WebKit refuses the cookies of the session over http.

const REDIS_PORT = Number(process.env.TIMECALENDAR_REDIS_PORT ?? 37292)
/** Only for this file: the local secret of the realm file. */
const CLIENT_SECRET = "timecalendar-local-web-secret"

const listen = async (server: Server) => {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  )
  return (server.address() as AddressInfo).port
}

const freePort = async () => {
  const server = createTcpServer()
  const port = await listen(server)
  await new Promise((resolve) => server.close(resolve))
  return port
}

const newCertificate = () => {
  const directory = mkdtempSync(join(tmpdir(), "web-session-e2e-"))
  const [key, cert] = [join(directory, "key.pem"), join(directory, "cert.pem")]
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost",
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { stdio: "ignore" },
  )
  const certificate = { key: readFileSync(key), cert: readFileSync(cert) }
  rmSync(directory, { recursive: true })
  return certificate
}

/** Ends https, as the proxy in front of the real website does. */
const startHttps = async (appPort: number) => {
  const server = createHttpsServer(newCertificate(), (request, response) => {
    const { method, url, headers } = request
    const toApp = httpRequest(
      { host: "127.0.0.1", port: appPort, method, path: url, headers },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(response)
      },
    )
    toApp.on("error", () => response.destroy())
    request.pipe(toApp)
  })
  return { server, port: await listen(server) }
}

/** The way to Redis, that a test can close and open again. */
const startWayToRedis = async () => {
  const sockets = new Set<Socket>()
  let isOpen = true
  const server = createTcpServer((client) => {
    if (!isOpen) return void client.destroy()
    const redis = connect(REDIS_PORT, "127.0.0.1")
    for (const [socket, other] of [
      [client, redis],
      [redis, client],
    ] as const) {
      sockets.add(socket)
      socket.on("error", () => other.destroy())
      socket.on("close", () => {
        sockets.delete(socket)
        other.destroy()
      })
      socket.pipe(other)
    }
  })
  return {
    server,
    port: await listen(server),
    close: () => {
      isOpen = false
      for (const socket of sockets) socket.destroy()
    },
    open: () => {
      isOpen = true
    },
  }
}

const forgetSessions = async (prefix: string) => {
  const redis = new Redis(REDIS_PORT, "127.0.0.1")
  const keys = await redis.keys(`${prefix}*`)
  if (keys.length) await redis.del(keys)
  redis.disconnect()
}

/** Whether the local login server runs: `pnpm worker up` starts it. */
export const hasLoginServer = () =>
  fetch(`${KEYCLOAK_URL}/realms/master`).then(
    ({ ok }) => ok,
    () => false,
  )

export async function startSite() {
  const appPort = await freePort()
  const accounts = await startAccountRoutes()
  const wayToRedis = await startWayToRedis()
  const https = await startHttps(appPort)
  const origin = `https://localhost:${https.port}`

  const realm = await createRealm()
  const [client] = await admin<{ id: string }[]>(
    "GET",
    `/${realm}/clients?clientId=app`,
  )
  if (!client) throw new Error("The realm file has no web client")
  await admin("PUT", `/${realm}/clients/${client.id}`, {
    ...client,
    redirectUris: [`${origin}/auth/callback`],
  })

  let output = ""
  const app = spawn(
    process.execPath,
    ["--import", "./e2e/session/clock.ts", ".output/server/index.mjs"],
    {
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      env: {
        PATH: process.env.PATH,
        HOST: "127.0.0.1",
        PORT: String(appPort),
        VITE_BACKEND_URL: accounts.url,
        VITE_FRONTEND_URL: origin,
        OIDC_ISSUER: `${KEYCLOAK_URL}/realms/${realm}`,
        OIDC_CLIENT_ID: "app",
        OIDC_CLIENT_SECRET: CLIENT_SECRET,
        WEB_SESSION_KEY: randomBytes(32).toString("base64"),
        REDIS_URL: `redis://127.0.0.1:${wayToRedis.port}`,
        REDIS_KEY_PREFIX: `${realm}:`,
      },
    },
  )
  for (const stream of [app.stdout, app.stderr])
    stream?.on("data", (chunk: Buffer) => {
      output += chunk.toString()
    })
  const isUp = () =>
    fetch(`http://127.0.0.1:${appPort}/csp-report`, {
      signal: AbortSignal.timeout(1000),
    }).then(
      () => true,
      () => false,
    )
  while (!(await isUp())) {
    if (app.exitCode !== null) throw new Error(`No web server: ${output}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }

  return {
    origin,
    /** The address without https in front. */
    plainOrigin: `http://127.0.0.1:${appPort}`,
    accounts,
    redis: wayToRedis,
    /** All that the web server wrote. */
    output: () => output,
    /** Moves the clock of the web server, from the real time. */
    setClock: (clockOffset: number) =>
      new Promise<void>((resolve) => {
        app.once("message", () => resolve())
        app.send({ clockOffset })
      }),
    newStudent: async () => {
      const { id, email } = await createStudent({ realm })
      return { email, person: getPerson(`${KEYCLOAK_URL}/realms/${realm}`, id) }
    },
    stop: async () => {
      app.kill()
      https.server.closeAllConnections()
      https.server.close()
      wayToRedis.close()
      wayToRedis.server.close()
      accounts.stop()
      await Promise.all([forgetSessions(`${realm}:`), dropRealm(realm)])
    },
  }
}

export type Site = Awaited<ReturnType<typeof startSite>>
