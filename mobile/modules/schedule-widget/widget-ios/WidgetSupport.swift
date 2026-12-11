import SwiftUI
import UIKit
import WidgetKit

/// French and English widget copy. The language follows the app's own setting
/// (the snapshot locale); before the first snapshot it follows the device.
struct WidgetStrings {
  let isFrench: Bool

  init(locale: String?) {
    let language = locale ?? Locale.preferredLanguages.first ?? "en"
    isFrench = language.hasPrefix("fr")
  }

  var widgetName: String { isFrench ? "Emploi du temps" : "Schedule" }
  var widgetDescription: String {
    isFrench
      ? "Votre prochain cours et la suite de votre journée."
      : "Your next class and the rest of your day."
  }
  var now: String { isFrench ? "En cours" : "Now" }
  var today: String { isFrench ? "Aujourd’hui" : "Today" }
  var tomorrow: String { isFrench ? "Demain" : "Tomorrow" }
  var noUpcoming: String { isFrench ? "Aucun cours à venir" : "No upcoming classes" }
  var openApp: String { isFrench ? "Ouvrir TimeCalendar" : "Open TimeCalendar" }
  var untitled: String { isFrench ? "Sans titre" : "Untitled" }
  var exam: String { isFrench ? "Examen" : "Exam" }

  func inMinutes(_ minutes: Int) -> String {
    isFrench ? "Dans \(minutes) min" : "In \(minutes) min"
  }

  func until(_ time: String) -> String {
    isFrench ? "Jusqu’à \(time)" : "Until \(time)"
  }

  func moreEvents(_ count: Int) -> String {
    if isFrench {
      return count == 1 ? "+1 autre cours" : "+\(count) autres cours"
    }
    return count == 1 ? "+1 more class" : "+\(count) more classes"
  }

  func classes(_ count: Int) -> String {
    if isFrench { return "\(count) cours" }
    return count == 1 ? "1 class" : "\(count) classes"
  }

  func tasks(_ count: Int) -> String {
    if isFrench { return count == 1 ? "1 tâche" : "\(count) tâches" }
    return count == 1 ? "1 task" : "\(count) tasks"
  }

  func title(_ event: WidgetEvent) -> String {
    guard let title = event.title, !title.isEmpty else { return untitled }
    return title
  }
}

/// Date formatting in the snapshot's display zone and language.
struct WidgetFormat {
  let locale: Locale
  let timeZone: TimeZone

  init(snapshot: WidgetSnapshot?) {
    locale = snapshot.map { Locale(identifier: $0.locale) } ?? .current
    timeZone = snapshot?.zone ?? .current
  }

  private func string(_ date: Date, template: String) -> String {
    let formatter = DateFormatter()
    formatter.locale = locale
    formatter.timeZone = timeZone
    formatter.setLocalizedDateFormatFromTemplate(template)
    return formatter.string(from: date)
  }

  func time(_ date: Date) -> String { string(date, template: "jmm") }
  func timeRange(_ event: WidgetEvent) -> String {
    "\(time(event.start)) – \(time(event.end))"
  }
  func weekdayShort(_ date: Date) -> String { string(date, template: "EEE") }
  func weekdayLong(_ date: Date) -> String { string(date, template: "EEEE") }
  func dayNumber(_ date: Date) -> String { string(date, template: "d") }
  func dayMonth(_ date: Date) -> String { string(date, template: "dMMM") }
}

extension Color {
  /// TimeCalendar rose: #E91E63 in light mode, #FF4081 in dark mode.
  static let timeCalendarAccent = Color(
    UIColor { traits in
      traits.userInterfaceStyle == .dark
        ? UIColor(red: 1.0, green: 0x40 / 255, blue: 0x81 / 255, alpha: 1)
        : UIColor(red: 0xE9 / 255, green: 0x1E / 255, blue: 0x63 / 255, alpha: 1)
    }
  )

  /// An event's `#RRGGBB`; unreadable values fall back to the accent.
  init(eventHex hex: String) {
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    guard digits.count == 6, let value = UInt32(digits, radix: 16) else {
      self = .timeCalendarAccent
      return
    }
    self = Color(
      red: Double((value >> 16) & 0xFF) / 255,
      green: Double((value >> 8) & 0xFF) / 255,
      blue: Double(value & 0xFF) / 255
    )
  }
}

extension View {
  /// The system container background (iOS 17+: StandBy, tinted and clear
  /// home screens and the Lock Screen draw it natively); a padded plain
  /// background on iOS 16.
  @ViewBuilder
  func scheduleWidgetBackground(_ family: WidgetFamily) -> some View {
    let isAccessory = family == .accessoryInline || family == .accessoryCircular
      || family == .accessoryRectangular
    if #available(iOS 17.0, *) {
      if isAccessory {
        containerBackground(for: .widget) { Color.clear }
      } else {
        containerBackground(for: .widget) { Color(UIColor.systemBackground) }
      }
    } else if isAccessory {
      self
    } else {
      padding(16).background(Color(UIColor.systemBackground))
    }
  }
}
