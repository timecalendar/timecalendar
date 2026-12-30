import { CacheProvider, Global } from "@emotion/react"
import { render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { createEmotionCache } from "./__root"

describe("createEmotionCache", () => {
  afterEach(() => {
    for (const style of document.head.querySelectorAll(
      'style[data-emotion^="tc"]',
    )) {
      style.remove()
    }
  })

  it("preserves Emotion's default vendor prefixer for Safari properties", () => {
    const cache = createEmotionCache()

    render(
      <CacheProvider value={cache}>
        <Global
          styles={{
            ".tc-prefix-check": {
              userSelect: "none",
              hyphens: "auto",
            },
          }}
        />
      </CacheProvider>,
    )

    const css = Array.from(
      document.head.querySelectorAll('style[data-emotion^="tc"]'),
      (node) => node.textContent ?? "",
    ).join("\n")

    expect(css).toContain("-webkit-user-select:none;")
    expect(css).toContain("user-select:none;")
    expect(css).toContain("-webkit-hyphens:auto;")
    expect(css).toContain("hyphens:auto;")
  })
})
