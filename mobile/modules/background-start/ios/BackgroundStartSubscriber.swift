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
  }

  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    // Firebase gives JavaScript only the messages that have this key. It also keeps
    // iOS waiting until the handler ends.
    if application.applicationState == .background, userInfo["gcm.message_id"] != nil {
      StepRecorder.messageReceived(hasWindow: provider?.window != nil)
      startWithoutWindow()
    }
    completionHandler(.noData)
  }

  private func startWithoutWindow() {
#if !DEBUG
    guard let app = provider, app.window == nil, let factory = app.reactNativeFactory,
      !hasHost(factory) else {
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
      guard let app = provider, let factory = app.reactNativeFactory, !hasHost(factory) else {
        return
      }
      if app.window != nil {
        // The window connected before the bundle was known. The handler of expo-updates
        // holds its splash screen and waits for this call, which came to us instead.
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

  /// By key, because the header only declares the class of this property.
  private func hasHost(_ factory: RCTReactNativeFactory) -> Bool {
    factory.rootViewFactory.value(forKey: "reactHost") != nil
  }

  private func startHost(_ factory: RCTReactNativeFactory, bundle: RCTBundleConfiguration) {
    StepRecorder.record("host started")
    // In a release build there is no developer menu, so its configuration is nil. The
    // header says it never is, and an ordinary call from Swift would stop the app.
    typealias Start = @convention(c) (
      AnyObject, Selector, NSDictionary?, RCTBundleConfiguration, RCTDevMenuConfiguration?
    ) -> Void
    let selector = #selector(
      RCTRootViewFactory.initializeReactHost(launchOptions:bundleConfiguration:devMenuConfiguration:))
    let start = unsafeBitCast(factory.rootViewFactory.method(for: selector), to: Start.self)
    start(factory.rootViewFactory, selector, nil, bundle, factory.devMenuConfiguration)
  }
}
