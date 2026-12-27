import Expo
import ExpoModulesCore
import EXUpdates
import React
import UIKit

/// Since the scene life cycle, only a window starts React Native. When iOS starts the
/// app for a message and connects no window, this starts the same host without one. A
/// window that connects later finds that host and shows its screen in it.
public final class BackgroundStartSubscriber: ExpoAppDelegateSubscriber, AppControllerDelegate {
  public func subscriberDidRegister() {
    StepRecorder.processStarted()
    NotificationCenter.default.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil
    ) { _ in BackgroundMessages.appBecameActive() }
  }

  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    // First: iOS counts from here, and the files of the record can be slow.
    let receivedAt = Date()
    // Firebase gives JavaScript only the messages that have this key.
    guard application.applicationState == .background,
      let id = userInfo["gcm.message_id"] as? String else {
      completionHandler(.noData)
      return
    }
    // iOS waits until JavaScript ends this message. The start is known before anything
    // looks at the database: iOS may connect a window by itself, which must wait too.
    let canWork = BackgroundMessages.receive(
      id, at: receivedAt, hasWindow: provider?.window != nil, in: application,
      completionHandler: completionHandler)
    if canWork {
      startWithoutWindow()
    }
  }

  private func startWithoutWindow() {
#if !DEBUG
    guard let app = provider, app.window == nil, let factory = app.reactNativeFactory,
      !ReactHostStarter.hasHost(in: factory) else {
      return
    }
    AppController.initializeWithoutStarting()
    let updates = AppController.sharedInstance
    guard updates.isActiveController else {
      startHost(factory, bundle: factory.bundleConfiguration)
      return
    }
    // A second message can arrive while the first one starts the app.
    guard !updates.isStarted else {
      return
    }
    StepRecorder.record("updates started")
    updates.delegate = self
    updates.start()
#endif
  }

  nonisolated public func appController(
    _ appController: AppControllerInterface,
    didStartWithSuccess success: Bool
  ) {
    MainActor.assumeIsolated {
      guard let app = provider, let factory = app.reactNativeFactory, !ReactHostStarter.hasHost(in: factory) else {
        return
      }
      if app.window != nil {
        // The window connected before the bundle was known. The handler of expo-updates
        // holds its splash screen and waits for this call, which came to us instead.
        StepRecorder.record("bundle given to the window")
        ExpoAppDelegateSubscriberRepository.reactDelegateHandlers
          .compactMap { $0 as? AppControllerDelegate }
          .forEach { $0.appController(appController, didStartWithSuccess: success) }
        return
      }
      let url = appController.launchAssetUrl() ?? factory.delegate?.bundleURL()
      startHost(factory, bundle: ExpoBundleConfiguration.configuration(bundleURL: url))
    }
  }

  private var provider: ExpoReactNativeFactoryProvider? {
    UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider
  }

  private func startHost(_ factory: RCTReactNativeFactory, bundle: RCTBundleConfiguration) {
    StepRecorder.record("host started")
    ReactHostStarter.startHost(in: factory, bundle: bundle)
  }
}
