const URL_RE = /(https?:\/\/[^\s<>"'`]+)/g
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/

export type TextPart =
  | { type: "text"; value: string }
  | { type: "link"; href: string }

const isHttpUrl = (href: string) => {
  try {
    const { protocol } = new URL(href)
    return protocol === "http:" || protocol === "https:"
  } catch {
    return false
  }
}

/** Splits text into plain strings and http(s) links. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const match of text.matchAll(URL_RE)) {
    const raw = match[0]
    const index = match.index
    const trailing = TRAILING_PUNCTUATION.exec(raw)?.[0] ?? ""
    const href = raw.slice(0, raw.length - trailing.length)
    if (!isHttpUrl(href)) continue
    if (index > last)
      parts.push({ type: "text", value: text.slice(last, index) })
    parts.push({ type: "link", href })
    last = index + href.length
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) })
  return parts
}
