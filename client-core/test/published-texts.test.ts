import {
  ACCOUNT_TEXTS_DATE,
  accountTextsArePublic,
} from "@timecalendar/client-core/published-texts"
import { describe, expect, it } from "vitest"

const DAY = 24 * 60 * 60 * 1000
const dayAt = (time: number) => new Date(time).toISOString().slice(0, 10)

/** Whether the constant may hold this value on that day. */
const mayBeSet = (date: string, today = dayAt(Date.now())) =>
  date === "" || (accountTextsArePublic(date) && date <= today)

describe("the date of the texts about the account", () => {
  // CI builds the image of the website only when this passes.
  it("is empty, or a day that has come", () => {
    expect({
      date: ACCOUNT_TEXTS_DATE,
      mayBeSet: mayBeSet(ACCOUNT_TEXTS_DATE),
    }).toEqual({ date: ACCOUNT_TEXTS_DATE, mayBeSet: true })
  })

  it("can be today or before, not tomorrow", () => {
    expect(mayBeSet("2027-01-31", "2027-01-31")).toBe(true)
    expect(mayBeSet("2027-01-30", "2027-01-31")).toBe(true)
    expect(mayBeSet("2027-02-01", "2027-01-31")).toBe(false)
    expect(mayBeSet(dayAt(Date.now() + 2 * DAY))).toBe(false)
  })

  it("makes them public once it is set", () => {
    expect(accountTextsArePublic("")).toBe(false)
    expect(accountTextsArePublic("2027-01-31")).toBe(true)
  })

  it.each([
    "soon",
    " ",
    "2027",
    "2027-01",
    "2027-1-31",
    "31/01/2027",
    "2027-02-31",
    "2027-13-01",
    "2027-01-31T08:00:00Z",
  ])("does not make them public when it is %j", (date) => {
    expect(accountTextsArePublic(date)).toBe(false)
    expect(mayBeSet(date, "2099-01-01")).toBe(false)
  })
})
