import Foundation

enum WatchBuild {
  /// Written by `watch/app.plugin.js` with the watch app. The iPhone's copy from the App
  /// Store can come without the `Watch` folder, so the folder is no proof.
  static let hasWatchApp = Bundle.main.object(forInfoDictionaryKey: "HasWatchApp") as? Bool ?? false

  /// The same rule as `parseBackendEnvironmentCapability`: anything unknown is production.
  static func isForTests(config: Data?) -> Bool {
    guard
      let config,
      let json = try? JSONSerialization.jsonObject(with: config) as? [String: Any],
      let extra = json["extra"] as? [String: Any],
      let capability = extra["backendEnvironmentCapability"] as? String
    else { return false }
    return ["development", "preview"].contains(capability)
  }
}
