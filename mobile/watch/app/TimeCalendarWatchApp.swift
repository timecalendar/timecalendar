import SwiftUI
import WatchCore
import WidgetKit

@main
struct TimeCalendarWatchApp: App {
  init() {
    PhoneLink.shared.start()
  }

  var body: some Scene {
    WindowGroup {
      #if WATCH_PICTURES
        if let faces = FacePictures.shared {
          faces
        } else if let picture = Picture.asked {
          picture
        } else {
          RootView()
        }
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
  /// The class that was pressed on the watch face.
  @State private var pressed: String?

  var body: some View {
    TimelineView(.everyMinute) { context in
      Group {
        if let holding = link.holding {
          TimetableScreen(
            holding: holding, now: Agenda.instant(asked: context.date), isDimmed: isDimmed,
            path: path(in: holding)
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
    .onOpenURL { url in
      if case .event(let uid) = FaceLink(url) { pressed = uid } else { pressed = nil }
      visit += 1
      // What was pressed could be late: a press costs nothing of the budget of the day.
      WidgetCenter.shared.reloadAllTimelines()
    }
    .onChange(of: scenePhase) { _, phase in
      switch phase {
      // The next visit begins with the next class, not where the last one ended.
      case .background:
        pressed = nil
        visit += 1
      case .active: link.refresh()
      default: break
      }
    }
  }

  /// The list, for a class that has gone since.
  private func path(in holding: DocumentKeeper.Holding) -> [Route] {
    guard let pressed, holding.document?.events.contains(where: { $0.uid == pressed }) == true
    else { return [] }
    return [.event(pressed)]
  }
}
