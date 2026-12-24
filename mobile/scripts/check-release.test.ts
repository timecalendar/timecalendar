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

/** The exit code, and what the workflow shows. */
function check(runs: unknown[], argv = ["--commit", COMMIT]) {
  const shown: string[] = []
  const show = (text: string) => void shown.push(text)
  jest.spyOn(console, "log").mockImplementation(show)
  jest.spyOn(console, "error").mockImplementation(show)
  const read = jest.fn(() => ({ workflow_runs: runs }))
  const code = main(argv, { repository: "owner/name", read })
  return { code, shown: shown.join("\n"), read }
}

afterEach(() => jest.restoreAllMocks())

describe("a production release needs the phone checks of its commit", () => {
  it("accepts a commit whose checks succeeded", () => {
    const { code, read } = check([PASSED])
    expect(code).toBe(0)
    expect(read).toHaveBeenCalledWith(
      `repos/owner/name/actions/workflows/ci-mobile.yml/runs?head_sha=${COMMIT}&per_page=100`,
    )
  })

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
    const { code, shown } = check(runs)
    expect(code).toBe(1)
    expect(shown).toMatch(/^::error::/)
    expect(shown).toContain(reason)
  })

  it("accepts a success that came after a failure", () => {
    expect(check([PASSED, run(0, "completed", "failure")]).code).toBe(0)
  })

  it("refuses a short commit, which the API does not find", () => {
    const { code, read } = check([PASSED], ["--commit", COMMIT.slice(0, 12)])
    expect(code).toBe(2)
    expect(read).not.toHaveBeenCalled()
  })
})
