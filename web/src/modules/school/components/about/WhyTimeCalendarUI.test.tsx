import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { renderWithProviders } from "@/test/render"
import { WhyTimeCalendarUI } from "./WhyTimeCalendarUI"

describe("WhyTimeCalendarUI", () => {
  it("says there is no account while the texts about it are not public", async () => {
    renderWithProviders(
      <WhyTimeCalendarUI schoolName="IUT" withAccount={false} />,
      { route: "/" },
    )

    expect(await screen.findByText("Sans compte")).toBeInTheDocument()
    expect(screen.queryByText("Compte facultatif")).not.toBeInTheDocument()
  })

  it("says the account is optional once they are", async () => {
    renderWithProviders(<WhyTimeCalendarUI schoolName="IUT" withAccount />, {
      route: "/",
    })

    expect(await screen.findByText("Compte facultatif")).toBeInTheDocument()
    expect(screen.queryByText("Sans compte")).not.toBeInTheDocument()
  })
})
