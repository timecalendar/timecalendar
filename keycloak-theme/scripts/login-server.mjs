/**
 * A login server with this theme, next to the one that all checkouts share.
 *   node scripts/login-server.mjs        builds the theme and starts it
 *   node scripts/login-server.mjs down   removes it
 * The theme is built in Docker, so nobody needs Maven.
 */
import { execFileSync } from "node:child_process"
import { mkdirSync } from "node:fs"
import { fileURLToPath } from "node:url"

const repository = fileURLToPath(new URL("../..", import.meta.url))
const ports = {
  TIMECALENDAR_KEYCLOAK_PORT: "39293",
  TIMECALENDAR_MAILBOX_PORT: "39294",
  TIMECALENDAR_STAND_INS_PORT: "39295",
}
const docker = (...args) =>
  execFileSync("docker", args, {
    cwd: repository,
    env: { ...ports, ...process.env },
    stdio: ["inherit", "pipe", "inherit"],
    encoding: "utf8",
  }).trim()
const compose = (...args) =>
  docker(
    ...["compose", "--project-name", "timecalendar-login-theme"],
    ...["--file", "server/docker-compose.worker.yml"],
    ...["--file", "keycloak-theme/compose.yaml"],
    ...["--profile", "login", ...args],
  )

if (process.argv[2] === "down") {
  compose("down", "--volumes")
} else {
  const image = "timecalendar-keycloak-theme:local"
  const jar = "timecalendar-keycloak-theme.jar"
  console.log("Building the theme (a few minutes the first time)...")
  docker("build", "--file", "keycloak-theme/Dockerfile", "--tag", image, ".")
  mkdirSync(`${repository}/keycloak-theme/dist_keycloak`, { recursive: true })
  // The image holds one file and no program: a container is made, never run.
  const container = docker("create", image, "none")
  docker("cp", `${container}:/${jar}`, `keycloak-theme/dist_keycloak/${jar}`)
  docker("rm", container)
  compose("up", "--detach", "--force-recreate", "keycloak")

  const { env } = process
  const port = (name) => env[name] ?? ports[name]
  console.log(`
In a minute (administration: admin / admin):
  sign in   http://localhost:${port("TIMECALENDAR_KEYCLOAK_PORT")}/realms/timecalendar/account/
  mailbox   http://localhost:${port("TIMECALENDAR_MAILBOX_PORT")}
Remove it with: pnpm --filter @timecalendar/keycloak-theme run login-server down`)
}
