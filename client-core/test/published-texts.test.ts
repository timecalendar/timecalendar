import {
  ACCOUNT_TEXTS_DATE,
  accountTextsArePublic,
} from "@timecalendar/client-core/published-texts"
import { describe, expect, it } from "vitest"

describe("the date of the texts about the account", () => {
  it("is empty or a real day", () => {
    if (ACCOUNT_TEXTS_DATE === "") return
    expect(ACCOUNT_TEXTS_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(new Date(ACCOUNT_TEXTS_DATE).toISOString().slice(0, 10)).toBe(
      ACCOUNT_TEXTS_DATE,
    )
  })

  it("makes them public once it is set", () => {
    expect(accountTextsArePublic("")).toBe(false)
    expect(accountTextsArePublic("2027-01-31")).toBe(true)
  })
})
