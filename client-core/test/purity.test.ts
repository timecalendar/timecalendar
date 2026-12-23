import { globSync, readFileSync } from "node:fs"
import { dirname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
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
  "lint-staged",
  "oxfmt",
  "oxlint",
  "oxlint-tsgolint",
  "typescript7",
  "vite",
  "vitest",
]

const PLATFORM =
  /\b(?:window|document|navigator|localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|WebSocket|process|require|DOM\w+|(?:HTML|SVG)\w*Element|Element|Document|Window|Storage|IDB\w+|Request|Response)\b/u
const UNICODE_CLASS = /\\p\{/iu

const withoutComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, "")

/** The imports of `code`, a file at `path`, that reach outside `src/`. */
const importsLeavingSource = (path: string, code: string) =>
  [...code.matchAll(/\b(?:from|import)\s*\(?\s*["']([^"']+)["']/gu)]
    .map(([, name = ""]) => name)
    .filter(
      (name) =>
        !name.startsWith(".") ||
        !normalize(join(dirname(path), name)).startsWith("src/"),
    )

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
    expect(importsLeavingSource(path, code)).toEqual([])
    expect(code).not.toMatch(/^\s*\/\/\/\s*<reference/mu)
  })

  it("notices an import that leaves the source files", () => {
    const code = `
      import { key } from "../subjects"
      import React from "react"
      import { store } from "../../../web/src/store"
      export * from "../../src-of-another-package"
      const table = import("../../examples/rules.json")
    `
    expect(importsLeavingSource("src/exams/index.ts", code)).toEqual([
      "react",
      "../../../web/src/store",
      "../../src-of-another-package",
      "../../examples/rules.json",
    ])
  })

  it.each(sources)("$path names no browser or Node global", ({ code }) => {
    expect(withoutComments(code)).not.toMatch(PLATFORM)
  })

  // The phone's engine does not support Unicode classes.
  it.each(sources)("$path has no Unicode class", ({ code }) => {
    expect(code).not.toMatch(UNICODE_CLASS)
  })
})
