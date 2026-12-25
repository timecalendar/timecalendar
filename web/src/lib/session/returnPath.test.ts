import { afterEach, describe, expect, it } from "vitest"
import { toReturnPath, withNotice } from "./returnPath"

afterEach(() => {
  window.__TIMECALENDAR_ENV__ = undefined
})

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
    window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "on" }
    expect(toReturnPath(value)).toBe("/app?signedIn=1")
    // The calendar says nothing of a sign-in then.
    window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "off" }
    expect(toReturnPath(value)).toBe("/account-deletion")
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
