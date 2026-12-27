import fs from "node:fs"
import path from "node:path"
import { parse } from "yaml"

interface Step {
  name?: string
  if?: string
  run?: string
  env?: Record<string, string>
}
interface Workflow {
  on: { push?: { paths?: string[] } }
  jobs: Record<
    string,
    { if?: string; needs?: string | string[]; steps?: Step[] }
  >
}

const parseWorkflow = (text: string) => parse(text) as Workflow
const readWorkflow = (name: string): Workflow =>
  parseWorkflow(
    fs.readFileSync(path.join(__dirname, "../.github/workflows", name), "utf8"),
  )

/** The `paths:` list of the push trigger, in order. */
function pushPaths({ on }: Workflow): string[] {
  if (!on.push?.paths) throw new Error("No path filter on push")
  return on.push.paths
}

/**
 * One pattern of a path filter, as a regular expression for the whole path. See
 * "Filter pattern cheat sheet" in GitHub's workflow syntax.
 */
function toRegExp(pattern: string): RegExp {
  const source = pattern.replace(
    /\*\*\/|\*\*|\*|\[[^\]]+\]|[?+]|[^*[?+]/g,
    (token, index: number) => {
      // Whole folders, or none: `docs/**/*.md` finds `docs/README.md`.
      if (token === "**/" && (index === 0 || pattern[index - 1] === "/"))
        return "(?:.*/)?"
      if (token === "**/") return ".*/"
      if (token === "**") return ".*"
      if (token === "*") return "[^/]*"
      // A list of characters, and `?` and `+` after one, read the same here.
      if (/^(?:\[|[?+]$)/.test(token)) return token
      return token.replace(/[.^${}()|\]\\]/, "\\$&")
    },
  )
  return new RegExp(`^${source}$`)
}

/**
 * Whether a push of this file starts the workflow: the last pattern that matches
 * the file decides, and "!" in front excludes.
 */
const starts = (paths: readonly string[], file: string): boolean =>
  paths.reduce((included, pattern) => {
    const excludes = pattern.startsWith("!")
    return toRegExp(excludes ? pattern.slice(1) : pattern).test(file)
      ? !excludes
      : included
  }, false)

describe("the path filter is read as GitHub reads it", () => {
  // The examples of its documentation, then what they leave out.
  it.each([
    [["*"], ["README.md", "server.rb"], ["docs/README.md"]],
    [["*.jsx?"], ["page.js", "page.jsx"], ["page.jsxx", "a/page.js"]],
    [["**"], ["all/the/files.md"], []],
    [["**.js"], ["index.js", "src/js/app.js"], ["index.ts"]],
    [["docs/*"], ["docs/file.txt"], ["docs/a/file.txt"]],
    [["docs/**"], ["docs/mona/octocat.txt"], ["my/docs/a.txt", "docsy/a"]],
    [
      ["docs/**/*.md"],
      ["docs/README.md", "docs/mona/hello.md", "docs/a/markdown/file.md"],
      ["docs/file.txt", "docsREADME.md"],
    ],
    [["**/docs/**"], ["docs/hello.md", "dir/docs/file.txt"], ["mydocs/a.md"]],
    [["**/README.md"], ["README.md", "js/README.md"], ["MY-README.md"]],
    [["**/*src/**"], ["a/src/app.js", "my-src/code/js/app.js"], ["src"]],
    [
      ["**/migrate-*.sql"],
      ["migrate-10909.sql", "db/sept/migrate-v1.sql"],
      ["db/migrate.sql"],
    ],
    [["*.md", "!README.md"], ["hello.md"], ["README.md", "docs/hello.md"]],
    [
      ["*.md", "!README.md", "README*"],
      ["hello.md", "README.md", "README.doc"],
      [],
    ],
    [["v[0-9]+.txt"], ["v1.txt", "v12.txt"], ["v.txt", "va.txt", "v1xtxt"]],
  ])("%j", (paths, matching, others) => {
    expect(matching.filter((file) => !starts(paths, file))).toEqual([])
    expect(others.filter((file) => starts(paths, file))).toEqual([])
  })

  it("reads a pattern whatever its quotes", () => {
    const paths = pushPaths(
      parseWorkflow(`
"on":
  push:
    paths: # A list with every way to write a pattern.
      - mobile/**
      - "client-core/**"

      - '!client-core/**'
jobs: {}
`),
    )
    expect(paths).toEqual(["mobile/**", "client-core/**", "!client-core/**"])
    expect(starts(paths, "client-core/src/index.ts")).toBe(false)
  })
})

