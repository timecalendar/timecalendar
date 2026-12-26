import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { API_URL, DATABASE_URL, runSql, send, until } from "./phones"
import type { Report } from "./rehearsal"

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

type History = {
  epoch: string
  version: number
  restores: { epoch: string; position: number }[]
}

const readHistories = (database: string) =>
  JSON.parse(
    run("psql", [
      addressOf(database),
      "-qAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `SELECT coalesce(json_object_agg(id, json_build_object(
         'epoch', epoch, 'version', version, 'restores', restores)), '{}') FROM account`,
    ]),
  ) as Record<string, History>

const UNCHANGED = "nothing changed"
const NEW_EPOCH = "a new epoch, and the old one in the list with its counter"

function compareHistories(copied: History, now: History | undefined): string {
  if (JSON.stringify(now) === JSON.stringify(copied)) return UNCHANGED
  const { epoch, version, restores } = copied
  const isNew =
    now !== undefined &&
    now.epoch !== epoch &&
    now.version === version &&
    JSON.stringify(now.restores.map((one) => [one.epoch, one.position])) ===
      JSON.stringify(
        [...restores, { epoch, position: version }].map((one) => [
          one.epoch,
          one.position,
        ]),
      )
  return isNew ? NEW_EPOCH : `something else: ${JSON.stringify(now)}`
}

/** Drops what this very run made, and nothing it finds. */
const drop = (database: string) =>
  administer(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`)

/**
 * One transaction: stopped at any moment, it leaves the old database in its place and open.
 * The rename keeps new connections out, but one can come just before it. Then it fails,
 * and is tried again.
 */
function swap(name: string, restored: string, before: string) {
  for (let tries = 5; ; tries -= 1)
    try {
      administer(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}';
         ALTER DATABASE "${name}" RENAME TO "${before}";
         ALTER DATABASE "${restored}" RENAME TO "${name}";
         COMMENT ON DATABASE "${name}" IS '${owner.replaceAll("'", "''")}'`,
      )
      return
    } catch (error) {
      if (tries === 1) throw error
    }
}

/** Every phone is closed: what the accounts say now is the work of the command alone. */
function checkHistories(
  { check }: Pick<Report, "check">,
  before: Record<string, History>,
  hasRun: boolean,
) {
  const now = readHistories(requireOwnDatabase())
  const found = Object.entries(before).map(([id, was]) =>
    compareHistories(was, now[id]),
  )
  check(
    `epoch, counter and restores of the ${found.length} accounts, before a phone opens`,
    hasRun ? NEW_EPOCH : UNCHANGED,
    [...new Set(found)].join("; "),
  )
}

/** The command, on the database that already serves the students. */
export function giveNewEpochsLate(report: Pick<Report, "check">) {
  const name = requireOwnDatabase()
  const before = readHistories(name)
  giveNewEpochs(name)
  checkHistories(report, before, true)
}

/**
 * The server is not stopped: its connections are cut, and it finds the new database at its
 * next request.
 */
export async function restore(
  report: Pick<Report, "check">,
  copy: string,
  command: "with the command" | "command forgotten",
): Promise<void> {
  const name = requireOwnDatabase()
  const id = randomBytes(4).toString("hex")
  const [restored, before] = [`${name}_restored_${id}`, `${name}_before_${id}`]
  administer(`CREATE DATABASE "${restored}"`)
  let mine = restored
  let copied: Record<string, History>
  try {
    run("pg_restore", [
      "--no-owner",
      "--single-transaction",
      "-d",
      addressOf(restored),
      copy,
    ])
    copied = readHistories(restored)
    if (command === "with the command") giveNewEpochs(restored)
    swap(name, restored, before)
    mine = before
  } finally {
    drop(mine)
  }
  await until("the server answers again", async () => {
    try {
      return (await send(`${API_URL}/health`)).status === 200
    } catch {
      return false
    }
  })
  checkHistories(report, copied, command === "with the command")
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

/** The link of each calendar that the server follows for this login. */
export const readLinks = (subject: string) =>
  JSON.parse(
    runSql(
      `SELECT coalesce(json_object_agg("subscriptionId", token), '{}')
       FROM account_calendar JOIN account ON account.id = "accountId"
       JOIN calendar ON calendar.id = "calendarId"
       WHERE subject = '${subject.replaceAll("'", "")}' AND account_calendar."deletedAt" IS NULL`,
    ),
  ) as Record<string, string>
