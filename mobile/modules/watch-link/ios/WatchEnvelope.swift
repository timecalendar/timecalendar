import Foundation

/// What the iPhone and the watch give each other: one compressed text in a property
/// list. The format is written in README.md, and the watch app follows it too.
enum WatchEnvelope {
  static let format = 1

  /// Raw DEFLATE (RFC 1951): Apple's `.zlib` writes no zlib header.
  static func compress(_ text: String) throws -> Data {
    try (Data(text.utf8) as NSData).compressed(using: .zlib) as Data
  }

  /// The system may not deliver a context equal to the last one, so each sending has its
  /// own time. The same bytes then reach a watch that lost them.
  static func pack(_ data: Data, sentAt: Date) -> [String: Any] {
    [
      "format": format,
      "data": data,
      "sentAt": Int64(sentAt.timeIntervalSince1970 * 1000)
    ]
  }

  static func open(_ message: [String: Any]) -> String? {
    guard
      message["format"] as? Int == format,
      let data = message["data"] as? Data,
      let text = try? (data as NSData).decompressed(using: .zlib) as Data
    else { return nil }
    return String(data: text, encoding: .utf8)
  }

  /// The revision of the document that the watch holds, in what the watch sends back.
  /// Nil for anything else than a whole positive number that JavaScript holds exactly.
  static func keptRevision(_ message: [String: Any]) -> Int64? {
    guard
      let number = message["kept"] as? NSNumber,
      CFGetTypeID(number) != CFBooleanGetTypeID(),
      let revision = Int64(exactly: number),
      (1...9_007_199_254_740_991).contains(revision)
    else { return nil }
    return revision
  }
}
