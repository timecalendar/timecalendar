import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { renderWithProviders } from "@/test/render"
import { OpenSourceSectionUI } from "./OpenSourceSectionUI"

describe("OpenSourceSectionUI", () => {
  it("says there is no account while the texts about it are not public", async () => {
    renderWithProviders(<OpenSourceSectionUI withAccount={false} />, {
      route: "/",
    })

    expect(
      await screen.findByText(/sans création de compte/),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/sauf si vous choisissez de les synchroniser/),
    ).not.toBeInTheDocument()
  })

  it("says the account is optional once they are", async () => {
    renderWithProviders(<OpenSourceSectionUI withAccount />, { route: "/" })

    expect(
      await screen.findByText(/sauf si vous choisissez de les synchroniser/),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/sans création de compte/),
    ).not.toBeInTheDocument()
  })
})
