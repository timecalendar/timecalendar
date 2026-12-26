import UIKit
import UserNotifications

let pid = ProcessInfo.processInfo.processIdentifier

func note(_ step: String) {
  let state = ["active", "inactive", "background"][UIApplication.shared.applicationState.rawValue]
  let line = String(format: "%.3f pid=%d %@ state=%@ scenes=%d\n",
    Date().timeIntervalSince1970, pid, step, state, UIApplication.shared.connectedScenes.count)
  let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("steps.txt")
  if let file = try? FileHandle(forWritingTo: url) {
    file.seekToEndOfFile(); file.write(line.data(using: .utf8)!); try? file.close()
  } else { try? line.data(using: .utf8)!.write(to: url) }
}

@main class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?
  func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    note("launch remote=\(options?[.remoteNotification] != nil)")
    if Bundle.main.object(forInfoDictionaryKey: "RegistersEarly") != nil { app.registerForRemoteNotifications() }
    // One variant registers in its first launch only.
    let once = Bundle.main.object(forInfoDictionaryKey: "RegistersOnce") != nil
    if once && UserDefaults.standard.bool(forKey: "launched") {
      note("not registering, isRegistered=\(app.isRegisteredForRemoteNotifications)")
      return true
    }
    UserDefaults.standard.set(true, forKey: "launched")
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .provisional]) { ok, _ in
      DispatchQueue.main.async { note("permission=\(ok)"); app.registerForRemoteNotifications() }
    }
    return true
  }
  func application(_ app: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) { note("token") }
  func application(_ app: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) { note("token failed") }
  func application(_ app: UIApplication, didReceiveRemoteNotification info: [AnyHashable: Any],
                   fetchCompletionHandler done: @escaping (UIBackgroundFetchResult) -> Void) {
    note("message \(info["probe"] ?? "?") refresh=\(app.backgroundRefreshStatus.rawValue)")
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { note("done"); done(.newData) }
  }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    note("scene connects activation=\(scene.activationState.rawValue)")
    window = UIWindow(windowScene: scene as! UIWindowScene)
    window!.rootViewController = UIViewController(); window!.rootViewController!.view.backgroundColor = .systemGreen
    window!.makeKeyAndVisible()
  }
  func sceneDidDisconnect(_ scene: UIScene) { note("scene disconnects") }
  func sceneDidBecomeActive(_ scene: UIScene) { note("scene active") }
  func sceneDidEnterBackground(_ scene: UIScene) { note("scene background") }
}
