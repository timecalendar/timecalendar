import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { connect } from "node:net"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import type { FullConfig } from "@playwright/test"
import { KEYCLOAK_URL } from "../../../../server/keycloak/tokens.mjs"
import { createDatabases } from "./postgres"

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url))

const answers = (port: string) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(Number(port), "localhost")
    socket.on("connect", () => {
      socket.destroy()
      resolve(true)
    })
    const isDown = () => {
      socket.destroy()
      resolve(false)
    }
    socket.on("error", isDown)
    // Some computers let a closed port time out.
    socket.setTimeout(5000, isDown)
  })

const missing = async () => {
  const { TIMECALENDAR_POSTGRES_PORT, TIMECALENDAR_REDIS_PORT } = process.env
  const up = {
    Postgres: await answers(TIMECALENDAR_POSTGRES_PORT ?? "37291"),
    Redis: await answers(TIMECALENDAR_REDIS_PORT ?? "37292"),
    "the login server": await fetch(`${KEYCLOAK_URL}/realms/master`, {
      signal: AbortSignal.timeout(5000),
    }).then(
      ({ ok }) => ok,
      () => false,
    ),
  }
  return Object.entries(up).flatMap(([name, isUp]) => (isUp ? [] : [name]))
}

/** What the workers share: a fake key, a folder, and the databases they take in turn. */
export default async function globalSetup({ workers }: FullConfig) {
  const absent = await missing()
  if (absent.length > 0)
    throw new Error(
      `${absent.join(", ")} must run: \`pnpm worker up\` starts them.`,
    )
  // The built server finds one of its packages only there: ci/e2e-server.sh.
  process.env.ACCOUNT_E2E_NODE_PATH = execFileSync(
    "pnpm",
    ["exec", "node", "-p", 'process.env.NODE_PATH ?? ""'],
    { cwd: join(ROOT, "server"), encoding: "utf8" },
  ).trim()
  const directory = mkdtempSync(join(tmpdir(), "account-e2e-"))
  process.env.ACCOUNT_E2E_DIRECTORY = directory
  const key = join(directory, "firebase.json")
  execFileSync("bash", [join(ROOT, "ci/generate-dummy-firebase-key.sh"), key])
  // The server reads it from its own folder.
  process.env.ACCOUNT_E2E_FIREBASE_KEY = relative(join(ROOT, "server"), key)
  const dropDatabases = await createDatabases(workers)
  return async () => {
    rmSync(directory, { recursive: true })
    await dropDatabases()
  }
}
