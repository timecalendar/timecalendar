import Link from "@mui/material/Link"
import { Fragment } from "react"

const URL_RE = /(https?:\/\/[^\s<>"'`]+)/g
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/

/** Splits text into plain strings and http(s) links. */
export function splitLinks(
  text: string,
): ({ type: "text"; value: string } | { type: "link"; href: string })[] {
  const parts: (
    | { type: "text"; value: string }
    | { type: "link"; href: string }
  )[] = []
  let last = 0
  for (const match of text.matchAll(URL_RE)) {
    const raw = match[0]
    const index = match.index
    const trailing = TRAILING_PUNCTUATION.exec(raw)?.[0] ?? ""
    const href = raw.slice(0, raw.length - trailing.length)
    let valid = false
    try {
      const url = new URL(href)
      valid = url.protocol === "http:" || url.protocol === "https:"
    } catch {
      valid = false
    }
    if (!valid) continue
    if (index > last)
      parts.push({ type: "text", value: text.slice(last, index) })
    parts.push({ type: "link", href })
    last = index + href.length
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) })
  return parts
}

/** Untrusted text with its http(s) URLs as links: React elements only, no HTML. */
export function LinkifiedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((part, index) =>
        part.type === "link" ? (
          <Link
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            sx={{ wordBreak: "break-all" }}
          >
            {part.href}
          </Link>
        ) : (
          <Fragment key={index}>{part.value}</Fragment>
        ),
      )}
    </>
  )
}
