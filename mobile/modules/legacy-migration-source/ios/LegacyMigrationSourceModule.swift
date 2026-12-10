import ExpoModulesCore
import Foundation

public class LegacyMigrationSourceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LegacyMigrationSource")
    AsyncFunction("getLegacyMigrationSource") { () throws -> [String: Any] in
      guard Bundle.main.bundleIdentifier == "fr.samuelprak.timecalendar" else {
        throw Exception(name: "INELIGIBLE_APPLICATION_ID", description: "INELIGIBLE_APPLICATION_ID", code: "INELIGIBLE_APPLICATION_ID")
      }
      // Before the first unlock (App Prewarming, a background push wake-up),
      // Documents/ and NSUserDefaults read as missing or empty. Fail with a
      // retryable code rather than reporting an absent v3 install.
      guard Self.isProtectedDataAvailable() else {
        throw Self.protectedDataUnavailable()
      }
      let metadata: [String: Any]?
      do {
        let documents = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
        metadata = try LegacyDatabaseSource.discover(in: documents)
      } catch {
        guard Self.isProtectedDataAvailable() else { throw Self.protectedDataUnavailable() }
        throw Exception(name: "SOURCE_OPEN_FAILED", description: "SOURCE_OPEN_FAILED", code: "SOURCE_OPEN_FAILED")
      }
      let preferences = Dictionary(uniqueKeysWithValues: LegacyPreferences.keys.map { key in
        let read = LegacyPreferenceReader.read(key: "flutter." + key)
        let result = read["state"] as? String == "read_failed"
          ? ["state": "read_failed"]
          : LegacyPreferences.classify(read["object"], key: key)
        return (key, result)
      })
      // The device may have locked while reading: an empty read is untrustworthy.
      guard Self.isProtectedDataAvailable() else {
        throw Self.protectedDataUnavailable()
      }
      return [
        "database": metadata as Any? ?? NSNull(),
        "preferences": preferences,
        "platformEvidence": ["preferenceBackend": "ios-user-defaults"]
      ]
    }
  }

  private static func isProtectedDataAvailable() -> Bool {
    LegacyPreferenceReader.isProtectedDataAvailable()
  }

  private static func protectedDataUnavailable() -> Exception {
    Exception(name: "PROTECTED_DATA_UNAVAILABLE", description: "PROTECTED_DATA_UNAVAILABLE", code: "PROTECTED_DATA_UNAVAILABLE")
  }
}
