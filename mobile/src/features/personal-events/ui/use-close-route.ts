import {
  type NavigationAction,
  type NavigationState,
  useNavigation,
} from "expo-router"
import { StackActions } from "expo-router/react-navigation"
import { useRef } from "react"

// `router.back()` closes the screen that is on top. A link or a notification can put one
// over the sheet at any moment, so the form and its page name the route that they close.

interface OwnRoute {
  /** Undefined before the first screen of the Stack. */
  getState(): NavigationState | undefined
  dispatch(action: NavigationAction): void
}

/** The route of `navigation` with the ones under it, `count` in all. Those above stay. */
function closeRoute(navigation: OwnRoute, count: number) {
  const target = navigation.getState()?.key
  // Its own route is the source of what it dispatches, but only in the Stack that is named.
  navigation.dispatch({
    ...StackActions.pop(count),
    ...(target !== undefined && { target }),
  })
}

/** Closes this page of a sheet, once. False when it closes already. */
export function useClosePage(): () => boolean {
  const navigation = useNavigation()
  const isClosing = useRef(false)
  return () => {
    if (isClosing.current) return false
    isClosing.current = true
    closeRoute(navigation, 1)
    return true
  }
}

/** Closes the whole sheet from one of its pages, with the screens under it for `count`. */
export function useCloseSheet(): (count?: number) => void {
  const navigation = useNavigation()
  return (count = 1) => closeRoute(navigation.getParent() ?? navigation, count)
}
