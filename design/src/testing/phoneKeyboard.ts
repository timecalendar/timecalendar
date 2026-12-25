/** What the browser tells the page when the keyboard of a phone opens, for stories. */
export const openPhoneKeyboard = (height: number) => {
  const viewport = window.visualViewport!
  Object.defineProperty(viewport, "height", {
    configurable: true,
    get: () => window.innerHeight - height,
  })
  viewport.dispatchEvent(new Event("resize"))
}

export const closePhoneKeyboard = () => {
  Reflect.deleteProperty(window.visualViewport!, "height")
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
