import { requireNativeView } from "expo"
import type { ComponentType } from "react"
import { View } from "react-native"

import type { CalendarFocusObserverViewProps } from "./calendar-focus-observer.types"

const MODULE_NAME = "CalendarFocusObserver"

// Whether the running binary registered the native view. A binary built
// without the module (an outdated dev client, Expo Go, a failed autolink) has
// no view config: rendering the native component there would crash the whole
// calendar, so it gets a plain View and only loses focus memory. Runtimes that
// cannot answer (the jest/web polyfill throws) keep the module's own resolution.
function hasNativeView(): boolean {
  try {
    return globalThis.expo?.getViewConfig(MODULE_NAME) != null
  } catch {
    return true
  }
}

function FallbackView({
  style,
  testID,
  children,
}: CalendarFocusObserverViewProps) {
  return (
    <View style={style} testID={testID}>
      {children}
    </View>
  )
}

function resolveNativeView(): ComponentType<CalendarFocusObserverViewProps> {
  if (!hasNativeView()) return FallbackView
  try {
    return requireNativeView<CalendarFocusObserverViewProps>(MODULE_NAME)
  } catch {
    return FallbackView
  }
}

const NativeView = resolveNativeView()

export default function CalendarFocusObserverView(
  props: CalendarFocusObserverViewProps,
) {
  return <NativeView {...props} />
}
