import { describe, expect, it } from "vitest"
import { splitLinks } from "./splitLinks"

describe("splitLinks", () => {
  it("links http(s) URLs and leaves trailing punctuation as text", () => {
    expect(
      splitLinks("Support : https://example.org/cours. Voir (https://a.fr/x)."),
    ).toEqual([
      { type: "text", value: "Support : " },
      { type: "link", href: "https://example.org/cours" },
      { type: "text", value: ". Voir (" },
      { type: "link", href: "https://a.fr/x" },
      { type: "text", value: ")." },
    ])
  })

  it("never links other schemes", () => {
    expect(splitLinks("javascript:alert(1) data:text/html,x")).toEqual([
      { type: "text", value: "javascript:alert(1) data:text/html,x" },
    ])
  })
})
