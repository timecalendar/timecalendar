// RN 0.88 removed the legacy Paper renderer; ReactFabric.findNodeHandle now
// returns null for Jest's test-renderer host instances because they carry no
// native Fabric tag. Assign a deterministic numeric tag per non-null ref so
// focus-restoration tests exercise the real findNodeHandle →
// AccessibilityInfo.setAccessibilityFocus path without faking null handles.

// eslint-disable-next-line @typescript-eslint/no-require-imports
const ReactNative = require("react-native") as Record<string, unknown>

const handles = new WeakMap<object, number>()
let nextHandle = 1

const mockFindNodeHandle = (componentOrHandle: unknown): number | null => {
  if (componentOrHandle == null) return null
  if (typeof componentOrHandle === "number") return componentOrHandle
  if (typeof componentOrHandle === "object") {
    let tag = handles.get(componentOrHandle)
    if (tag === undefined) {
      tag = nextHandle++
      handles.set(componentOrHandle, tag)
    }
    return tag
  }
  return null
}

Object.defineProperty(ReactNative, "findNodeHandle", {
  configurable: true,
  enumerable: true,
  writable: true,
  value: mockFindNodeHandle,
})
