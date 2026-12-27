import { Host, type HostProps } from "@expo/ui/swift-ui"

/**
 * iPhone: the host of a SwiftUI control that sits among React Native views, such as a row
 * of a form. React Native places it, so the safe area must not: under the title bar, UIKit
 * gives a host an inset of the height that the bar covers, and SwiftUI draws the control
 * that much lower, over what comes next. The control can stay there after the scroll. A
 * screen that is SwiftUI from edge to edge needs the safe area, and has `Host`.
 */
export function SwiftControlHost(props: Omit<HostProps, "ignoreSafeArea">) {
  return <Host {...props} ignoreSafeArea="all" />
}
