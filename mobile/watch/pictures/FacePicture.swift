import SwiftUI
import WatchCore
import WidgetKit

/// One face after the other, without starting the app again: take.sh writes the next one in this
/// file, a line `KEY=value` for each variable.
struct FacePictures: View {
  private let file: String
  @State private var asked: [String: String] = [:]

  /// The file that `simctl` gives, or null.
  static let shared = ProcessInfo.processInfo.environment["FACE_SCENE"].map {
    FacePictures(file: $0)
  }

  private init(file: String) { self.file = file }

  var body: some View {
    ZStack {
      if let picture = FacePicture(asked) { picture.id(asked) }
    }
    .task {
      while !Task.isCancelled {
        let next = variables
        if !next.isEmpty, next != asked { asked = next }
        try? await Task.sleep(for: .milliseconds(200))
      }
    }
  }

  private var variables: [String: String] {
    let text = (try? String(contentsOfFile: file, encoding: .utf8)) ?? ""
    let pairs = text.split(separator: "\n").map { $0.split(separator: "=", maxSplits: 1) }
    return Dictionary(
      uniqueKeysWithValues: pairs.filter { $0.count == 2 }.map { (String($0[0]), String($0[1])) })
  }
}

/// The four shapes of the widget at one fixed hour, drawn by the watch app at the size that the
/// system gives them on this watch. `ci-mobile-watch.yml` copies this file and the shapes into the
/// app of the pictures: they are in no other build.
///
/// It proves the words, what fits in the circle and the rectangle, and their colours. A real face
/// curves the corner and chooses the length of its label and of the line: here they are flat, with
/// a length of our own.
private struct FacePicture: View {
  private enum Style: String { case color, oneColor = "one color", dimmed, hidden }

  private let card: FaceCard
  private let style: Style
  private let drawn: String?
  @Environment(\.scenePhase) private var phase

  init?(_ asked: [String: String]) {
    guard let moment = asked["FACE_AT"], let now = ISO8601DateFormatter().date(from: moment)
    else { return nil }
    let file =
      asked["FACE_LOCKED"] != nil
      ? DocumentFile(read: { throw CocoaError(.fileReadNoPermission) })
      : DocumentFile(URL(fileURLWithPath: asked["FACE_DOCUMENT"] ?? "nothing"))
    let words = WatchWords(
      Language(locale: Locale.preferredLanguages.first ?? "en"), .current,
      uses12HourClock: WatchWords.watchUses12HourClock)
    card = FaceCards(from: now, file.content, words).entries[0].card
    style = asked["FACE_STYLE"].flatMap(Style.init(rawValue:)) ?? .color
    drawn = asked["PICTURE_DRAWN"]
  }

  var body: some View {
    GeometryReader { screen in
      let sizes = Sizes(screenWidth: screen.size.width)
      VStack(alignment: .leading, spacing: 6) {
        InlineFace(card: card)
          .font(.system(size: 16))
          .frame(width: sizes.rectangle.width, alignment: .leading)
        RectangularFace(card: card)
          .frame(width: sizes.rectangle.width, height: sizes.rectangle.height)
          .overlay { Rectangle().strokeBorder(.gray.opacity(0.35), lineWidth: 0.5) }
        HStack(spacing: 8) {
          CircularFace(card: card)
            .frame(width: sizes.circle, height: sizes.circle)
            .clipShape(Circle())
          VStack(alignment: .leading, spacing: 0) {
            CornerHour(card: card)
            CornerLabel(card: card).font(.system(size: 12)).lineLimit(1)
          }
        }
        .frame(width: sizes.rectangle.width, alignment: .leading)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .painted(style == .oneColor)
    }
    .ignoresSafeArea()
    .environment(\.widgetRenderingMode, style == .oneColor ? .accented : .fullColor)
    .environment(\.isLuminanceReduced, style == .dimmed)
    .redacted(reason: style == .hidden ? .privacy : [])
    // The watch goes back to its face now and then: take.sh then begins again.
    .onChange(of: phase, initial: true) {
      guard let drawn else { return }
      if phase == .active {
        FileManager.default.createFile(atPath: drawn, contents: nil)
      } else {
        try? FileManager.default.removeItem(atPath: drawn)
      }
    }
  }
}

extension View {
  /// As a face of one colour does it: each point keeps how solid it is, and loses its colour.
  @ViewBuilder
  fileprivate func painted(_ isOneColor: Bool) -> some View {
    if isOneColor { Color.orange.mask(self) } else { self }
  }
}

/// Apple gives the card of the Smart Stack in its guidelines for widgets, and the circle in the ones
/// for complications. The rectangle of a watch face is a little wider than that card.
private struct Sizes {
  let rectangle: CGSize
  let circle: CGFloat

  init(screenWidth: CGFloat) {
    if screenWidth < 170 {
      (rectangle, circle) = (CGSize(width: 152, height: 69.5), 42)
    } else {
      (rectangle, circle) = (CGSize(width: 198, height: 81.5), 50)
    }
  }
}
