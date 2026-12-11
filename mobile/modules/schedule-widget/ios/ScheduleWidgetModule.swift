import ExpoModulesCore
import WidgetKit

/// The app side of the schedule widgets: stores the snapshot JSON in the App
/// Group the widget extension reads, then reloads every WidgetKit timeline.
/// The App Group id comes from Info.plist (`TCScheduleWidgetAppGroup`), which the
/// config plugin derives from the bundle identifier, so the dev and store
/// identities never share a snapshot.
public class ScheduleWidgetModule: Module {
  static let snapshotKey = "timecalendar.widget.snapshot.v1"
  static let appGroupInfoKey = "TCScheduleWidgetAppGroup"

  private static func sharedDefaults() -> UserDefaults? {
    guard
      let group = Bundle.main.object(forInfoDictionaryKey: appGroupInfoKey) as? String,
      !group.isEmpty
    else { return nil }
    return UserDefaults(suiteName: group)
  }

  private static func reloadTimelines() {
    WidgetCenter.shared.reloadAllTimelines()
  }

  public func definition() -> ModuleDefinition {
    Name("ScheduleWidget")

    AsyncFunction("setSnapshot") { (json: String) in
      guard let defaults = Self.sharedDefaults() else { return }
      if defaults.string(forKey: Self.snapshotKey) == json { return }
      defaults.set(json, forKey: Self.snapshotKey)
      Self.reloadTimelines()
    }

    AsyncFunction("clearSnapshot") {
      guard let defaults = Self.sharedDefaults() else { return }
      defaults.removeObject(forKey: Self.snapshotKey)
      Self.reloadTimelines()
    }

    AsyncFunction("reloadWidgets") {
      Self.reloadTimelines()
    }
  }
}
