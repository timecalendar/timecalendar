const fs = require("node:fs/promises")
const path = require("node:path")

const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins")

const BACKUP_RULES = [
  "timecalendar_backup_rules.xml",
  "timecalendar_data_extraction_rules.xml",
]

// Backup must stay enabled: a v3 → v4 device transfer or restore carries the
// Flutter files the migration reads, and the rules scope what is copied.
function applyBackupManifest(manifest) {
  const application = manifest.manifest.application[0]
  application.$["android:allowBackup"] = "true"
  application.$["android:fullBackupContent"] = "@xml/timecalendar_backup_rules"
  application.$["android:dataExtractionRules"] =
    "@xml/timecalendar_data_extraction_rules"
  return manifest
}

async function copyBackupRules(platformProjectRoot) {
  const destination = path.join(platformProjectRoot, "app/src/main/res/xml")
  await fs.mkdir(destination, { recursive: true })
  for (const name of BACKUP_RULES) {
    await fs.copyFile(
      path.join(
        path.dirname(require.resolve("./expo-module.config.json")),
        "backup",
        name,
      ),
      path.join(destination, name),
    )
  }
}

module.exports = function withLegacyMigrationBackup(config) {
  config = withAndroidManifest(config, (mod) => {
    mod.modResults = applyBackupManifest(mod.modResults)
    return mod
  })
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      await copyBackupRules(mod.modRequest.platformProjectRoot)
      return mod
    },
  ])
}

module.exports.applyBackupManifest = applyBackupManifest
module.exports.copyBackupRules = copyBackupRules
module.exports.BACKUP_RULES = BACKUP_RULES
