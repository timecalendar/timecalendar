import { squeeze } from "modules/fetch/readers/text"

const ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
}

export const unescapeHtml = (text: string): string =>
  text.includes("&")
    ? text.replace(
        /&(?:lt|gt|amp|quot|#39|nbsp);/g,
        (entity) => ENTITIES[entity] ?? entity,
      )
    : text

const LINE_BREAKS = new Set(
  ["br", "hr", "div", "p", "ul", "ol", "li"].flatMap((tag) => [tag, `/${tag}`]),
)
const LINK = /href=(?:"(https?:[^"]+)"|'(https?:[^']+)'|(https?:[^"'\s]+))/

/** The words and the web links of a piece of HTML, in one pass, line by line. */
export const htmlLines = (html: string): string[] => {
  let text = ""
  let position = 0
  let link: { url: string; from: number } | null = null

  while (position < html.length) {
    const open = html.indexOf("<", position)
    if (open === -1) break
    text += html.slice(position, open)
    if (!/[a-zA-Z/!]/.test(html.charAt(open + 1))) {
      text += "<"
      position = open + 1
      continue
    }
    const close = html.indexOf(">", open)
    position = close === -1 ? html.length : close + 1
    const tag = html.slice(open + 1, close === -1 ? position : close)
    const name = /^\/?[a-zA-Z]+/.exec(tag)?.[0].toLowerCase() ?? ""
    if (LINE_BREAKS.has(name)) text += "\n"
    if (name === "a") {
      const url = LINK.exec(tag)?.slice(1).find(Boolean)?.trim()
      link = url ? { url: unescapeHtml(url), from: text.length } : null
    }
    if (name === "/a" && link) {
      if (!unescapeHtml(text.slice(link.from)).includes(link.url))
        text += ` : ${link.url}`
      link = null
    }
  }

  return unescapeHtml(text + html.slice(position))
    .split("\n")
    .map(squeeze)
    .filter(Boolean)
}
