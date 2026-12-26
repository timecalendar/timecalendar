import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { renderWithProviders } from "@/test/render"
import { WeekStripDayUI } from "./WeekStripDayUI"

describe("a day of the phone's week", () => {
  it("is called by its own text, not by a name that hides its number", () => {
    renderWithProviders(
      <WeekStripDayUI
        date={new Date(2026, 11, 14)}
        selected
        today={false}
        busy
        onSelect={() => {}}
      />,
    )
    const day = screen.getByRole("button", {
      name: "lundi 14 décembre, cours prévus",
    })
    expect(day).not.toHaveAttribute("aria-label")
    expect(day).toHaveTextContent("L14")
  })
})
