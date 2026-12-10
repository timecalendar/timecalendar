// Adapted from T3 Code (pingdotgg/t3code, apps/mobile/plugins, MIT License).
const fs = require("node:fs")
const path = require("node:path")

const { withDangerousMod } = require("expo/config-plugins")

// Pod::Project hands out sequential object UUIDs without collision checks,
// because CocoaPods normally creates Pods.xcodeproj in the same process. A CI
// cache that restores Pods.xcodeproj leaves that allocator behind the objects
// it loaded, so React Native's SPM integration reuses an existing UUID and
// silently corrupts the project graph. The post_install hook re-seeds the
// allocator past the highest UUID already in the project.
const PLUGIN = "withIosCocoaPodsUuidCache"
const MARKER =
  "# timecalendar: repair cached CocoaPods UUID allocation before SPM integration"
const POST_INSTALL_ANCHOR = "post_install do |installer|\n"

const UUID_REPAIR = `    ${MARKER}
    pods_project = installer.pods_project
    existing_uuids = pods_project.objects.map(&:uuid)
    uuid_prefix = pods_project.instance_variable_get(:@uuid_prefix)[0, 6]
    sequential_uuid = /\\A#{Regexp.escape(uuid_prefix)}([0-9A-F]{7})0\\z/
    highest_index = existing_uuids.filter_map do |uuid|
      match = sequential_uuid.match(uuid)
      match && match[1].to_i(16)
    end.max || -1
    next_index = highest_index + 1
    pods_project.instance_variable_set(:@generated_uuids, Array.new(next_index))
    pods_project.instance_variable_set(:@available_uuids, [])
    pods_project.generate_available_uuid_list(1_000)
    Pod::UI.puts "TimeCalendar: reset CocoaPods UUID allocator at #{next_index} (#{existing_uuids.length} existing objects)"
`

function transformPodfile(contents) {
  if (contents.includes(MARKER)) return contents
  if (!contents.includes(POST_INSTALL_ANCHOR)) {
    throw new Error(
      `${PLUGIN}: could not find \`post_install do |installer|\` in ios/Podfile — the Expo template changed; update the plugin anchor.`,
    )
  }
  return contents.replace(
    POST_INSTALL_ANCHOR,
    `${POST_INSTALL_ANCHOR}${UUID_REPAIR}`,
  )
}

function withIosCocoaPodsUuidCache(config) {
  return withDangerousMod(config, [
    "ios",
    (modConfig) => {
      const podfilePath = path.join(
        modConfig.modRequest.platformProjectRoot,
        "Podfile",
      )
      const podfile = fs.readFileSync(podfilePath, "utf8")
      const next = transformPodfile(podfile)
      if (next !== podfile) fs.writeFileSync(podfilePath, next, "utf8")
      return modConfig
    },
  ])
}

withIosCocoaPodsUuidCache.transformPodfile = transformPodfile

module.exports = withIosCocoaPodsUuidCache
