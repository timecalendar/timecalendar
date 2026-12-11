import Link from "@mui/material/Link"
import { Fragment } from "react"
import { splitLinks } from "../business/splitLinks"

/** Untrusted text with its http(s) URLs as links: React elements only, no HTML. */
export function LinkifiedTextUI({ text }: { text: string }) {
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