describe("a change of the shared rules reaches the phone", () => {
  const RULE = "client-core/src/exams/detection.ts"

  it.each(["ci-mobile.yml", "mobile-ota.yaml"])("starts %s", (name) => {
    const paths = pushPaths(readWorkflow(name))
    expect(starts(paths, RULE)).toBe(true)
    expect(starts(paths, "mobile/src/app/_layout.tsx")).toBe(true)
    expect(starts(paths, "web/src/router.tsx")).toBe(false)
  })

  it.each([
    "client-core/README.md",
    "client-core/test/sync/testing.test.ts",
    "client-core/examples/classes.json",
  ])("checks %s without publishing an update", (file) => {
    expect(starts(pushPaths(readWorkflow("ci-mobile.yml")), file)).toBe(true)
    expect(starts(pushPaths(readWorkflow("mobile-ota.yaml")), file)).toBe(false)
  })

  // Without the dots, pnpm installs the phone's own packages only.
  it.each([
    "ci-mobile.yml",
    "ci-mobile-e2e.yml",
    "ci-mobile-watch.yml",
    "mobile-ota.yaml",
  ])("installs the shared rules with the phone in %s", (name) => {
    const installs = Object.values(readWorkflow(name).jobs)
      .flatMap(({ steps = [] }) => steps.map(({ run = "" }) => run))
      .flatMap((run) => run.match(/pnpm install .*/g) ?? [])
    expect(installs.length).toBeGreaterThan(0)
    for (const install of installs)
      expect(install).toContain('--filter "mobile..."')
  })
})

describe("the build with the watch app", () => {
  it.each([
    ["mobile/watch/app/TimeCalendarWatchApp.swift", true],
    ["mobile/watch/channels.json", true],
    ["mobile/watch/core/Sources/WatchCore/Face.swift", true],
    ["mobile/modules/schedule-widget/app.plugin.js", true],
    ["mobile/scripts/read-ios-package.js", true],
    // It takes hosted Macs, so nothing else starts it.
    ["mobile/watch/README.md", false],
    ["mobile/watch/core/Tests/WatchCoreTests/DayTests.swift", false],
    ["mobile/watch/contract/examples/holiday.json", false],
    ["mobile/watch/tests/main.swift", false],
    ["mobile/src/app/_layout.tsx", false],
    ["mobile/package.json", false],
  ])("after a change of %s: %s", (file, isBuilt) => {
    expect(starts(pushPaths(readWorkflow("ci-mobile-watch.yml")), file)).toBe(
      isBuilt,
    )
  })
})

