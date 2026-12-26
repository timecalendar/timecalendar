import { type ComponentRef, useEffect, useRef } from "react"
import { AccessibilityInfo, findNodeHandle, type Text } from "react-native"

/**
 * For the heading of a content that replaces another one on the same screen:
 * the screen reader goes to it when the key changes. Not on the first display,
 * when it reads the new screen by itself.
 */
export function useFocusOnChange(key: string) {
  const ref = useRef<ComponentRef<typeof Text>>(null)
  const last = useRef(key)
  useEffect(() => {
    if (last.current === key) return
    last.current = key
    const handle = findNodeHandle(ref.current)
    if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle)
  }, [key])
  return ref
}
