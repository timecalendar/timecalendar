// Source-level contracts that used to live only as prose. Each check scans
// src/ statically, so it runs in CI's `test:lint-rules` step without Jest.
const assert = require("node:assert/strict")
const { readdirSync, readFileSync } = require("node:fs")
const { join, relative, sep } = require("node:path")
const { test } = require("node:test")

const root = join(__dirname, "..", "..")
const src = join(root, "src")

function sourceFiles(dir = src) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.[jt]sx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")
      ? [path]
      : []
  })
}

const isTest = (path) => /\.test\.[jt]sx?$/.test(path)
const rel = (path) => relative(root, path).split(sep).join("/")
const productionFiles = sourceFiles().filter((path) => !isTest(path))

// Drop comment lines so a rule's own explanation never trips it.
const codeLines = (path) =>
  readFileSync(path, "utf8")
    .split("\n")
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => !/^\s*(\/\/|\*|\/\*)/.test(line))

function offenders(pattern, files = productionFiles) {
  return files.flatMap((path) =>
    codeLines(path)
      .filter(({ line }) => pattern.test(line))
      .map(({ number }) => `${rel(path)}:${number}`),
  )
}

test("@react-native-firebase is imported only inside src/firebase/", () => {
  const outside = productionFiles.filter(
    (path) => !rel(path).startsWith("src/firebase/"),
  )
  assert.deepEqual(
    offenders(/from\s+["']@react-native-firebase\//, outside),
    [],
    "Use the @/firebase seam.",
  )
})

test("Drizzle transaction callbacks are synchronous", () => {
  // The expo-sqlite sync driver commits before an async callback finishes.
  assert.deepEqual(
    offenders(/\.transaction\(\s*async\b/),
    [],
    "Make the callback synchronous and end each statement with .run().",
  )
})

test("no RegExp \\p{…} escapes", () => {
  // Hermes lacks some Unicode property escapes; Jest runs on Node and passes.
  assert.deepEqual(
    offenders(/\\p\{/),
    [],
    "Use explicit character ranges instead of \\p{…}.",
  )
})

test("every backend-bound SQLite table is wiped by the backend reset", () => {
  const schema = readFileSync(join(src, "db", "schema.ts"), "utf8")
  const reset = readFileSync(join(src, "db", "reset.ts"), "utf8")
  const tables = [
    ...schema.matchAll(/export const (\w+) = sqliteTable\(/g),
  ].map((match) => match[1])
  // Tables that must survive an environment switch.
  const durable = new Set(["legacyMigrationRun", "legacyMigrationReportOutbox"])
  const resetList = /const BACKEND_BOUND_TABLES = \[([^\]]*)\]/.exec(reset)?.[1]
  assert.ok(resetList, "BACKEND_BOUND_TABLES not found in reset.ts")
  const missing = tables.filter(
    (table) =>
      !durable.has(table) && !new RegExp(`\\b${table}\\b`).test(resetList),
  )
  assert.ok(tables.length > durable.size, "schema.ts tables not found")
  assert.deepEqual(
    missing,
    [],
    "Add the table to BACKEND_BOUND_TABLES, or list it as durable here.",
  )
})
