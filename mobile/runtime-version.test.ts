/** @jest-environment ./jest/node-environment.js */
import { PHONE_SYNC_FORMAT } from "@timecalendar/client-core/sync/format"
import { execFile } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"

import journal from "./src/db/migrations/meta/_journal.json"

// The runtime version is the hash that the command of the builds and of the updates
// gives. It must change with the shape of the data that this version writes.

const LAST_MIGRATION = journal.entries.at(-1)!.tag

/** What another version of the app would have in one of its files. */
type Change = { file: string; from: string; to: string }

const NOTHING: Change = { file: "none", from: "", to: "" }
const MIGRATION: Change = {
  file: "migrations/meta/_journal.json",
  from: LAST_MIGRATION,
  to: `${LAST_MIGRATION}_next`,
}
const FORMAT: Change = {
  file: "sync/format/index.ts",
  from: `PHONE_SYNC_FORMAT = ${PHONE_SYNC_FORMAT}`,
  to: `PHONE_SYNC_FORMAT = ${PHONE_SYNC_FORMAT + 1}`,
}

let folder: string
let preload: string
beforeAll(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "stored-data-"))
  preload = path.join(folder, "change.js")
  // The files of the project stay as they are: only what the command reads changes.
  fs.writeFileSync(
    preload,
    `const fs = require("node:fs")
     const { file, from, to } = JSON.parse(process.env.TEST_CHANGE)
     const read = fs.readFileSync
     fs.readFileSync = (path, ...rest) => {
       const content = read(path, ...rest)
       return String(path).endsWith(file) && typeof content === "string"
         ? content.replace(from, to)
         : content
     }`,
  )
})
afterAll(() => fs.rmSync(folder, { recursive: true }))

type Fingerprint = {
  hash: string
  sources: { id?: string; contents?: string }[]
}

async function readRuntime(
  platform: string,
  environment: Record<string, string>,
  change = NOTHING,
) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      require.resolve("expo-updates/bin/cli"),
      "fingerprint:generate",
      "--platform",
      platform,
    ],
    {
      cwd: __dirname,
      env: {
        ...process.env,
        ...environment,
        NODE_OPTIONS: `--require ${preload}`,
        TEST_CHANGE: JSON.stringify(change),
      },
      maxBuffer: 32 * 1024 * 1024,
    },
  )
  const { hash, sources } = JSON.parse(stdout) as Fingerprint
  const config = sources.find(({ id }) => id === "expoConfig")?.contents ?? "{}"
  const { extra } = JSON.parse(config) as { extra?: { storedData?: unknown } }
  return { hash, storedData: extra?.storedData }
}

const PRODUCTION = {
  APP_VARIANT: "production",
  OTA_CHANNEL: "production",
  BACKEND_ENVIRONMENT_CAPABILITY: "production",
}
const DEVELOPMENT = { APP_VARIANT: "development" }

describe.each(["ios", "android"])("the runtime version on %s", (platform) => {
  it("is another one for each new shape of the data", async () => {
    const runtimes = await Promise.all(
      [NOTHING, MIGRATION, FORMAT].map((change) =>
        readRuntime(platform, PRODUCTION, change),
      ),
    )
    expect(runtimes.map(({ storedData }) => storedData)).toEqual([
      { syncFormat: PHONE_SYNC_FORMAT, migration: LAST_MIGRATION },
      { syncFormat: PHONE_SYNC_FORMAT, migration: MIGRATION.to },
      { syncFormat: PHONE_SYNC_FORMAT + 1, migration: LAST_MIGRATION },
    ])
    expect(new Set(runtimes.map(({ hash }) => hash)).size).toBe(3)
  }, 60_000)

  it("stays the same for the development app", async () => {
    const [now, migrated] = await Promise.all(
      [NOTHING, MIGRATION].map((change) =>
        readRuntime(platform, DEVELOPMENT, change),
      ),
    )
    expect(now?.storedData).toBeUndefined()
    expect(migrated).toEqual(now)
  }, 60_000)
})
