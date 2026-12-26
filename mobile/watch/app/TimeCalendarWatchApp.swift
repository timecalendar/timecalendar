import SwiftUI
import WatchCore

@main
struct TimeCalendarWatchApp: App {
  private let words = WatchWords(
    Language(locale: Locale.preferredLanguages.first ?? "en"), .current)

  var body: some Scene {
    WindowGroup {
      Text(verbatim: words.openPhone)
    }
  }
}
