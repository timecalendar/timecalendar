#!/usr/bin/env node
// Plays the rehearsals of a server restore on the environment of this checkout. See README.md.
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

const NAMES = ["ahead", "twice", "forgotten"]
const mobile = path.join(import.meta.dirname, "../..")
const names = process.argv.slice(2)
const stop = (message) => {
  console.error(message)
  process.exit(1)
}

if (names.some((name) => !NAMES.includes(name)))
  stop(
    `Usage: rehearse-restore.mjs [${NAMES.join("] [")}]. All three without a name.`,
  )

// The address of the database comes from this checkout alone, never from the shell.
const file = path.join(mobile, "../.worker/runtime.json")
const env = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null
if (env?.status !== "running")
  stop("Start the environment first: pnpm worker up")

const git = spawnSync("git", ["log", "-1", "--format=%h"], { encoding: "utf8" })
console.log(`${new Date().toISOString()}, commit ${git.stdout.trim()}`)
const { status } = spawnSync(
  "pnpm",
  [
    "exec",
    "jest",
    "--config",
    "tools/two-phones/jest.config.js",
    "--runInBand",
    "--silent",
    "tools/two-phones/restore.e2e-spec.ts",
    "-t",
    `^(${(names.length > 0 ? names : NAMES).join("|")}):`,
  ],
  {
    cwd: mobile,
    stdio: "inherit",
    env: {
      ...process.env,
      API_URL: env.services.backend.url,
      DATABASE_URL: env.resources.db.url,
    },
  },
)
process.exit(status ?? 1)
