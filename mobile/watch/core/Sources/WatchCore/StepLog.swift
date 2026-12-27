import Foundation

/// One step of the recorder of the trial. `at` is in milliseconds since 1970.
public struct WatchStep: Codable, Equatable, Sendable {
  public let name: String
  public let at: Int64
  /// The document that it is about, when there is one.
  public let revision: Int64?
}

/// The steps of one process, in test builds only. The watch app and its widget each write their
/// own file, and the app sends both to the iPhone with its next answer.
public struct StepLog: Sendable {
  public static let app = StepLog(named: "steps-app")
  public static let widget = StepLog(named: "steps-widget")

  static let limit = 200

  private let file: URL?

  /// Null: nothing is recorded.
  public init(_ file: URL?) {
    self.file = file
  }

  private init(named name: String) {
    let isOn = Bundle.main.object(forInfoDictionaryKey: "RecordsBackgroundSteps") as? Bool ?? false
    self.init(isOn ? AppGroup.folder?.appendingPathComponent("\(name).json") : nil)
  }

  /// `revision` is not looked for when nothing is recorded.
  public func record(
    _ name: String, revision: @autoclosure () -> Int64? = nil, at date: Date = Date()
  ) {
    guard let file else { return }
    let at = Int64((date.timeIntervalSince1970 * 1000).rounded())
    let steps = self.steps + [WatchStep(name: name, at: at, revision: revision())]
    try? JSONEncoder().encode(Array(steps.suffix(Self.limit))).write(to: file, options: .atomic)
  }

  public var steps: [WatchStep] {
    guard let file, let data = try? Data(contentsOf: file) else { return [] }
    return (try? JSONDecoder().decode([WatchStep].self, from: data)) ?? []
  }

  /// All the steps in one text, or null when there is none.
  public static func text(_ logs: [StepLog] = [app, widget]) -> String? {
    let steps = logs.flatMap(\.steps).sorted { $0.at < $1.at }
    guard !steps.isEmpty, let data = try? JSONEncoder().encode(steps) else { return nil }
    return String(decoding: data, as: UTF8.self)
  }
}
