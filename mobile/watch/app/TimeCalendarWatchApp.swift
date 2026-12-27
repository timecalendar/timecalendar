import SwiftUI
import WatchCore

@main
struct TimeCalendarWatchApp: App {
  init() {
    PhoneLink.shared.start()
  }

  var body: some Scene {
    WindowGroup {
      #if WATCH_PICTURES
        if let picture = Picture.asked { picture } else { RootView() }
      #else
        RootView()
      #endif
    }
    .backgroundTask(.watchConnectivity) {
      await PhoneLink.shared.finishDeliveries()
    }
  }
}

private struct RootView: View {
  @ObservedObject private var link = PhoneLink.shared
  @Environment(\.scenePhase) private var scenePhase
  @Environment(\.isLuminanceReduced) private var isDimmed
  @State private var visit = 0

  var body: some View {
    TimelineView(.everyMinute) { context in
      Group {
        if let holding = link.holding {
          TimetableScreen(
            holding: holding, now: Agenda.instant(asked: context.date), isDimmed: isDimmed
          )
          .id(visit)
          #if WATCH_PICTURES
            .onAppear { Picture.sayDrawn() }
          #endif
        }
      }
      .onChange(of: context.date) {
        if link.holding?.hasReadFailed == true { link.refresh() }
      }
    }
    .onChange(of: scenePhase) { _, phase in
      switch phase {
      // The next visit begins with the next class, not where the last one ended.
      case .background: visit += 1
      case .active: link.refresh()
      default: break
      }
    }
  }
}
