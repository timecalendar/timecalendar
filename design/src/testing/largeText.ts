/** For the `beforeEach` of a story: text at 200 %. */
export const withLargeText = () => {
  document.documentElement.style.fontSize = "200%"
  return () => {
    document.documentElement.style.fontSize = ""
  }
}
