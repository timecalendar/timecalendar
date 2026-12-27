import Foundation
import Testing

@testable import WatchCore

@Suite struct ClassColorTests {
  /// The iPhone sends any `#RRGGBB`: its palettes, and what the student or the school chose.
  /// One value out of 15 is enough: the words are the least readable on the lightest card, the one
  /// of white, which is here. And a mark is chosen only when it is seen on its card, which is
  /// never darker than black.
  private static let all: [String] = {
    let parts = stride(from: 0, through: 255, by: 15).map { String(format: "%02X", $0) }
    return parts.flatMap { red in
      parts.flatMap { green in parts.map { blue in "#\(red)\(green)\(blue)" } }
    }
  }()

  @Test func everyColorIsSeenOnBlackAndOnItsCard() {
    var worst = (black: 21.0, card: 21.0)
    for hex in Self.all {
      let color = ClassColor(hex)
      worst.black = min(worst.black, color.mark.contrast(with: .black))
      worst.card = min(worst.card, color.mark.contrast(with: color.card))
    }
    #expect(worst.black >= 3)
    #expect(worst.card >= 3)
  }

  @Test func theWordsAreReadOnEveryCard() {
    var worst = (white: 21.0, secondary: 21.0)
    for hex in Self.all {
      let card = ClassColor(hex).card
      worst.white = min(worst.white, RGB.white.contrast(with: card))
      worst.secondary = min(worst.secondary, RGB.secondary.contrast(with: card))
    }
    #expect(worst.white >= 7)
    #expect(worst.secondary >= 4.5)
    #expect(RGB.black.contrast(with: .exam) >= 4.5)
    #expect(RGB.warning.contrast(with: .black) >= 4.5)
  }

  @Test func aColorThatIsSeenIsNotChanged() {
    #expect(ClassColor("#FF9800").mark == RGB("#FF9800"))
    #expect(ClassColor("#283593").mark != RGB("#283593"))
    // Two classes that the iPhone tells apart stay different.
    let palette = [
      "#C62828", "#AD1457", "#6A1B9A", "#283593", "#1565C0", "#00838F", "#00695C", "#2E7D32",
      "#558B2F", "#BF360C", "#5D4037", "#455A64",
    ]
    let marks = palette.map { ClassColor($0).mark }
    for (index, mark) in marks.enumerated() {
      #expect(!marks.prefix(index).contains(mark))
    }
  }

  @Test func aWrongColorHasTheOneOfTheIPhone() {
    #expect(ClassColor("red") == ClassColor("#64748B"))
  }
}
