# Proof only: permission and registration at launch, and a delay to open the app "during" the start.
p = "mobile/modules/background-start/ios/BackgroundStartSubscriber.swift"
s = open(p).read()
def sub(a, b):
    global s
    assert s.count(a) == 1, a
    s = s.replace(a, b)
sub("import UIKit\n", "import UIKit\nimport UserNotifications\n")
sub("  public func application(\n    _ application: UIApplication,\n    didReceiveRemoteNotification", """  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NSLog("PROOF launch options %@", String(describing: launchOptions))
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .provisional]) { _, _ in
      DispatchQueue.main.async { application.registerForRemoteNotifications() }
    }
    // The message, given to the same method that iOS calls.
    if UserDefaults.standard.bool(forKey: "proof-message") {
      UserDefaults.standard.removeObject(forKey: "proof-message")
      DispatchQueue.main.async {
        application.delegate?.application?(
          application, didReceiveRemoteNotification: ["gcm.message_id": "1", "aps": ["content-available": 1]],
          fetchCompletionHandler: { _ in StepRecorder.record("iOS is told it is over") })
      }
    }
    return true
  }

  // The simulator gives no message to an app in memory. The same call, for an app that
  // left the screen a moment ago.
  public func applicationDidEnterBackground(_ application: UIApplication) {
    Self.waitForMessage(application, task: application.beginBackgroundTask(), left: 40)
  }

  @MainActor
  private static func waitForMessage(_ application: UIApplication, task: UIBackgroundTaskIdentifier, left: Int) {
    guard left > 0, application.applicationState == .background else {
      application.endBackgroundTask(task)
      return
    }
    guard UserDefaults.standard.bool(forKey: "proof-message") else {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
        MainActor.assumeIsolated { waitForMessage(application, task: task, left: left - 1) }
      }
      return
    }
    UserDefaults.standard.removeObject(forKey: "proof-message")
    application.delegate?.application?(
      application, didReceiveRemoteNotification: ["gcm.message_id": "2", "aps": ["content-available": 1]],
      fetchCompletionHandler: { _ in
        StepRecorder.record("iOS is told it is over")
        MainActor.assumeIsolated { application.endBackgroundTask(task) }
      })
  }

  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification""")
sub("""    MainActor.assumeIsolated {
      guard let app""", """    let wait = UserDefaults.standard.double(forKey: "proof-delay")
    if wait > 0 && !Self.waited {
      Self.waited = true
      StepRecorder.record("proof waits")
      DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
        self.appController(appController, didStartWithSuccess: success)
      }
      return
    }
    MainActor.assumeIsolated {
      guard let app""")
sub("  private func startWithoutWindow", "  nonisolated(unsafe) static var waited = false\n\n  private func startWithoutWindow")
open(p, "w").write(s)
