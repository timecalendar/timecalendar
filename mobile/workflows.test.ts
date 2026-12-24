import fs from "node:fs"
import path from "node:path"

const readWorkflow = (name: string): string =>
  fs.readFileSync(path.join(__dirname, "../.github/workflows", name), "utf8")

/** The `paths:` list of the push trigger, in order. */
function pushPaths(workflow: string): string[] {
  const block = /^ {2}push:\n(?: {4}.*\n)*? {4}paths:\n((?: {6}.*\n)+)/m.exec(
    workflow,
  )?.[1]
  if (block === undefined) throw new Error("No path filter on push")
  return [...block.matchAll(/^ {6}- "?([^"\n]+)"?$/gm)].map(
    ([, pattern = ""]) => pattern,
  )
}

/**
 * Whether a push of this file starts the workflow, as GitHub reads the filter:
 * the last pattern that matches the file decides, and "!" excludes.
 */
function starts(paths: readonly string[], file: string): boolean {
  return paths.reduce((included, pattern) => {
    const excludes = pattern.startsWith("!")
    const matcher = pattern
      .slice(excludes ? 1 : 0)
      .split("**")
      .map((part) =>
        part.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*"),
      )
      .join(".*")
    return new RegExp(`^${matcher}$`).test(file) ? !excludes : included
  }, false)
}

describe("a change of the shared rules reaches the phone", () => {
  const RULE = "client-core/src/exams/detection.ts"

  it.each(["ci-mobile.yml", "mobile-ota.yaml"])("starts %s", (name) => {
    const paths = pushPaths(readWorkflow(name))
    expect(starts(paths, RULE)).toBe(true)
    expect(starts(paths, "mobile/src/app/_layout.tsx")).toBe(true)
    expect(starts(paths, "web/src/router.tsx")).toBe(false)
  })

  it("does not publish an update for a document", () => {
    const paths = pushPaths(readWorkflow("mobile-ota.yaml"))
    expect(starts(paths, "client-core/README.md")).toBe(false)
  })

  // Without the dots, pnpm installs the phone's own packages only.
  it.each(["ci-mobile.yml", "ci-mobile-e2e.yml", "mobile-ota.yaml"])(
    "installs the shared rules with the phone in %s",
    (name) => {
      const installs = readWorkflow(name).match(/pnpm install .*/g) ?? []
      expect(installs.length).toBeGreaterThan(0)
      for (const install of installs)
        expect(install).toContain('--filter "mobile..."')
    },
  )
})
