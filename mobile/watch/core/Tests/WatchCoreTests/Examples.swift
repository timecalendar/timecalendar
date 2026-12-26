import Foundation
import Testing

@testable import WatchCore

/// One file of `mobile/watch/contract/examples`: a document as the iPhone sends it, and what the
/// watch says at some moments.
struct Example: Decodable, Sendable, CustomTestStringConvertible {
  struct FaceMoment: Decodable, Sendable {
    let at: String
    let why: String
    let rule: String
    let rectangle: String
    let small: String
  }
  struct ListMoment: Decodable, Sendable {
    let at: String
    let why: String
    let days: [String: [String]]
    let ending: String
  }

  let face: [FaceMoment]
  let changesFrom: String
  let changes: [String]
  let list: [ListMoment]

  private(set) var name = ""
  private(set) var document: WatchDocument!
  var words: WatchWords { WatchWords(document) }
  var testDescription: String { name }

  private enum CodingKeys: CodingKey { case face, changesFrom, changes, list }

  static let folder = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent()
    .appendingPathComponent("../../../contract/examples").standardizedFileURL

  static let all: [Example] = {
    let files = try! FileManager.default.contentsOfDirectory(atPath: folder.path)
    return files.filter { $0.hasSuffix(".json") }.sorted().map { read($0) }
  }()

  static func named(_ name: String) -> Example { read("\(name).json") }

  private static func read(_ file: String) -> Example {
    let data = try! Data(contentsOf: folder.appendingPathComponent(file))
    var example = try! JSONDecoder().decode(Example.self, from: data)
    example.name = file
    guard case .document(let document) = Reading(documentData(in: data)) else {
      fatalError("The document of \(file) is not read")
    }
    example.document = document
    return example
  }

  /// The bytes that the watch receives.
  static func documentData(in data: Data) -> Data {
    let file = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
    return try! JSONSerialization.data(withJSONObject: file["document"]!)
  }
}

func instant(_ text: String) -> Date { ISO8601DateFormatter().date(from: text)! }
