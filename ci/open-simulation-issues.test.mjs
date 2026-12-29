import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { afterEach, beforeEach, test } from "node:test"

const SCRIPT = new URL("./open-simulation-issues.sh", import.meta.url).pathname

/** Keeps each call and its text, and answers with the open issues of the test. */
const FAKE_GH = `#!/usr/bin/env bash
if [ "$2" = list ]; then cat "$FAKE/open.json"; exit 0; fi
if [ "$2" = "$REFUSED" ]; then exit 1; fi
{ printf '%s ' "$@"; echo; cat "\${@: -1}"; echo ---; } >> "$FAKE/calls.txt"
`

let folder

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "simulation-issues-"))
  mkdirSync(join(folder, "bin"))
  mkdirSync(join(folder, "failures"))
  writeFileSync(join(folder, "bin/gh"), FAKE_GH)
  chmodSync(join(folder, "bin/gh"), 0o755)
  writeFileSync(join(folder, "calls.txt"), "")
})
afterEach(() => rmSync(folder, { recursive: true }))

function report({ files = {}, open = [], status = "success", refused = "" }) {
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(folder, "failures", name), text)
  writeFileSync(join(folder, "open.json"), JSON.stringify(open))
  const { status: code } = spawnSync(
    SCRIPT,
    [join(folder, "failures"), "Sync simulation", status],
    {
      env: {
        PATH: `${join(folder, "bin")}${delimiter}${process.env.PATH}`,
        FAKE: folder,
        REFUSED: refused,
        RUN_URL: "https://example.org/run/1",
        GITHUB_STEP_SUMMARY: join(folder, "summary.md"),
      },
    },
  )
  return { code, calls: readFileSync(join(folder, "calls.txt"), "utf8") }
}

test("opens an issue for a new rule", () => {
  const { code, calls } = report({ files: { "REPLACED.md": "seed 7" } })
  assert.equal(code, 0)
  assert.equal(
    calls,
    "issue create --title Sync simulation: REPLACED --body-file body.txt \nseed 7\nThe run: https://example.org/run/1\n---\n",
  )
})

test("adds the seeds of the night to the issue that is open", () => {
  const { calls } = report({
    files: { "REPLACED.md": "seed 7", "TEXT.md": "seed 8" },
    open: [
      { number: 3, title: "Sync simulation: REPLACED twice" },
      { number: 4, title: "Sync simulation: REPLACED" },
    ],
  })
  assert.match(calls, /^issue comment 4 --body-file body\.txt \nseed 7\n/u)
  assert.match(calls, /issue create --title Sync simulation: TEXT .*\nseed 8\n/u)
})

test("says nothing after a green night without a script", () => {
  assert.deepEqual(report({}), { code: 0, calls: "" })
})

test("reports a failed step next to the scripts of the night", () => {
  const { calls } = report({
    files: { "REPLACED.md": "seed 7" },
    status: "failure",
  })
  assert.match(calls, /Sync simulation: REPLACED/u)
  assert.match(calls, /Sync simulation: a step failed .*\nThe job ended with "failure"/u)
})

test("goes on after a refused call, keeps all in the summary, and fails", () => {
  const { code, calls } = report({
    files: { "REPLACED.md": "seed 7", "TEXT.md": "seed 8" },
    open: [{ number: 4, title: "Sync simulation: REPLACED" }],
    refused: "comment",
  })
  assert.equal(code, 1)
  assert.match(calls, /^issue create --title Sync simulation: TEXT/u)
  const summary = readFileSync(join(folder, "summary.md"), "utf8")
  assert.match(summary, /seed 7/u)
  assert.match(summary, /seed 8/u)
})
