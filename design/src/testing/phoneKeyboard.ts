const tell = (name: "height" | "offsetTop", value: () => number) =>
  Object.defineProperty(window.visualViewport!, name, {
    configurable: true,
    get: value,
  })

/**
 * What the browser tells the page when the keyboard of a phone opens, for
 * stories. A swipe, or the browser itself, may then move the page behind it.
 */
export const openPhoneKeyboard = (height: number, movedBy = 0) => {
  tell("height", () => window.innerHeight - height)
  tell("offsetTop", () => movedBy)
  window.visualViewport!.dispatchEvent(new Event("resize"))
}

export const closePhoneKeyboard = () => {
  Reflect.deleteProperty(window.visualViewport!, "height")
  Reflect.deleteProperty(window.visualViewport!, "offsetTop")
  window.visualViewport!.dispatchEvent(new Event("resize"))
}

/** For the `beforeEach` of a story: text at 200 %, and no keyboard left after it. */
export const withLargeText = () => {
  document.documentElement.style.fontSize = "200%"
  return () => {
    document.documentElement.style.fontSize = ""
    closePhoneKeyboard()
  }
}
