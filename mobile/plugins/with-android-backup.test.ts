import type { ExpoConfig } from "expo/config"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import withAndroidBackup from "./with-android-backup"

const {
  applyAndroidBackupManifest,
  BACKUP_INCLUDES,
  BACKUP_RULES_FILE,
  DATA_EXTRACTION_RULES_FILE,
  DURABLE_BACKUP_INCLUDES,
  LEGACY_V3_BACKUP_INCLUDES,
  renderBackupRulesXml,
  renderDataExtractionRulesXml,
  writeAndroidBackupRules,
} = withAndroidBackup

type Manifest = {
  manifest: { application: { $: Record<string, string> }[] }
}

type ModConfig = ExpoConfig & { mods?: { android?: Record<string, unknown> } }

const sampleManifest = (attributes: Record<string, string> = {}): Manifest => ({
  manifest: {
    application: [{ $: { "android:name": ".MainApplication", ...attributes } }],
  },
})

describe("withAndroidBackup", () => {
  it("pins allowBackup true and wires both Android backup rule sets", () => {
    const result = applyAndroidBackupManifest(
      sampleManifest({ "android:allowBackup": "false" }),
    )

    expect(result.manifest.application[0]!.$).toEqual({
      "android:name": ".MainApplication",
      "android:allowBackup": "true",
      "android:fullBackupContent": "@xml/timecalendar_backup_rules",
      "android:dataExtractionRules": "@xml/timecalendar_data_extraction_rules",
    })
  })

  it("is idempotent on repeated manifest application", () => {
    const once = applyAndroidBackupManifest(sampleManifest())
    const twice = applyAndroidBackupManifest(
      JSON.parse(JSON.stringify(once)) as Manifest,
    )

    expect(twice).toEqual(once)
  })

  it("renders allowlist full-backup-content rules for SQLite, MMKV, and legacy v3 sources", () => {
    const xml = renderBackupRulesXml()

    expect(xml).toContain("<full-backup-content>")
    expect(xml).toContain("</full-backup-content>")
    for (const rule of [
      ...DURABLE_BACKUP_INCLUDES,
      ...LEGACY_V3_BACKUP_INCLUDES,
    ]) {
      expect(xml).toContain(
        `<include domain="${rule.domain}" path="${rule.path}" />`,
      )
    }
    expect(xml).toContain('<include domain="file" path="SQLite/" />')
    expect(xml).toContain('<include domain="file" path="mmkv/" />')
    expect(xml).not.toMatch(/path="(\.|\.?\/)"/)
    expect(xml).not.toContain("com.google.android.gms")
    expect(xml).not.toContain("com.google.firebase")
    expect(xml).not.toContain("timecalendar_widget_snapshot")
  })

  it("renders identical allowlist rules for cloud-backup and device-transfer on Android 12+", () => {
    const xml = renderDataExtractionRulesXml()
    const cloudBlock = xml.match(
      /<cloud-backup>([\s\S]*?)<\/cloud-backup>/,
    )?.[1]
    const transferBlock = xml.match(
      /<device-transfer>([\s\S]*?)<\/device-transfer>/,
    )?.[1]

    expect(cloudBlock).toBeDefined()
    expect(transferBlock).toBeDefined()
    expect(cloudBlock).toBe(transferBlock)

    for (const rule of BACKUP_INCLUDES) {
      expect(cloudBlock).toContain(
        `<include domain="${rule.domain}" path="${rule.path}" />`,
      )
    }
    expect(xml).not.toMatch(/path="(\.|\.?\/)"/)
    expect(xml).not.toContain("com.google.android.gms")
    expect(xml).not.toContain("com.google.firebase")
  })

  it("registers the Android manifest and dangerous resource mods", () => {
    const config = withAndroidBackup({
      name: "TimeCalendar",
      slug: "timecalendar",
    }) as ModConfig

    expect(config.mods?.android?.manifest).toBeDefined()
    expect(config.mods?.android?.dangerous).toBeDefined()
  })

  it("writes both backup XML rule files into app/src/main/res/xml", async () => {
    const root = mkdtempSync(join(tmpdir(), "android-backup-plugin-"))
    try {
      await writeAndroidBackupRules(root)
      expect(
        readFileSync(
          join(root, "app/src/main/res/xml", BACKUP_RULES_FILE),
          "utf8",
        ),
      ).toBe(renderBackupRulesXml())
      expect(
        readFileSync(
          join(root, "app/src/main/res/xml", DATA_EXTRACTION_RULES_FILE),
          "utf8",
        ),
      ).toBe(renderDataExtractionRulesXml())
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
