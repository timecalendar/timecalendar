/** @jest-environment ./jest/node-environment.js */

import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"

import writePaths from "./write-paths.json"

// A write that uses neither function never reaches an account. Those that remain
// are listed, each with the ticket that converts it, and no new one can appear.

const ROOT = join(__dirname, "..", "..")
const WRITERS = new Set(["src/db/write-records.ts", "src/db/reset.ts"])
const KIND_OF_TABLE: Record<string, string> = {
  personalEvents: "personalEvent",
  checklistItems: "task",
  userCalendars: "calendar",
  subjectOverrides: "subject",
  classMarks: "classMark",
}

const read = (file: string) => readFileSync(join(ROOT, file), "utf8")

/** Every write of these tables through Drizzle, as "file function kind". */
function writesFound(): string[] {
  const write = new RegExp(
    String.raw`\.(?:insert|update|delete)\(\s*(${Object.keys(KIND_OF_TABLE).join("|")})\b`,
    "gu",
  )
  const found = new Set<string>()
  for (const file of globSync("src/**/*.{ts,tsx}", { cwd: ROOT })) {
    if (WRITERS.has(file) || /\.test\.tsx?$|^src\/test-support\//u.test(file))
      continue
    const source = read(file)
    for (const match of source.matchAll(write)) {
      const name = [
        ...source
          .slice(0, match.index)
          .matchAll(/^(?:export )?(?:async )?function (\w+)/gmu),
      ].at(-1)?.[1]
      found.add(`${file} ${name} ${KIND_OF_TABLE[match[1]!]}`)
    }
  }
  return [...found]
}

const listed = new Set(
  writePaths.flatMap(({ file, function: name, kinds }) =>
    kinds.map((kind) => `${file} ${name} ${kind}`),
  ),
)

it("finds no write that is not listed", () => {
  const found = writesFound()
  expect(found.length).toBeGreaterThan(0)
  expect(found.filter((path) => !listed.has(path))).toEqual([])
})

it.each(writePaths)("$file still has $function", ({ file, function: name }) => {
  expect(read(file)).toMatch(new RegExp(String.raw`\b${name}\b`, "u"))
})