describe("the fixed screens of the watch pictures", () => {
  it("are compiled by the CI of the watch app alone, never for a store", () => {
    const folder = path.join(__dirname, "../.github/workflows")
    const files = [
      ...fs.readdirSync(folder).map((name) => path.join(folder, name)),
      path.join(__dirname, "watch/app.plugin.js"),
      path.join(__dirname, "app.config.ts"),
      path.join(__dirname, "mobile-release.config.json"),
    ]
    const asking = files.filter((file) =>
      fs.readFileSync(file, "utf8").includes("WATCH_PICTURES"),
    )
    expect(asking.map((file) => path.basename(file))).toEqual([
      "ci-mobile-watch.yml",
    ])
    // The archive of that workflow is the program of a store.
    const { jobs } = readWorkflow("ci-mobile-watch.yml")
    expect(JSON.stringify(jobs.archive)).not.toContain("WATCH_PICTURES")
  })

  it("are nowhere else in the program", () => {
    const app = path.join(__dirname, "watch/app")
    const picture = fs.readFileSync(
      path.join(app, "Screens/Picture.swift"),
      "utf8",
    )
    expect(picture.startsWith("#if WATCH_PICTURES\n")).toBe(true)
    expect(picture.trimEnd().endsWith("\n#endif")).toBe(true)
  })

  it("show the watch face from a file that no target has", () => {
    // In the workflow, the job of the pictures alone copies it into the app.
    const { jobs } = readWorkflow("ci-mobile-watch.yml")
    expect(JSON.stringify(jobs.start)).toContain("FacePicture.swift")
    expect(JSON.stringify(jobs.archive)).not.toContain("FacePicture.swift")
    for (const part of ["app", "widget"]) {
      const files = fs.readdirSync(path.join(__dirname, "watch", part), {
        recursive: true,
        encoding: "utf8",
      })
      expect(
        files.filter((name) => name.endsWith("FacePicture.swift")),
      ).toEqual([])
    }
  })
})

describe("what reaches a phone was checked", () => {
  const RUN = "node mobile/scripts/check-release.js"
  // With one of these, a job starts after a job that failed.
  const ANYWAY = /always|failure|cancelled/

  it.each([
    {
      name: "mobile-ota.yaml",
      releases: ["preview-dispatch", "production"],
      // Going back is the remedy: a red check must not delay it.
      when: "inputs.action == 'publish'",
      channel: "${{ inputs.channel }}",
    },
    {
      name: "mobile-release.yaml",
      releases: ["release-ios", "release-android"],
      when: undefined,
      channel: "${{ inputs.profile }}",
    },
  ])(
    "$name checks the commit that was asked for",
    ({ name, releases, when, channel }) => {
      const { jobs } = readWorkflow(name)
      // The commit is known before, and nothing is needed after.
      const [checkout, check] = jobs.target!.steps!.slice(-2)
      expect(check).toMatchObject({
        run: `${RUN} --commit "$COMMIT" --channel "$CHANNEL"`,
        env: {
          COMMIT: "${{ steps.target.outputs.ref }}",
          CHANNEL: channel,
        },
      })
      expect([checkout?.if, check?.if]).toEqual([when, when])
      for (const release of releases) {
        expect(jobs[release]?.needs).toBe("target")
        expect(jobs[release]?.if).not.toMatch(ANYWAY)
      }
    },
  )

  it("checks a commit of main before its update and its builds", () => {
    const { jobs } = readWorkflow("mobile-ota.yaml")
    expect(jobs.queue!.steps!.at(-1)?.run).toBe(
      `${RUN} --commit "$GITHUB_SHA" --channel preview`,
    )
    for (const release of ["preview", "preview-binary"]) {
      expect(jobs[release]?.needs).toBe("queue")
      expect(jobs[release]?.if).toBe(jobs.queue?.if)
      expect(jobs[release]?.if).not.toMatch(ANYWAY)
    }
  })

  it("leaves no job that publishes or builds without a check", () => {
    for (const name of ["mobile-ota.yaml", "mobile-release.yaml"])
      for (const [job, { needs }] of Object.entries(readWorkflow(name).jobs))
        if (job !== "queue" && job !== "target")
          expect([job, needs]).toEqual([
            job,
            expect.stringMatching(/^(?:queue|target)$/),
          ])
  })

  it("checks these workflows when they change", () => {
    const paths = pushPaths(readWorkflow("ci-mobile.yml"))
    for (const name of ["mobile-ota.yaml", "mobile-release.yaml"])
      expect(starts(paths, `.github/workflows/${name}`)).toBe(true)
  })
})
