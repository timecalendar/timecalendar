import type { TestInstance } from "test-renderer"

/** Android draws an icon as a letter of its own font. */
const ICON = /^\p{Co}+$/u

/** What the student reads, a line for each text. */
export function readTexts(node: TestInstance): string[] {
  const textOf = (one: TestInstance): string =>
    one.children
      .map((child) => (typeof child === "string" ? child : textOf(child)))
      .join("")
  const isText = (one: TestInstance) => one.type === "Text"
  const isInsideText = (one: TestInstance) => {
    let { parent } = one
    while (parent && !isText(parent)) parent = parent.parent
    return parent !== null
  }
  return node.queryAll(isText).flatMap((one) => {
    const text = textOf(one)
    return isInsideText(one) || ICON.test(text) ? [] : [text]
  })
}
