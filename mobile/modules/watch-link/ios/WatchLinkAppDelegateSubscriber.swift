import ExpoModulesCore

/// Starts the session with the app, also when a message starts it without a window.
public class WatchLinkAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    PhoneWatchLink.start()
    return true
  }
}
