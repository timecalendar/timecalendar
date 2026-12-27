import plist from "@expo/plist"
import type { ExpoConfig } from "expo/config"
import { compileModsAsync } from "expo/config-plugins"
import fs from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withWatchApp = require("./app.plugin") as (
  config: ExpoConfig,
) => ExpoConfig

const FIXTURE = join(__dirname, "../plugins/__fixtures__/sdk58/project.pbxproj")

/** What the watch app and its widget know of the recorder, in a build of this kind. */
async function readRecorder(backendEnvironmentCapability?: string) {
  const root = fs.mkdtempSync(join(tmpdir(), "watch-recorder-"))
  try {
    const project = join(root, "ios/App.xcodeproj")
    fs.mkdirSync(project, { recursive: true })
    fs.copyFileSync(FIXTURE, join(project, "project.pbxproj"))
    await compileModsAsync(
      withWatchApp({
        name: "TimeCalendar",
        slug: "timecalendar",
        icon: join(__dirname, "../assets/images/icon.png"),
        ios: { bundleIdentifier: "com.example.app" },
        extra: { backendEnvironmentCapability },
      }),
      { projectRoot: root, platforms: ["ios"] },
    )
    return ["TimeCalendarWatch", "TimeCalendarWatchWidget"].map((name) => {
      const file = join(root, "ios", name, "Info.plist")
      return plist.parse(fs.readFileSync(file, "utf8")).RecordsBackgroundSteps
    })
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
}

describe("the recorder of the watch", () => {
  it.each(["development", "preview"])("is on in a %s build", async (kind) => {
    expect(await readRecorder(kind)).toEqual([true, true])
  })

  it.each(["production", "staging", undefined])(
    "is off in a %s build",
    async (kind) => {
      expect(await readRecorder(kind)).toEqual([false, false])
    },
  )
})
