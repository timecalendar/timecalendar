import Foundation

enum WatchBuild {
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
