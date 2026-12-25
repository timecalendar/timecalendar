import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { API_URL, DATABASE_URL, runSql, send, until } from "./phones"

// A real copy of the database of this checkout, and its restore as D11 asks: the copy fills
// a new database, which then takes the place of the old one.

const ROOT = path.join(__dirname, "../../..")
const OURS = /^timecalendar_worker_[0-9a-f]{12}$/

const run = (
  command: string,
  args: string[],
  options: { cwd?: string; env?: Record<string, string | undefined> } = {},
) =>
  execFileSync(command, args, {
    encoding: "utf8",
    ...options,
    env: { ...process.env, ...options.env } as NodeJS.ProcessEnv,
  }).trim()

const addressOf = (database: string) => {
  const url = new URL(DATABASE_URL)
  url.pathname = `/${database}`
  return url.href
}

/** One call is one transaction. */
const administer = (sql: string) =>
  run(
    "psql",
    [addressOf("postgres"), "-qAt", "-v", "ON_ERROR_STOP=1", "-c", sql],
    { env: { PGOPTIONS: "-c client_min_messages=warning" } },
  )

/** What `pnpm worker up` wrote on the database: whose it is. It must follow the name. */
let owner = ""

/**
 * The Postgres is shared by every checkout of the computer. Nothing is restored or dropped
 * unless `pnpm worker up` made this database for this very checkout.
 */
export function requireOwnDatabase(): string {
  const { hostname, pathname } = new URL(DATABASE_URL)
  const name = pathname.slice(1)
  if (!["localhost", "127.0.0.1"].includes(hostname) || !OURS.test(name))
    throw new Error(`${name} on ${hostname} is not a database of a worker env`)
  owner = administer(
    `SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = '${name}'`,
  )
  if ((JSON.parse(owner || "{}") as { root?: string }).root !== ROOT)
    throw new Error(`${name} belongs to another checkout`)
  return name
}

let folder: string | undefined
let copies = 0

/** `pg_dump`, while the server runs. */
export function takeCopy(): string {
  const name = requireOwnDatabase()
  folder ??= mkdtempSync(path.join(tmpdir(), "restore-rehearsal-"))
  const file = path.join(folder, `copy-${++copies}.dump`)
  run("pg_dump", ["-Fc", "--no-owner", "-f", file, addressOf(name)])
  return file
}

export function forgetCopies() {
  if (folder) rmSync(folder, { recursive: true })
  folder = undefined
}

/** The command of support, with the sentence that it gives to type back. */
function giveNewEpochs(database: string): string {
  const support = (...args: string[]) =>
    run("npm", ["run", "--silent", "support", "--", "new-epoch", ...args], {
      cwd: path.join(ROOT, "server"),
      env: { DATABASE_URL: addressOf(database), NODE_ENV: "development" },
    })
  const sentence = /--confirm "(.+)"/.exec(support())?.[1]
  if (!sentence) throw new Error("The command gave no sentence to type back")
  return support("--confirm", sentence)
}

/** The command, on the database that already serves the students. */
export const giveNewEpochsLate = () => giveNewEpochs(requireOwnDatabase())

/**
 * The server is not stopped: its connections are cut, and it finds the new database at its
 * next request. Returns what the command of support said, null when it was forgotten.
 */
export async function restore(
  copy: string,
  command: "with the command" | "command forgotten",
): Promise<string | null> {
  const name = requireOwnDatabase()
  const [restored, before] = [`${name}_restored`, `${name}_before`]
  administer(`DROP DATABASE IF EXISTS "${restored}" WITH (FORCE)`)
  administer(`CREATE DATABASE "${restored}"`)
  run("pg_restore", [
    "--no-owner",
    "--single-transaction",
    "-d",
    addressOf(restored),
    copy,
  ])
  const said = command === "with the command" ? giveNewEpochs(restored) : null

  administer(`ALTER DATABASE "${name}" WITH ALLOW_CONNECTIONS false`)
  try {
    administer(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}'`,
    )
    administer(
      `ALTER DATABASE "${name}" RENAME TO "${before}";
       ALTER DATABASE "${restored}" RENAME TO "${name}";
       COMMENT ON DATABASE "${name}" IS '${owner.replaceAll("'", "''")}'`,
    )
  } finally {
    administer(`ALTER DATABASE "${name}" WITH ALLOW_CONNECTIONS true`)
  }
  administer(`DROP DATABASE IF EXISTS "${before}" WITH (FORCE)`)
  await until("the server answers again", async () => {
    try {
      return (await send(`${API_URL}/health`)).status === 200
    } catch {
      return false
    }
  })
  return said
}

/** The live items that the server holds for this login, read in its database. */
export const readServer = (subject: string) =>
  JSON.parse(
    runSql(
      `SELECT coalesce(json_object_agg(kind || '/' || "recordId", fields), '{}')
       FROM sync_record JOIN account ON account.id = "accountId"
       WHERE subject = '${subject.replaceAll("'", "")}' AND "deletedAt" IS NULL`,
    ),
  ) as Record<string, Record<string, unknown>>
