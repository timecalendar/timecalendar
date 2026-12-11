import ExpoModulesCore
import UIKit

private struct KeyboardCommandSpec {
  let id: String
  let input: String
  let modifiers: UIKeyModifierFlags
  let title: String
}

/// Invisible UIKit responder view exposing standard iPadOS and Apple Silicon Mac
/// hardware keyboard shortcuts with discoverability titles for the system
/// command overlay.
final class KeyboardCommandsView: ExpoView {
  let onCommand = EventDispatcher()

  private var observingNotifications = false

  private static let commandSpecs: [KeyboardCommandSpec] = [
    KeyboardCommandSpec(id: "search", input: "k", modifiers: .command, title: "Search"),
    KeyboardCommandSpec(id: "search", input: "f", modifiers: .command, title: "Search"),
    KeyboardCommandSpec(
      id: "newPersonalEvent",
      input: "n",
      modifiers: .command,
      title: "New Personal Event"
    ),
    KeyboardCommandSpec(
      id: "toggleSidebar",
      input: "\\",
      modifiers: .command,
      title: "Toggle Sidebar"
    ),
    KeyboardCommandSpec(id: "section:home", input: "1", modifiers: .command, title: "Home"),
    KeyboardCommandSpec(
      id: "section:calendar",
      input: "2",
      modifiers: .command,
      title: "Calendar"
    ),
    KeyboardCommandSpec(
      id: "section:tasks",
      input: "3",
      modifiers: .command,
      title: "Tasks & Exams"
    ),
    KeyboardCommandSpec(
      id: "section:activity",
      input: "4",
      modifiers: .command,
      title: "Activity"
    ),
    KeyboardCommandSpec(
      id: "section:subjects",
      input: "5",
      modifiers: .command,
      title: "Subjects"
    ),
    KeyboardCommandSpec(
      id: "closeCompanion",
      input: UIKeyCommand.inputEscape,
      modifiers: [],
      title: "Close Panel"
    ),
  ]

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isAccessibilityElement = false
    backgroundColor = .clear
  }

  override var canBecomeFirstResponder: Bool {
    true
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    nil
  }

  override var keyCommands: [UIKeyCommand]? {
    let editingText = isTextInputActive()
    return Self.commandSpecs.compactMap { spec in
      if editingText && spec.modifiers.isEmpty {
        return nil
      }
      let command = UIKeyCommand(
        title: spec.title,
        action: #selector(handleKeyCommand(_:)),
        input: spec.input,
        modifierFlags: spec.modifiers,
        propertyList: spec.id
      )
      command.discoverabilityTitle = spec.title
      return command
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      startObservingResponderContext()
      scheduleClaimFirstResponderIfIdle()
    } else {
      stopObservingResponderContext()
      if isFirstResponder {
        resignFirstResponder()
      }
    }
  }

  @objc private func handleKeyCommand(_ sender: UIKeyCommand) {
    guard let commandId = sender.propertyList as? String else { return }
    if sender.modifierFlags.isEmpty && isTextInputActive() {
      return
    }
    onCommand(["command": commandId])
  }

  @objc private func handleResponderContextChanged() {
    scheduleClaimFirstResponderIfIdle()
  }

  private func startObservingResponderContext() {
    guard !observingNotifications else { return }
    observingNotifications = true
    let center = NotificationCenter.default
    center.addObserver(
      self,
      selector: #selector(handleResponderContextChanged),
      name: UITextField.textDidEndEditingNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(handleResponderContextChanged),
      name: UITextView.textDidEndEditingNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(handleResponderContextChanged),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  private func stopObservingResponderContext() {
    guard observingNotifications else { return }
    observingNotifications = false
    NotificationCenter.default.removeObserver(self)
  }

  private func scheduleClaimFirstResponderIfIdle() {
    DispatchQueue.main.async { [weak self] in
      self?.claimFirstResponderIfIdle()
    }
  }

  private func claimFirstResponderIfIdle() {
    guard window != nil, !isFirstResponder else { return }
    guard activeFirstResponder() == nil else { return }
    _ = becomeFirstResponder()
  }

  private func activeFirstResponder() -> UIResponder? {
    guard let window else { return nil }
    return Self.findFirstResponder(in: window)
  }

  private func isTextInputActive() -> Bool {
    guard let responder = activeFirstResponder() else { return false }
    return responder is UITextInput || responder is UITextField || responder is UITextView
  }

  private static func findFirstResponder(in view: UIView) -> UIResponder? {
    if view.isFirstResponder {
      return view
    }
    for subview in view.subviews {
      if let responder = findFirstResponder(in: subview) {
        return responder
      }
    }
    return nil
  }
}
