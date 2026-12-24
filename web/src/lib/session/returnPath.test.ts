import { describe, expect, it } from "vitest"
import { DEFAULT_RETURN_PATH, toReturnPath, withNotice } from "./returnPath"

describe("toReturnPath", () => {
  it.each(["/account-deletion/en", "/app?view=week"])(
    "accepts %s, a page of this site",
    (path) => {
      expect(toReturnPath(path)).toBe(path)
    },
  )

  it.each([
    null,
    "",
    "app",
    "https://example.test/",
    "//example.test",
    "/\\example.test",
    "/\t/example.test",
    "/.//example.test",
    "/%2e//example.test",
    "javascript:alert(1)",
    // A sign-in that returns to a sign-in never ends.
    "/auth/sign-in?to=/app",
  ])("refuses %o", (value) => {
    expect(toReturnPath(value)).toBe(DEFAULT_RETURN_PATH)
  })
})

describe("withNotice", () => {
  it("sets, replaces and removes the notice, and keeps the rest", () => {
    expect(withNotice("/app?view=week", "failed")).toBe(
      "/app?view=week&notice=failed",
    )
    expect(withNotice("/app?notice=failed", "unavailable")).toBe(
      "/app?notice=unavailable",
    )
    expect(withNotice("/app?notice=failed")).toBe("/app")
  })
})
