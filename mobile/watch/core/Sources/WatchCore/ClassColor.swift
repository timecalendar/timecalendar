import Foundation

#if canImport(SwiftUI)
  import SwiftUI
#endif

/// One solid colour, each part from 0 to 1.
public struct RGB: Equatable, Sendable {
  let red, green, blue: Double

  public static let black = RGB(red: 0, green: 0, blue: 0)
  public static let white = RGB(red: 1, green: 1, blue: 1)
  /// The words of a card that come after its name and its room.
  public static let secondary = RGB(red: 0.78, green: 0.78, blue: 0.8)
  /// The rose of TimeCalendar on a dark screen, for what is an exam. Its words are black.
  public static let exam = RGB(red: 1, green: 0x40 / 255, blue: 0x81 / 255)
  /// The sign of old data.
  public static let warning = RGB(red: 1, green: 0xB3 / 255, blue: 0)

  func mixed(with other: RGB, _ part: Double) -> RGB {
    func mix(_ one: Double, _ other: Double) -> Double { one + (other - one) * part }
    return RGB(
      red: mix(red, other.red), green: mix(green, other.green), blue: mix(blue, other.blue))
  }

  /// As WCAG counts it: 1 for two equal colours, 21 for black and white.
  func contrast(with other: RGB) -> Double {
    let (one, two) = (luminance, other.luminance)
    return (max(one, two) + 0.05) / (min(one, two) + 0.05)
  }

  private var luminance: Double {
    func linear(_ part: Double) -> Double {
      part <= 0.04045 ? part / 12.92 : pow((part + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
  }
}

/// The colour of a class on the black screen of a watch. The iPhone sends any `#RRGGBB`, and most
/// of its palette is made for a white page.
public struct ClassColor: Equatable, Sendable {
  /// The colour of the class, as light as it must be to be seen on black and on its card.
  public let mark: RGB
  /// Behind the words of its card.
  public let card: RGB

  /// What a mark needs to be seen beside what is around it.
  static let floor = 3.0

  public init(_ hex: String) {
    let color = RGB(hex) ?? Self.unknown
    // More and more white, until it can be seen.
    let marks = stride(from: 0, through: 1, by: 0.05).map { color.mixed(with: .white, $0) }
    let mark = marks.first { $0.contrast(with: Self.card(of: $0)) >= Self.floor } ?? .white
    self.mark = mark
    card = Self.card(of: mark)
  }

  private static func card(of mark: RGB) -> RGB { RGB.black.mixed(with: mark, 0.24) }

  /// The one of the iPhone app for a colour that it cannot read.
  private static let unknown = RGB("#64748B")!
}

extension RGB {
  /// `#RRGGBB`
  init?(_ hex: String) {
    guard hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16)
    else { return nil }
    func part(_ shift: UInt32) -> Double { Double((value >> shift) & 0xFF) / 255 }
    self.init(red: part(16), green: part(8), blue: part(0))
  }
}

#if canImport(SwiftUI)
  extension Color {
    public init(_ color: RGB) {
      self.init(red: color.red, green: color.green, blue: color.blue)
    }
  }
#endif
