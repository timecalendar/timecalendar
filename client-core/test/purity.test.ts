import { globSync, readFileSync } from "node:fs"
import { dirname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
import { parseSync } from "vite"
import { describe, expect, it } from "vitest"
import manifest from "../package.json"
import tsconfig from "../tsconfig.json"

// The package runs in the browser, on the server and in the phone's engine, so
// it holds plain TypeScript only: no React, storage, schema library, DOM or
// network.
const root = fileURLToPath(new URL("..", import.meta.url))
const sources = globSync("src/**/*.*", { cwd: root }).map((path) => ({
  path,
  code: readFileSync(`${root}/${path}`, "utf8"),
}))

const TOOLS = [
  "@lyrolab/frontend-shared",
  "@types/node",
  "ajv",
  "lint-staged",
  "oxfmt",
  "oxlint",
  "oxlint-tsgolint",
  "rrule",
  "typescript7",
  "vite",
  "vitest",
]

const PLATFORM =
  /\b(?:window|document|navigator|localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|WebSocket|process|require|DOM\w+|(?:HTML|SVG)\w*Element|Element|Document|Window|Storage|IDB\w+|Request|Response)\b/u
const CURRENT_TIME = /\bDate\.now\b|\bDate\(\s*\)|\bperformance\b/u
const UNICODE_CLASS = /\\p\{/iu

const withoutComments = (code: string) =>
  parseSync("source.ts", code).comments.reduceRight(
    (rest, { start, end }) => `${rest.slice(0, start)} ${rest.slice(end)}`,
    code,
  )

/**
 * What `code`, a file at `path`, imports from outside `src/`, and every
 * `import(` or `require(`: the package needs none.
 */
function forbiddenImports(path: string, code: string): string[] {
  const { staticImports, staticExports } = parseSync(path, code).module
  const requests = [
    ...staticImports.map((statement) => statement.moduleRequest.value),
    ...staticExports.flatMap(({ entries }) =>
      entries.flatMap((entry) => entry.moduleRequest?.value ?? []),
    ),
  ]
  return [
    ...requests.filter(
      (name) =>
        !name.startsWith(".") ||
        !normalize(join(dirname(path), name)).startsWith("src/"),
    ),
    ...(withoutComments(code).match(/\b(?:import|require)\s*\(/gu) ?? []),
  ]
}

describe("client-core stays pure", () => {
  it("depends on nothing but its tools", () => {
    expect(manifest).not.toHaveProperty("dependencies")
    expect(manifest).not.toHaveProperty("peerDependencies")
    expect(manifest).not.toHaveProperty("optionalDependencies")
    expect(Object.keys(manifest.devDependencies).sort()).toEqual(TOOLS)
  })

  // With this configuration, the Typecheck step rejects every DOM or Node type.
  it("compiles without the DOM or ambient types", () => {
    expect(tsconfig.compilerOptions.lib).toEqual(["ES2023"])
    expect(tsconfig.compilerOptions.types).toEqual([])
  })

  it("reads its source files", () => {
    expect(sources.length).toBeGreaterThan(5)
  })

  it.each(sources)("$path imports only its own files", ({ path, code }) => {
    expect(path).toMatch(/\.ts$/u)
    expect(forbiddenImports(path, code)).toEqual([])
    expect(code).not.toMatch(/^\s*\/\/\/\s*<reference/mu)
  })

  it.each([
    [`import React from "react"`, "react"],
    [`import { a } from "../../../web/src/a"`, "../../../web/src/a"],
    [`import { a } from /* here */ "../../a"`, "../../a"],
    [`import { a } from // here\n  "../../a"`, "../../a"],
    [`import "../../a"`, "../../a"],
    [
      `export * from "../../src-of-another-package"`,
      "../../src-of-another-package",
    ],
    [`export { a } from /* here */ "../../a"`, "../../a"],
    ["const a = import(`../../a`)", "import("],
    [`const a = import /* here */ ("../subjects")`, "import ("],
    [`type A = import("../../a").A`, "import("],
    ["const a = require(`../../a`)", "require("],
    [`import a = require("../../a")`, "require("],
  ])("refuses %s", (code, refused) => {
    const found = forbiddenImports("src/exams/index.ts", code)
    expect(found.map((item) => item.replace(/\s+/gu, " "))).toEqual([refused])
  })

  it("allows its own files, and ignores a comment", () => {
    const code = `
      // import("../../a")
      /* import { a } from "../../a" */
      import { key } from "../subjects"
      export { limit } from "../limits"
    `
    expect(forbiddenImports("src/exams/index.ts", code)).toEqual([])
  })

  it.each(sources)("$path names no browser or Node global", ({ code }) => {
    const names = withoutComments(code).replace(/"(?:[^"\\\n]|\\.)*"/gu, '""')
    expect(names).not.toMatch(PLATFORM)
  })

  // A function that needs the time is given it. Only the storage in memory, made for
  // tests, reads it by itself.
  it.each(sources.filter(({ path }) => !path.startsWith("src/sync/testing/")))(
    "$path does not read the time",
    ({ code }) => {
      expect(withoutComments(code)).not.toMatch(CURRENT_TIME)
    },
  )

  // The phone's engine does not support Unicode classes.
  it.each(sources)("$path has no Unicode class", ({ code }) => {
    expect(code).not.toMatch(UNICODE_CLASS)
  })
})
