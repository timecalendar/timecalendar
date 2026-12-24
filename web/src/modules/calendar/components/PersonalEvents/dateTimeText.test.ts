import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fromDateTimeText, toDateTimeText } from "./dateTimeText"

describe("the text of the date and time fields, in Paris", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Europe/Paris")
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([
    ["in winter", "2026-12-15", "09:00", "2026-12-15T08:00:00.000Z"],
    ["in summer", "2026-07-15", "09:00", "2026-07-15T07:00:00.000Z"],
    ["before the skipped hour", "2026-03-29", "01:30", "2026-03-29T00:30:00Z"],
    ["after the skipped hour", "2026-03-29", "03:30", "2026-03-29T01:30:00Z"],
    ["before the repeated hour", "2026-10-25", "01:30", "2026-10-24T23:30:00Z"],
    ["after the repeated hour", "2026-10-25", "03:30", "2026-10-25T02:30:00Z"],
  ])("is one moment %s, both ways", (_, date, time, moment) => {
    expect(fromDateTimeText({ date, time })).toEqual(new Date(moment))
    expect(toDateTimeText(new Date(moment))).toEqual({ date, time })
  })

  it("becomes the hour after when March skips the one typed", () => {
    const value = fromDateTimeText({ date: "2026-03-29", time: "02:30" })
    expect(toDateTimeText(value)).toEqual({ date: "2026-03-29", time: "03:30" })
  })

  it("is the first of the two hours that October repeats", () => {
    expect(fromDateTimeText({ date: "2026-10-25", time: "02:30" })).toEqual(
      new Date("2026-10-25T00:30:00Z"),
    )
  })

  it.each([
    ["no hour", "2026-12-15", ""],
    ["no date", "", "09:00"],
    ["nothing", "", ""],
    ["a year being typed", "0202-12-15", "09:00"],
  ])("is no moment yet with %s", (_, date, time) => {
    expect(fromDateTimeText({ date, time }).getTime()).toBeNaN()
  })
})
