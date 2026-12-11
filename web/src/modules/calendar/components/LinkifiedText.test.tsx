import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { LinkifiedText, splitLinks } from "./LinkifiedText"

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

describe("LinkifiedText", () => {
  it("renders markup in descriptions as text, links as safe anchors", () => {
    render(
      <LinkifiedText
        text={'<img src=x onerror="alert(1)"> https://example.org'}
      />,
    )
    expect(document.querySelector("img")).toBeNull()
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument()
    const link = screen.getByRole("link", { name: "https://example.org" })
    expect(link).toHaveAttribute("href", "https://example.org")
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow")
    expect(link).toHaveAttribute("target", "_blank")
  })
})
