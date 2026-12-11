import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { LinkifiedTextUI } from "./LinkifiedTextUI"

describe("LinkifiedTextUI", () => {
  it("renders markup in descriptions as text, links as safe anchors", () => {
    render(
      <LinkifiedTextUI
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
