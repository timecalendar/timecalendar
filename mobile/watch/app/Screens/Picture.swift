#if WATCH_PICTURES
  import SwiftUI
  import WatchCore

  /// One fixed screen at one fixed hour, for the pictures of `ci-mobile-watch.yml`. That workflow
  /// alone sets `WATCH_PICTURES`, so no build of a store has this file in its program.
  struct Picture: View {
    private let holding: DocumentKeeper.Holding
    private let now: Date
    private let path: [Route]
    private let top: String?
    private let textSize: DynamicTypeSize?
    private let isDimmed: Bool
    private let isPrivate: Bool
    /// The file that tells `take.sh` that the screen is there.
    private let drawn: String?

    /// The screen that `simctl` asks for, or null for the real app.
    static let asked = Picture(ProcessInfo.processInfo.environment)

    private init?(_ asked: [String: String]) {
      guard let moment = asked["PICTURE_AT"], let now = ISO8601DateFormatter().date(from: moment)
      else { return nil }
      self.now = now
      let isLocked = asked["PICTURE_LOCKED"] != nil
      let keeper = DocumentKeeper(
        isLocked ? DocumentFile(read: { throw CocoaError(.fileReadNoPermission) }) : nil)
      keeper.refresh()
      // The simulator reads the files of the Mac.
      for file in (asked["PICTURE_DOCUMENTS"] ?? "").split(separator: ":") {
        keeper.receive((try? Data(contentsOf: URL(fileURLWithPath: String(file)))) ?? Data())
      }
      holding = keeper.holding
      path =
        switch asked["PICTURE_OPEN"] {
        case nil: []
        case "notice": [.notice]
        case "all day": [.allDayBeforeNext]
        case .some(let uid): [.event(uid)]
        }
      top = asked["PICTURE_TOP"]
      textSize = asked["PICTURE_LARGEST_TEXT"] == nil ? nil : .accessibility3
      isDimmed = asked["PICTURE_DIMMED"] != nil
      isPrivate = asked["PICTURE_PRIVATE"] != nil
      drawn = asked["PICTURE_DRAWN"]
    }

    var body: some View {
      let screen = TimetableScreen(
        holding: holding, now: now, isDimmed: isDimmed, path: path, top: top
      )
      .redacted(reason: isPrivate ? .privacy : [])
      .onAppear {
        if let drawn { FileManager.default.createFile(atPath: drawn, contents: nil) }
      }
      if let textSize { screen.dynamicTypeSize(textSize) } else { screen }
    }
  }
#endif
