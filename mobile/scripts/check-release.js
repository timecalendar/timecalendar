// May this commit become an update or a build? Called by mobile-ota.yaml and
// mobile-release.yaml, which already know the commit.
//
// - On every channel, the app must record the edits for the account of the student.
//   An edit made in a version without that queue is never sent.
// - In production, no write may avoid the queue (write-paths.json is empty), and the
//   phone checks (ci-mobile.yml) must have succeeded on this very commit.
//
// Usage: GH_REPO=<owner>/<name> node mobile/scripts/check-release.js
//          --commit <sha> --channel <preview|production>

const { execFileSync } = require("child_process")

const CHECKS = "ci-mobile.yml"

// Where the queue joins the write function. The tests of src/db/ prove that it
// works; these lines prove that this commit has it.
const QUEUE = {
  "mobile/src/db/index.ts": [
    /import \{ queueEdit \} from "@timecalendar\/client-core\/sync\/engine"/,
    /= createWriters\(db, queueEdit\)/,
  ],
  "mobile/src/db/writers.ts": [
    /= createAccountHooks\(\{/,
    /createRecordWriter\(database, hooks\)/,
  ],
}
const WRITE_PATHS = "mobile/src/db/write-paths.json"

/** Why the app of this commit loses edits, or null when it records them. */
function refuseQueue(commit, readFile) {
  for (const [path, needed] of Object.entries(QUEUE)) {
    const source = readFile(path)
    if (source === null || needed.some((line) => !line.test(source)))
      return `The app of ${commit} does not record edits for an account (${path}). Merge main into the branch, or see rule 8 of mobile/RELEASES.md.`
  }
  return null
}

/** Why a write of this commit avoids the queue, or null when none does. */
function refuseWritePaths(commit, readFile) {
  const source = readFile(WRITE_PATHS)
  if (source === null) return `${commit} has no ${WRITE_PATHS}.`
  const paths = JSON.parse(source)
  if (!Array.isArray(paths)) return `${WRITE_PATHS} of ${commit} is not a list.`
  const tickets = [...new Set(paths.map(({ removedBy }) => removedBy))]
  return paths.length > 0
    ? `${paths.length} writes of ${commit} avoid the queue, so an account would never receive them. They go with ${tickets.join(", ")}: see ${WRITE_PATHS}.`
    : null
}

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

/** The answer of the API, null for a file that the commit does not have. */
function readApi(path) {
  try {
    return JSON.parse(
      execFileSync("gh", ["api", path], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    )
  } catch (error) {
    if (path.includes("/contents/") && /HTTP 404/.test(error.stderr))
      return null
    throw error
  }
}

function main(argv, { repository, read = readApi }) {
  const [commitFlag, commit, channelFlag, channel, ...others] = argv
  const isCalledRight =
    repository &&
    commitFlag === "--commit" &&
    // The API finds nothing for a short commit, and says so without an error.
    /^[0-9a-f]{40}$/.test(commit ?? "") &&
    channelFlag === "--channel" &&
    ["preview", "production"].includes(channel) &&
    others.length === 0
  if (!isCalledRight) {
    console.error(
      "Usage: GH_REPO=<owner>/<name> check-release.js --commit <40 characters> --channel <preview|production>",
    )
    return 2
  }
  const readFile = (path) => {
    const file = read(`repos/${repository}/contents/${path}?ref=${commit}`)
    return file && Buffer.from(file.content, "base64").toString("utf8")
  }
  const readRuns = () =>
    read(
      `repos/${repository}/actions/workflows/${CHECKS}/runs?head_sha=${commit}&per_page=100`,
    ).workflow_runs
  const reasons = [
    refuseQueue(commit, readFile),
    ...(channel === "production"
      ? [refuseWritePaths(commit, readFile), refuseChecks(commit, readRuns())]
      : []),
  ].filter((reason) => reason !== null)
  for (const reason of reasons) console.error(`::error::${reason}`)
  if (reasons.length > 0) return 1
  console.log(`${commit} may go to ${channel}.`)
  return 0
}

if (require.main === module)
  process.exitCode = main(process.argv.slice(2), {
    repository: process.env.GH_REPO,
  })

module.exports = { main }
