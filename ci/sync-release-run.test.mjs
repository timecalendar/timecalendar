import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { describeRun, getPlan, SEEDS_OF_A_RUN } from "./sync-release-run.mjs"

const rangeOf = ({ args }) => {
  const [, from, scripts] = args.match(/--from (\d+) --scripts (\d+)/u)
  return { from: Number(from), to: Number(from) + Number(scripts) }
}
const random = (options) =>
  getPlan({ runNumber: 1, ...options }).filter((one) => !one.isMust)

test("plays the counts of the roadmap", () => {
  const counts = {}
  for (const one of random()) {
    const { from, to } = rangeOf(one)
    const mode = one.args.match(/^--(?!from)\w+/u)?.[0] ?? "plain"
    const key = `${one.on} ${mode}`
    counts[key] = (counts[key] ?? 0) + to - from
  }
  const others = ["offers", "series", "held", "moves", "calendars", "lines"]
  assert.deepEqual(counts, {
    "server plain": 250_000,
    "model plain": 2_000_000,
    "server --edits": 10_000,
    "model --edits": 20_000,
    ...Object.fromEntries(
      others.flatMap((mode) => [
        [`server --${mode}`, 10_000],
        [`model --${mode}`, 100_000],
      ]),
    ),
  })
})

test("no seed is played twice, in a run or in the next one", () => {
  const ranges = [1, 2].flatMap((runNumber) => random({ runNumber })).map(rangeOf)
  for (const [i, { from }] of ranges.entries())
    if (i > 0) assert.ok(from >= ranges[i - 1].to)
  const own = random().map(rangeOf)
  assert.ok(own.at(-1).to - own[0].from <= SEEDS_OF_A_RUN)
})

test("a trial plays a share, and a first seed can be given", () => {
  const [first] = random({ percent: 0.1, from: 42 })
  assert.deepEqual(rangeOf(first), { from: 42, to: 67 })
  for (const wrong of [{ percent: 0 }, { percent: 101 }, { from: 4_294_967_000 }])
    assert.throws(() => random(wrong))
})

test("the issue has each job, and a comment for each rule", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "release-run-"))
  t.after(() => rmSync(folder, { recursive: true }))
  const plan = getPlan({ runNumber: 1 })
  const job = plan.find(({ id }) => id === "server-edits-1")
  // The name of its artifact.
  const own = join(folder, `release-run-${job.id}`)
  mkdirSync(own)
  writeFileSync(join(own, "status.txt"), "success\n")
  writeFileSync(join(own, "played.txt"), "10000 scripts, 1 failed\n")
  writeFileSync(join(own, "VALUE.md"), "Seed 7")
  const options = { commit: "abc", runUrl: "url", percent: 100, isDone: false }
  const { body, comments } = describeRun(plan, folder, options)
  assert.deepEqual(comments, ["**--edits on the real server: VALUE**\n\nSeed 7"])
  assert.ok(
    body.includes(
      `| --edits on the real server | success | \`${job.args}\` | 10000 scripts, 1 failed |`,
    ),
  )
  assert.equal(body.match(/\| no answer \|/gu).length, plan.length - 1)
  assert.match(body, /A job failed or did not end/u)
})
