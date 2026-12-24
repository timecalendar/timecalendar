// Before a production update or a production store build: the phone checks
// (ci-mobile.yml) must have succeeded on this very commit. Called by
// mobile-ota.yaml and mobile-release.yaml, which already know the commit.
//
// Usage: GH_REPO=<owner>/<name> node mobile/scripts/check-release.js --commit <sha>

const { execFileSync } = require("child_process")

const CHECKS = "ci-mobile.yml"

/** Why the phone checks do not allow a release, or null when they do. */
function refuseChecks(commit, runs) {
  // The last run decides: it is the last word on this commit. Running it again
  // keeps its number and changes its status.
  const last = [...runs].sort((a, b) => b.run_number - a.run_number)[0]
  if (!last)
    return `The phone checks never ran on ${commit}. Start "CI mobile checks" (${CHECKS}) on a branch or a tag at this commit, or choose a commit that has them.`
  if (last.status !== "completed")
    return `The phone checks of ${commit} are not finished (${last.status}). Wait for them: ${last.html_url}`
  if (last.conclusion !== "success")
    return `The phone checks of ${commit} did not succeed (${last.conclusion}): ${last.html_url}`
  return null
}

const readApi = (path) =>
  JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8" }))

function main(argv, { repository, read = readApi }) {
  const commit = argv[0] === "--commit" ? argv[1] : undefined
  // The API finds nothing for a short commit, and says so without an error.
  if (!repository || !/^[0-9a-f]{40}$/.test(commit ?? "")) {
    console.error(
      "Usage: GH_REPO=<owner>/<name> check-release.js --commit <40 characters>",
    )
    return 2
  }
  const { workflow_runs: runs } = read(
    `repos/${repository}/actions/workflows/${CHECKS}/runs?head_sha=${commit}&per_page=100`,
  )
  const reason = refuseChecks(commit, runs)
  if (reason) {
    console.error(`::error::${reason}`)
    return 1
  }
  console.log(`The phone checks succeeded on ${commit}.`)
  return 0
}

if (require.main === module)
  process.exitCode = main(process.argv.slice(2), {
    repository: process.env.GH_REPO,
  })

module.exports = { main }
