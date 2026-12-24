import { readFileSync } from "node:fs"
import path from "node:path"

import { main } from "./check-release"

const COMMIT = "0123456789abcdef0123456789abcdef01234567"
const run = (
  run_number: number,
  status: string,
  conclusion: string | null,
) => ({
  run_number,
  status,
  conclusion,
  html_url: `https://example.org/runs/${run_number}`,
})
const PASSED = run(1, "completed", "success")

const INDEX = "mobile/src/db/index.ts"
const WRITERS = "mobile/src/db/writers.ts"
const PATHS = "mobile/src/db/write-paths.json"
const readHere = (file: string) =>
  readFileSync(path.join(__dirname, "../..", file), "utf8")
/** The files as they are now: the check must recognize them. */
const PRESENT = {
  [INDEX]: readHere(INDEX),
  [WRITERS]: readHere(WRITERS),
  [PATHS]: "[]",
}

interface Commit {
  runs?: unknown[]
  files?: Partial<Record<string, string>>
  channel?: string
  argv?: string[]
}

/** The exit code, and what the workflow shows. */
function check({
  runs = [PASSED],
  files = {},
  channel = "production",
  argv = ["--commit", COMMIT, "--channel", channel],
}: Commit = {}) {
  const shown: string[] = []
  const show = (text: string) => void shown.push(text)
  jest.spyOn(console, "log").mockImplementation(show)
  jest.spyOn(console, "error").mockImplementation(show)
  const all: Partial<Record<string, string>> = { ...PRESENT, ...files }
  const read = jest.fn((asked: string) => {
    if (asked.includes("/runs?")) return { workflow_runs: runs }
    const content = all[/contents\/(.*)\?ref=/.exec(asked)![1]!]
    return content === undefined
      ? null
      : { content: Buffer.from(content).toString("base64") }
  })
  const code = main(argv, { repository: "owner/name", read })
  return { code, shown: shown.join("\n"), read }
}

afterEach(() => jest.restoreAllMocks())

it("reads the files and the checks of the commit it was given", () => {
  const { code, read } = check()
  expect(code).toBe(0)
  expect(read.mock.calls.flat()).toEqual([
    `repos/owner/name/contents/${INDEX}?ref=${COMMIT}`,
    `repos/owner/name/contents/${WRITERS}?ref=${COMMIT}`,
    `repos/owner/name/contents/${PATHS}?ref=${COMMIT}`,
    `repos/owner/name/actions/workflows/ci-mobile.yml/runs?head_sha=${COMMIT}&per_page=100`,
  ])
})

describe("every build and update records the edits", () => {
  const without = (file: typeof INDEX | typeof WRITERS, line: string) => {
    expect(PRESENT[file]).toContain(line)
    return { [file]: PRESENT[file]!.replace(line, "") }
  }

  it.each(["preview", "production"])("accepts this app on %s", (channel) => {
    expect(check({ channel }).code).toBe(0)
  })

  it.each([
    ["from before the queue", () => ({ [WRITERS]: undefined })],
    ["without the data layer", () => ({ [INDEX]: undefined })],
    ["that queues nothing", () => without(INDEX, "db, queueEdit")],
    ["with another queue", () => without(INDEX, "client-core/sync/engine")],
    ["that leaves its hooks out", () => without(WRITERS, ", hooks")],
    ["that has no hooks", () => without(WRITERS, "createAccountHooks({")],
  ])("refuses an app %s, on every channel", (_, files) => {
    for (const channel of ["preview", "production"]) {
      const { code, shown } = check({ channel, files: files() })
      expect(code).toBe(1)
      expect(shown).toMatch(/^::error::The app of .* does not record edits/)
    }
  })
})

describe("in production no write avoids the queue", () => {
  const listed = { [PATHS]: '[{ "removedBy": "T09" }, { "removedBy": "T10" }]' }

  it("refuses a list that is not empty, and names the tickets", () => {
    const { code, shown } = check({ files: listed })
    expect(code).toBe(1)
    expect(shown).toMatch(/^::error::2 writes .* T09, T10/)
  })

  it.each([
    ["no list", undefined],
    ["something else than a list", "{}"],
  ])("refuses %s", (_, content) => {
    expect(check({ files: { [PATHS]: content } }).code).toBe(1)
  })

  it("lets the preview channel have some, without phone checks", () => {
    expect(check({ channel: "preview", files: listed, runs: [] }).code).toBe(0)
  })
})

describe("a production release needs the phone checks of its commit", () => {
  it.each([
    ["never ran", [], "never ran"],
    ["are running", [run(1, "in_progress", null)], "not finished"],
    ["wait for a machine", [run(1, "queued", null)], "not finished"],
    ["failed", [run(1, "completed", "failure")], "did not succeed (failure)"],
    ["were stopped", [run(1, "completed", "cancelled")], "(cancelled)"],
    [
      "failed after a success",
      [PASSED, run(2, "completed", "failure")],
      "runs/2",
    ],
  ])("refuses a commit whose checks %s", (_, runs, reason) => {
    const { code, shown } = check({ runs })
    expect(code).toBe(1)
    expect(shown).toMatch(/^::error::/)
    expect(shown).toContain(reason)
  })

  it("accepts a success that came after a failure", () => {
    const runs = [PASSED, run(0, "completed", "failure")]
    expect(check({ runs }).code).toBe(0)
  })
})

it.each([
  ["a short commit, which the API does not find", [COMMIT.slice(0, 12)]],
  ["no commit", []],
  ["no channel", [COMMIT]],
  ["an unknown channel", [COMMIT, "--channel", "beta"]],
])("refuses %s", (_, argv) => {
  const { code, read } = check({ argv: ["--commit", ...argv] })
  expect(code).toBe(2)
  expect(read).not.toHaveBeenCalled()
})
