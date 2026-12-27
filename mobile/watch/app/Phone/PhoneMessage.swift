import Foundation
import WatchCore

/// What the iPhone and the watch give each other. The iPhone's side is
/// `modules/watch-link/ios/WatchEnvelope.swift`, and `watch/tests` plays both together.
enum PhoneMessage {
  private static let format = 1

  /// The document as the iPhone wrote it, or null for what is not one.
  static func document(in message: [String: Any]) -> Data? {
    guard message["format"] as? Int == format, let data = message["data"] as? Data else {
      return nil
    }
    // Raw DEFLATE: `.zlib` reads no zlib header.
    return try? (data as NSData).decompressed(using: .zlib) as Data
  }

  /// The answer of the watch. `sentAt` is in milliseconds since 1970. `steps` is the text of the recorder, in test builds only.
  static func answer(_ kept: DocumentKeeper.Kept, steps: String?, sentAt: Int64) -> [String: Any]? {
    var answer: [String: Any] = ["sentAt": sentAt]
    switch kept {
    case .unknown: return nil
    case .nothing: break
    case .revision(let revision): answer["kept"] = revision
    }
    if let steps, let data = try? (Data(steps.utf8) as NSData).compressed(using: .zlib) {
      answer["format"] = format
      answer["data"] = data as Data
    }
    return answer
  }
}
