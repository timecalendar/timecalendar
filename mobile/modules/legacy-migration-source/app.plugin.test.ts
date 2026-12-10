import type { ExpoConfig } from "expo/config"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

type Manifest = {
  manifest: { application: { $: Record<string, string> }[] }
}
type ModConfig = ExpoConfig & { mods?: { android?: Record<string, unknown> } }

// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require("./app.plugin") as ((
  config: ExpoConfig,
) => ModConfig) & {
  applyBackupManifest: (manifest: Manifest) => Manifest
  copyBackupRules: (platformProjectRoot: string) => Promise<void>
  BACKUP_RULES: string[]
}

const manifest = (attributes: Record<string, string> = {}): Manifest => ({
  manifest: { application: [{ $: { "android:name": ".App", ...attributes } }] },
})

describe("legacy-migration-source app.plugin", () => {
  it("forces backup on and points both rule sets at the v3 sources", () => {
    const result = plugin.applyBackupManifest(
      manifest({ "android:allowBackup": "false" }),
    )
    expect(result.manifest.application[0]!.$).toEqual({
      "android:name": ".App",
      "android:allowBackup": "true",
      "android:fullBackupContent": "@xml/timecalendar_backup_rules",
      "android:dataExtractionRules": "@xml/timecalendar_data_extraction_rules",
    })
  })

  it("is idempotent", () => {
    const once = plugin.applyBackupManifest(manifest())
    const twice = plugin.applyBackupManifest(
      JSON.parse(JSON.stringify(once)) as Manifest,
    )
    expect(twice).toEqual(once)
  })

  it.each([
    "timecalendar_backup_rules.xml",
    "timecalendar_data_extraction_rules.xml",
  ])("ships %s covering the Flutter database and preferences", (name) => {
    expect(plugin.BACKUP_RULES).toContain(name)
    const xml = readFileSync(join(__dirname, "backup", name), "utf8")
    expect(xml).toContain('path="app_flutter/simple_database.db"')
    expect(xml).toContain('path="FlutterSharedPreferences.xml"')
  })

  it("registers the Android manifest and resource mods", () => {
    const config = plugin({ name: "TimeCalendar", slug: "timecalendar" })
    expect(config.mods?.android?.manifest).toBeDefined()
    expect(config.mods?.android?.dangerous).toBeDefined()
  })

  it("copies both rule files into res/xml", async () => {
    const root = mkdtempSync(join(tmpdir(), "legacy-backup-plugin-"))
    try {
      await plugin.copyBackupRules(root)
      for (const name of plugin.BACKUP_RULES)
        expect(
          readFileSync(join(root, "app/src/main/res/xml", name), "utf8"),
        ).toBe(readFileSync(join(__dirname, "backup", name), "utf8"))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
