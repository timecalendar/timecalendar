/** @jest-environment ./jest/node-environment.js */

import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"

import writePaths from "./write-paths.json"

// A write that uses neither function never reaches an account. Those that remain
// are listed, each with the ticket that converts it, and no new one can appear.

const ROOT = join(__dirname, "..", "..")
const WRITERS = new Set([
  "src/db/write-records.ts",
  "src/db/reset.ts",
  // What the account decided: it has it already.
  "src/db/sync-operations.ts",
])
const KIND_OF_TABLE: Record<string, string> = {
  personalEvents: "personalEvent",
  checklistItems: "task",
  userCalendars: "calendar",
  subjectOverrides: "subject",
  classMarks: "classMark",
}

const read = (file: string) => readFileSync(join(ROOT, file), "utf8")

const WRITE = new RegExp(
  String.raw`\.(?:insert|update|delete)\(\s*(${Object.keys(KIND_OF_TABLE).join("|")})\b`,
  "gu",
)

/** The writes of these tables through Drizzle, as "function kind". */
const writesIn = (source: string): string[] =>
  [...source.matchAll(WRITE)].map((match) => {
    const name = [
      ...source
        .slice(0, match.index)
        .matchAll(/^(?:export )?(?:async )?function (\w+)/gmu),
    ].at(-1)?.[1]
    return `${name} ${KIND_OF_TABLE[match[1]!]}`
  })

function writesFound(): string[] {
  const found: string[] = []
  for (const file of globSync("src/**/*.{ts,tsx}", { cwd: ROOT })) {
    if (WRITERS.has(file) || /\.test\.tsx?$|^src\/test-support\//u.test(file))
      continue
    found.push(...writesIn(read(file)).map((write) => `${file} ${write}`))
  }
  return found
}

const listed = new Set(
  writePaths.flatMap(({ file, function: name, kinds }) =>
    kinds.map((kind) => `${file} ${name} ${kind}`),
  ),
)

it("recognizes a write", () => {
  expect(
    writesIn(
      "export async function add() {\n  await db\n    .insert(\n checklistItems)\n db.select().from(classMarks) }",
    ),
  ).toEqual(["add task"])
})

it("finds no write that is not listed", () => {
  expect(writesFound().filter((path) => !listed.has(path))).toEqual([])
})

const checkInventory = (
  paths: readonly { file: string; function: string }[],
) => {
  // Not `it.each`: it refuses an empty list.
  for (const { file, function: name } of paths)
    it(`${file} still has ${name}`, () => {
      expect(read(file)).toMatch(new RegExp(String.raw`\b${name}\b`, "u"))
    })
}

checkInventory(writePaths)

it("second review, 5: an empty inventory is accepted", () => {
  expect(() => checkInventory([])).not.toThrow()
})
