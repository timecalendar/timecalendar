// The release run of the account sync simulator: which job plays which seeds, and the
// issue that says what they found (.github/workflows/sync-release-run.yml). The counts
// are those of docs/projects/cloud-sync/roadmap.md, "After delivery".
//
//   node ci/sync-release-run.mjs plan             the matrix of the jobs
//   node ci/sync-release-run.mjs report <folder>  one folder for each job, with its reports

import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const MODES = [
  "offers",
  "series",
  "held",
  "edits",
  "moves",
  "calendars",
  "lines",
]

/** `jobs` share these scripts. The real server plays 2 to 8 in a second, the model hundreds. */
const RANDOM = [
  { on: "server", mode: null, scripts: 250_000, jobs: 10 },
  ...MODES.map((mode) => ({ on: "server", mode, scripts: 10_000, jobs: 1 })),
  { on: "model", mode: null, scripts: 2_000_000, jobs: 4 },
  ...MODES.map((mode) => ({
    on: "model",
    mode,
    scripts: mode === "edits" ? 20_000 : 100_000,
    jobs: 1,
  })),
]
const PLACES = { model: "the model", server: "the real server" }

/** Room for one run: a next run begins after it. */
export const SEEDS_OF_A_RUN = 3_000_000
/** The random scripts of the nights begin below it. */
const FIRST_SEED = 1_000_000_000
/** The generator reads a seed as a number of 32 bits. */
const LAST_SEED = 0xffff_ffff

/** A run that starts again keeps its number, so it plays the same seeds. */
export function getPlan({ runNumber, from, percent = 100 }) {
  if (!(percent > 0 && percent <= 100))
    throw new Error(`The share is above 0 and up to 100, not ${percent}`)
  let seed = from ?? FIRST_SEED + runNumber * SEEDS_OF_A_RUN
  if (
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed + SEEDS_OF_A_RUN > LAST_SEED
  )
    throw new Error(`No room for the seeds of a run after ${seed}`)
  const must = ["model", "server"].map((on) => ({
    id: `must-${on}`,
    name: `Must be green on ${PLACES[on]}`,
    on,
    isMust: true,
    args: "",
  }))
  const random = RANDOM.flatMap(({ on, mode, scripts, jobs }) =>
    Array.from({ length: jobs }, (_, i) => {
      const count = Math.ceil(((scripts / jobs) * percent) / 100)
      const first = seed
      seed += count
      const part = jobs > 1 ? ` (${i + 1} of ${jobs})` : ""
      return {
        id: [on, mode ?? "plain", i + 1].join("-"),
        name: `${mode ? `--${mode}` : "Plain"} on ${PLACES[on]}${part}`,
        on,
        isMust: false,
        args: `${mode ? `--${mode} ` : ""}--from ${first} --scripts ${count}`,
      }
    }),
  )
  return [...must, ...random]
}

/** The text of the issue, then one comment for each rule that a job met. */
export function describeRun(plan, folder, { commit, runUrl, percent, isDone }) {
  const comments = []
  const lines = plan.map(({ id, name, args }) => {
    const own = join(folder, `release-run-${id}`)
    const files = existsSync(own) ? readdirSync(own).toSorted() : []
    for (const file of files.filter((one) => one.endsWith(".md")))
      comments.push(
        `**${name}: ${file.slice(0, -3)}**\n\n${readFileSync(join(own, file), "utf8")}`,
      )
    const read = (file) =>
      files.includes(file) ? readFileSync(join(own, file), "utf8").trim() : ""
    const played = read("played.txt").replaceAll("\n", "<br>")
    const status = read("status.txt") || "no answer"
    return `| ${name} | ${status} | ${args && `\`${args}\``} | ${played} |`
  })
  const body = [
    percent === 100
      ? "The release run of the account sync simulator."
      : `A trial with ${percent} % of the scripts. It is not the release run.`,
    "",
    `Commit: ${commit}`,
    `The run: ${runUrl}`,
    "",
    isDone
      ? "Each job did all its work."
      : "**A job failed or did not end.** To play only those again, on the same commit and with the same seeds: \"Re-run failed jobs\".",
    `Reports to sort: ${comments.length}, one comment for each rule that a job met.`,
    "",
    "It passes when each job is green and each alarm has a written verdict here: docs/projects/cloud-sync/roadmap.md, \"After delivery\", and point 6 of \"A new loss is sorted\" in D02.",
    "",
    "| Job | Result | Seeds | Played |",
    "| --- | --- | --- | --- |",
    ...lines,
  ].join("\n")
  return { body, comments }
}

function report(plan, folder, options) {
  const { body, comments } = describeRun(plan, folder, options)
  const gh = (args, text) => {
    const file = join(folder, "text.md")
    writeFileSync(file, text)
    return execFileSync("gh", [...args, "--body-file", file], {
      encoding: "utf8",
    }).trim()
  }
  const title = `${options.percent === 100 ? "Release run" : "Trial of the release run"} of the sync simulator on ${options.commit.slice(0, 9)}`
  const url = gh(["issue", "create", "--title", title], body)
  for (const text of comments) gh(["issue", "comment", url], text)
  process.stdout.write(`${url}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { PERCENT, FROM, RUN_NUMBER, COMMIT, RUN_URL, STATUS } = process.env
  const percent = Number(PERCENT || 100)
  const plan = getPlan({
    runNumber: Number(RUN_NUMBER),
    from: FROM ? Number(FROM) : undefined,
    percent,
  })
  const [command, folder] = process.argv.slice(2)
  if (command === "plan")
    process.stdout.write(`${JSON.stringify({ include: plan })}\n`)
  else if (command === "report" && folder)
    report(plan, folder, {
      commit: COMMIT,
      runUrl: RUN_URL,
      percent,
      isDone: STATUS === "success",
    })
  else throw new Error("plan, or report <folder>")
}
