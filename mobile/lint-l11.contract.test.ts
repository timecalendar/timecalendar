import { spawnSync } from "node:child_process"
import { rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

// L11 (zone offsets come from the instant). Lints each import form through the real
// oxlint.config.mts, so the test proves the rule is wired to src/ as well as
// what it matches. Oxlint runs in a child process: it is a native binary.
const PROBE_DIR = "src/features/calendar/data"
const RESTRICTION_RULES = [
  "eslint(no-restricted-imports)",
  "local(no-restricted-syntax)",
]

// A diagnostic without a `code` is a parse error.
type Diagnostic = {
  code?: string
  message: string
  help?: string
  filename: string
}

const banned: [string, string][] = [
  [
    "a named import",
    `import { getTimezoneOffset } from "date-fns-tz"
export const o = getTimezoneOffset("UTC", new Date())`,
  ],
  [
    "an aliased import",
    `import { getTimezoneOffset as offset } from "date-fns-tz"
export const o = offset("UTC", new Date())`,
  ],
  [
    "a namespace import",
    `import * as tz from "date-fns-tz"
export const o = tz.getTimezoneOffset("UTC", new Date())`,
  ],
  ["a default import", `import tz from "date-fns-tz"\nexport const o = tz`],
  ["a named re-export", `export { getTimezoneOffset } from "date-fns-tz"`],
  ["a namespace re-export", `export * as tz from "date-fns-tz"`],
  [
    "a dynamic import",
    `export const load = async () => await import("date-fns-tz")`,
  ],
  [
    "a template-literal dynamic import",
    "export const load = async () => await import(`date-fns-tz`)",
  ],
  [
    "the getTimezoneOffset sub-path",
    `import { getTimezoneOffset } from "date-fns-tz/getTimezoneOffset"
export const o = getTimezoneOffset("UTC", new Date())`,
  ],
  [
    "the fp getTimezoneOffset sub-path",
    `import getTimezoneOffset from "date-fns-tz/fp/getTimezoneOffset"
export const o = getTimezoneOffset`,
  ],
  [
    "the fp barrel",
    `import { getTimezoneOffset } from "date-fns-tz/fp"
export const o = getTimezoneOffset`,
  ],
  [
    "a dynamic sub-path import",
    `export const load = async () => await import("date-fns-tz/getTimezoneOffset")`,
  ],
]

const allowed: [string, string][] = [
  [
    "the allowed helpers",
    `import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz"
export const helpers = [formatInTimeZone, fromZonedTime, toZonedTime]`,
  ],
  [
    "an allowed helper sub-path",
    `import { formatInTimeZone } from "date-fns-tz/formatInTimeZone"
export const helper = formatInTimeZone`,
  ],
  ["Date#getTimezoneOffset", `export const o = new Date().getTimezoneOffset()`],
]

// One probe file per case next to the real L11 seam, linted together in one
// Oxlint run, then removed. The pid keeps parallel runs apart.
function lintAll(codes: string[]): Diagnostic[][] {
  const files = codes.map((_, index) =>
    join(PROBE_DIR, `l11-probe-${process.pid}-${index}.ts`),
  )
  try {
    files.forEach((file, index) =>
      writeFileSync(join(__dirname, file), codes[index]!),
    )
    const result = spawnSync(
      process.execPath,
      [
        join(__dirname, "node_modules/oxlint/bin/oxlint"),
        "-f",
        "json",
        ...files,
      ],
      { cwd: __dirname, encoding: "utf8" },
    )
    if (result.status !== 0 && result.status !== 1) {
      throw new Error(`Oxlint exited ${result.status}: ${result.stderr}`)
    }
    const { diagnostics } = JSON.parse(result.stdout) as {
      diagnostics: Diagnostic[]
    }
    return files.map((file) =>
      diagnostics.filter((diagnostic) => diagnostic.filename === file),
    )
  } finally {
    for (const file of files) rmSync(join(__dirname, file), { force: true })
  }
}

const cases = [...banned, ...allowed]
const reports = new Map<string, Diagnostic[]>()

beforeAll(() => {
  const results = lintAll(cases.map(([, code]) => code))
  cases.forEach(([form], index) => reports.set(form, results[index] ?? []))
})

const restrictions = (form: string) =>
  reports
    .get(form)!
    .filter((diagnostic) => RESTRICTION_RULES.includes(diagnostic.code ?? ""))
    .map((diagnostic) => `${diagnostic.message} ${diagnostic.help ?? ""}`)

describe("L11 bans every date-fns-tz form that reaches getTimezoneOffset", () => {
  it.each(cases.map(([form]) => form))("parses %s", (form) => {
    expect(
      reports.get(form)!.filter((diagnostic) => diagnostic.code === undefined),
    ).toEqual([])
  })

  it.each(banned.map(([form]) => form))("reports %s", (form) => {
    const messages = restrictions(form)
    expect(messages.length).toBeGreaterThan(0)
    expect(
      messages.some(
        (message) =>
          message.includes("zoneOffsetMinutes") || message.includes("L11"),
      ),
    ).toBe(true)
  })

  it.each(allowed.map(([form]) => form))("leaves %s clean", (form) => {
    expect(restrictions(form)).toEqual([])
  })
})
