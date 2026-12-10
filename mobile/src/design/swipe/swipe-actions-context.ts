import { createContext, useContext } from "react"
import type { AccessibilityActionEvent } from "react-native"

export type SwipeAccessibilityAction = {
  id: string
  label: string
  onPress: () => void
}

// A swipe gesture has no assistive-tech equivalent, so SwipeableRow hands its
// actions to the row it wraps; ListRow exposes them as custom accessibility
// actions (the VoiceOver rotor / TalkBack actions menu) on its own element.
export const SwipeActionsContext = createContext<
  readonly SwipeAccessibilityAction[]
>([])

export function useSwipeAccessibilityActions() {
  const actions = useContext(SwipeActionsContext)
  if (actions.length === 0) return {}
  return {
    accessibilityActions: actions.map((action) => ({
      name: action.id,
      label: action.label,
    })),
    onAccessibilityAction: (event: AccessibilityActionEvent) => {
      actions
        .find((action) => action.id === event.nativeEvent.actionName)
        ?.onPress()
    },
  }
}
