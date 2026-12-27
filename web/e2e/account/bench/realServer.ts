import { randomBytes } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { KEYCLOAK_URL } from "../../../../server/keycloak/tokens.mjs"
import { databaseUrl, takeDatabase } from "./postgres"
import { freePort, startProcess } from "./process"
import { forgetKeys, REDIS_URL } from "./redis"
import { startWay } from "./way"

// Our real server, built, for one worker: a database, Redis keys and a folder of
// its own.

const SERVER = new URL("../../../../server/", import.meta.url)

/** The rows of `feature_flag` that pause something. */
export type Switch = "account-sync" | "account-creation"

export async function startRealServer(
  realm: string,
  slot: number,
  onStop: (stop: () => unknown) => void,
) {
  const database = await takeDatabase(slot)
  onStop(database.end)
  const { name, query } = database
  onStop(() => forgetKeys(`${name}:`))
  const port = await freePort()
  const server = await startProcess({
    name: "server",
    port,
    // It writes the export guides in the folder where it starts. Two servers in
    // one folder stop each other: `version_exists`.
    cwd: mkdtempSync(join(process.env.ACCOUNT_E2E_DIRECTORY ?? "", "server-")),
    main: fileURLToPath(new URL("dist/main.js", SERVER)),
    path: "/health",
    env: {
      // Set by globalSetup.
      NODE_PATH: process.env.ACCOUNT_E2E_NODE_PATH ?? "",
      SERVICE_ACCOUNT_KEY_PATH: process.env.ACCOUNT_E2E_FIREBASE_KEY ?? "",
      // It opens the calendar links of this computer, and has the test feed.
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl(name),
      RUN_MIGRATIONS: "true",
      REDIS_URL,
      REDIS_KEY_PREFIX: name,
      ACCOUNT_SWITCHES_DEFAULT: "true",
      OIDC_ISSUER: `${KEYCLOAK_URL}/realms/${realm}`,
      OIDC_AUDIENCE: "app",
      OIDC_CLIENTS: "app,timecalendar-mobile",
      KEYCLOAK_ADMIN_URL: KEYCLOAK_URL,
      KEYCLOAK_ADMIN_CLIENT_ID: "account-deletion",
      // Public, and only for the local login server.
      KEYCLOAK_ADMIN_CLIENT_SECRET: "timecalendar-local-deletion-secret",
      ACCOUNT_DELETION_HASH_KEY: randomBytes(32).toString("base64"),
    },
  })
  onStop(server.stop)
  const way = await startWay(port)
  onStop(way.stop)

  /** Our server looks at a switch again within 5 seconds: wait until it has. */
  const untilSwitched = async (areOn: Record<Switch, boolean>) => {
    const deadline = Date.now() + 15_000
    for (;;) {
      const response = await fetch(`${server.url}/v1/client-configuration`, {
        headers: { "TimeCalendar-Client": "TimeCalendar/1 (web)" },
      })
      const { sync, newAccounts } = (await response.json()) as {
        sync: { enabled: boolean }
        newAccounts: { enabled: boolean }
      }
      if (
        sync.enabled === areOn["account-sync"] &&
        newAccounts.enabled === areOn["account-creation"]
      )
        return
      if (Date.now() > deadline) throw new Error("The switch did not move")
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  const areOn = { "account-sync": true, "account-creation": true }

  return {
    /** Where the website and the phones find it. */
    url: way.url,
    way,
    output: server.output,
    set: server.set,
    query,
    /** What our server holds for an account, deleted items too. */
    recordsOf: (account: string | null) =>
      query<{ kind: string; version: string }>(
        `SELECT kind, version FROM sync_record WHERE "accountId" = $1`,
        [account],
      ),
    /** As a restore from a copy made before the account was started. */
    restoreWithout: (account: string | null) =>
      query("DELETE FROM account WHERE id = $1", [account]),
    /** Pauses something for everybody, until `resume`. */
    pause: async (key: Switch) => {
      areOn[key] = false
      await query(
        `INSERT INTO feature_flag (key, name, enabled) VALUES ($1, $1, false)
         ON CONFLICT (key) DO UPDATE SET enabled = false`,
        [key],
      )
      await untilSwitched(areOn)
    },
    resume: async () => {
      if (Object.values(areOn).every(Boolean)) return
      areOn["account-sync"] = areOn["account-creation"] = true
      await query("DELETE FROM feature_flag")
      await untilSwitched(areOn)
    },
    /** As after a minute without a request, for the limits of each student. */
    forgetRequests: () => forgetKeys(`${name}:rl:`),
    /** The link of a school file, and the way to change it (`test-feed`). */
    feed: (feed: string) => {
      const path = `${server.url}/__e2e/ical/feeds/${feed}`
      return {
        url: `${path}.ics`,
        publish: async (version: string) => {
          const { ok } = await fetch(`${path}/version/${version}`, {
            method: "PUT",
          })
          if (!ok) throw new Error(`No version ${version}`)
        },
      }
    },
  }
}

export type RealServer = Awaited<ReturnType<typeof startRealServer>>
