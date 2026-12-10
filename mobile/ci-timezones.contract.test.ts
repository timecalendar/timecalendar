import { readFileSync } from "fs"
import { join } from "path"

import { isTimeSensitive, timezoneTestFiles } from "./scripts/timezone-tests"

// testing.md → Time zones, ADR 066. The unit suite must pass in any process
// zone; these zones break each class of zone defect.
const ZONES = ["Pacific/Kiritimati", "Pacific/Pago_Pago", "America/St_Johns"]

const read = (path: string) => readFileSync(join(__dirname, path), "utf8")

function jobBlock(workflow: string, job: string): string {
  const start = workflow.indexOf(`\n  ${job}:\n`)
  expect(start).toBeGreaterThanOrEqual(0)
  const rest = workflow.slice(start + 1)
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/)
  return next === -1 ? rest : rest.slice(0, next + 1)
}

// The Test step alone: from its name to the next step (or the job's end).
function testStep(job: string): string {
  const step = job.slice(job.indexOf("- name: Test\n"))
  const next = step.indexOf("\n      - name: ")
  return (next === -1 ? step : step.slice(0, next)).trimEnd()
}

// A sharded job: `shard: [1, ..., n]` in the matrix and `--shard=<i>/<n>` on
// the Test step must agree, or part of the suite silently never runs.
function shardCount(job: string, step: string): number {
  const matrix = job.match(/\n {8}shard: \[([\d, ]+)\]\n/)
  expect(matrix).not.toBeNull()
  const shards = matrix![1]!.split(", ").map(Number)
  expect(shards).toEqual(shards.map((_, i) => i + 1))
  expect(step).toContain(`--shard=\${{ matrix.shard }}/${shards.length}`)
  return shards.length
}

describe("the CI time-zone job", () => {
  const workflow = read("../.github/workflows/ci-mobile.yml")

  it("runs the time-sensitive suites under every zone through the local script", () => {
    const step = testStep(jobBlock(workflow, "test-mobile-timezones"))
    expect(step).toMatch(/run: pnpm run test:timezones$/)
    const script = read("scripts/test-timezones.sh")
    expect(script).toContain(`for zone in ${ZONES.join(" ")}; do`)
    expect(script).toContain("node ./scripts/timezone-tests.js")
    expect(script).toContain('--runTestsByPath "${suites[@]}"')
  })

  it("pins the coverage run to UTC and gates the merged shards", () => {
    const job = jobBlock(workflow, "test-mobile")
    const step = testStep(job)
    expect(step).toContain("TZ: UTC")
    expect(step).toContain("run: pnpm test --coverage")
    expect(step).toContain("--coverageReporters=json")
    const shards = shardCount(job, step)

    const gate = jobBlock(workflow, "test-mobile-coverage")
    expect(gate).toContain("needs: test-mobile\n")
    expect(gate).toContain(
      `run: node scripts/check-shard-coverage.js --shards ${shards} `,
    )
  })

  it("reproduces the same zones locally", () => {
    const { scripts } = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>
    }
    expect(scripts["test:timezones"]).toBe("bash ./scripts/test-timezones.sh")
  })
})

describe("the time-sensitive suite selection", () => {
  const selected = timezoneTestFiles(__dirname)

  it("keeps the zone proof and the date-bearing features", () => {
    expect(selected).toContain("ci-timezones.contract.test.ts")
    expect(selected).toContain("src/features/calendar/data/agenda.test.ts")
    expect(selected).toContain("src/features/home/data/selectors.test.ts")
    expect(selected).toContain(
      "src/features/settings/data/timezone-catalog.test.ts",
    )
  })

  it("selects any other suite by its date or zone source", () => {
    expect(
      isTimeSensitive("src/x/y.test.ts", "const d = new Date(2026, 0, 1)"),
    ).toBe(true)
    expect(
      isTimeSensitive("src/x/y.test.ts", 'import { addDays } from "date-fns"'),
    ).toBe(true)
    expect(
      isTimeSensitive("src/x/y.test.ts", 'render(<Badge label="3" />)'),
    ).toBe(false)
  })

  it("skips source-reading contracts and zone-free suites", () => {
    expect(
      isTimeSensitive("src/features/calendar/a.contract.test.ts", "new Date()"),
    ).toBe(false)
    expect(selected).not.toContain("e2e/maestro-selectors.test.ts")
    expect(selected).not.toContain("src/theme/brand-small-text.test.ts")
  })
})

it("runs the worker in the process zone", () => {
  const zone = process.env.TZ
  if (zone === undefined || zone === "") return
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)
})
