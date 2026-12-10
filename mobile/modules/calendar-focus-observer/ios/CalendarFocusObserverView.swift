import ExpoModulesCore
import UIKit

/// One process-wide subscription for every observer view. A week mounts dozens
/// of event targets; each must not hold its own NotificationCenter observer, and
/// none should listen at all while VoiceOver is off. The hub follows
/// `voiceOverStatusDidChangeNotification` and only subscribes to
/// `elementFocusedNotification` while VoiceOver runs and a view is in a window.
private final class CalendarFocusObserverHub {
  static let shared = CalendarFocusObserverHub()

  private let views = NSHashTable<CalendarFocusObserverView>.weakObjects()
  private var statusObserver: NSObjectProtocol?
  private var focusObserver: NSObjectProtocol?

  func register(_ view: CalendarFocusObserverView) {
    views.add(view)
    update()
  }

  func unregister(_ view: CalendarFocusObserverView) {
    views.remove(view)
    update()
  }

  private func update() {
    // allObjects drops views that deallocated without leaving their window.
    let hasViews = !views.allObjects.isEmpty
    if hasViews, statusObserver == nil {
      statusObserver = NotificationCenter.default.addObserver(
        forName: UIAccessibility.voiceOverStatusDidChangeNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.update()
      }
    } else if !hasViews, let statusObserver {
      NotificationCenter.default.removeObserver(statusObserver)
      self.statusObserver = nil
    }

    let listens = hasViews && UIAccessibility.isVoiceOverRunning
    if listens, focusObserver == nil {
      focusObserver = NotificationCenter.default.addObserver(
        forName: UIAccessibility.elementFocusedNotification,
        object: nil,
        queue: .main
      ) { [weak self] notification in
        self?.dispatch(notification)
      }
    } else if !listens, let focusObserver {
      NotificationCenter.default.removeObserver(focusObserver)
      self.focusObserver = nil
    }
  }

  private func dispatch(_ notification: Notification) {
    guard
      let focused = notification.userInfo?[UIAccessibility.focusedElementUserInfoKey]
    else { return }
    for view in views.allObjects where view.handleFocus(focused) {
      return
    }
  }
}

class CalendarFocusObserverView: ExpoView {
  var identity = ""
  var dateKey = ""
  var pageKey = ""
  let onAccessibilityFocused = EventDispatcher()
  private var registered = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isAccessibilityElement = false
  }

  // Fabric recycles views by detaching them from their window, so the window
  // is the lifetime: observe while attached, stop as soon as it leaves. No
  // deinit hook: the hub holds views weakly, and a dying view has already
  // left its window.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      startObserving()
    } else {
      stopObserving()
    }
  }

  private func startObserving() {
    guard !registered else { return }
    registered = true
    CalendarFocusObserverHub.shared.register(self)
  }

  private func stopObserving() {
    guard registered else { return }
    registered = false
    CalendarFocusObserverHub.shared.unregister(self)
  }

  /// Reports the focus when it landed on this view's one event target.
  /// Returns whether it matched, so the hub stops at the first owner.
  fileprivate func handleFocus(_ focused: Any) -> Bool {
    guard window != nil, !identity.isEmpty,
      let target = subviews.first, subviews.count == 1
    else { return false }

    var element: Any? = focused
    var matchesTarget = false
    for _ in 0..<8 {
      if let view = element as? UIView {
        matchesTarget = view === target || view.isDescendant(of: target)
        break
      }
      element = (element as? UIAccessibilityElement)?.accessibilityContainer
      if element == nil { break }
    }
    guard matchesTarget else { return false }
    onAccessibilityFocused([
      "identity": identity,
      "dateKey": dateKey,
      "pageKey": pageKey,
    ])
    return true
  }
}
