import Compression
import Foundation

/// What the iPhone and the watch give each other: one compressed text in a property
/// list. The format is written in README.md, and the watch app follows it too.
enum WatchEnvelope {
  static let format = 1

  /// The most that a text can hold once unpacked. 60 KB can hide 60 MB.
  static let maximumTextBytes = 1024 * 1024

  /// Raw DEFLATE (RFC 1951): Apple's `.zlib` writes no zlib header.
  static func compress(_ text: String) throws -> Data {
    try (Data(text.utf8) as NSData).compressed(using: .zlib) as Data
  }

  /// The system may not deliver a context equal to the last one, so each sending has its
  /// own time. The same bytes then reach a watch that lost them.
  static func pack(_ data: Data, sentAt: Int64) -> [String: Any] {
    ["format": format, "data": data, "sentAt": sentAt]
  }

  static func isOurs(_ message: [String: Any]) -> Bool {
    message["format"] as? Int == format && message["data"] is Data && message["sentAt"] is NSNumber
  }

  /// Nil for a text above the limit, found without unpacking the rest of it.
  static func open(_ message: [String: Any]) -> String? {
    guard message["format"] as? Int == format, let data = message["data"] as? Data else { return nil }
    let packed = [UInt8](data)
    // One byte more than the limit tells a text that is too long from one that just fits.
    let room = maximumTextBytes + 1
    var text = [UInt8](repeating: 0, count: room)
    let size = compression_decode_buffer(&text, room, packed, packed.count, nil, COMPRESSION_ZLIB)
    guard (1...maximumTextBytes).contains(size) else { return nil }
    return String(bytes: text.prefix(size), encoding: .utf8)
  }

  /// The revision of the document that the watch holds, in what the watch sends back.
  /// It is read alone: nothing is unpacked for it.
  static func keptRevision(_ message: [String: Any]) -> Int64? {
    guard
      let number = message["kept"] as? NSNumber,
      CFGetTypeID(number) != CFBooleanGetTypeID(),
      let revision = Int64(exactly: number)
    else { return nil }
    return validRevision(revision)
  }

  /// A whole positive number that JavaScript holds exactly, or nil.
  static func validRevision(_ revision: Int64) -> Int64? {
    (1...9_007_199_254_740_991).contains(revision) ? revision : nil
  }
}
