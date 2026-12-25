// Plants each bug of bugs.js in the server, one after the other. The simulator
// must find every one of them: `pnpm simulate:bugs`, or some names after it.
const { spawnSync } = require("node:child_process")
const { join } = require("node:path")
const { SERVER_BUGS } = require("./bugs")

const names = process.argv.slice(2)
const missed = (names.length ? names : Object.keys(SERVER_BUGS)).filter(
  (name) => {
    const { status } = spawnSync("pnpm", ["simulate"], {
      cwd: join(__dirname, "../.."),
      env: { ...process.env, PLANTED_BUG: name },
      stdio: "inherit",
    })
    return status !== 0
  },
)
if (missed.length) {
  console.error(`Not found: ${missed.join(", ")}`)
  process.exitCode = 1
}
