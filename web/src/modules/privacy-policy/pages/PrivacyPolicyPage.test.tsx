import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { renderWithProviders } from "@/test/render"
import { PrivacyPolicyPage } from "./PrivacyPolicyPage"

describe("PrivacyPolicyPage", () => {
  it("renders the French policy with its sections and a link to the English one", async () => {
    renderWithProviders(<PrivacyPolicyPage lang="fr" />, { route: "/" })

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Politique de confidentialité",
      }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(14)
    expect(
      screen.getByRole("heading", { level: 2, name: "En bref" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { level: 2, name: "Vos droits" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { level: 3, name: "Notifications" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Read in English" }),
    ).toHaveAttribute("href", "/privacy-policy/en")
    expect(screen.getByRole("link", { name: "CNIL" })).toHaveAttribute(
      "href",
      "https://www.cnil.fr/fr/plaintes",
    )
  })

  it("renders the English policy with the contact address", async () => {
    renderWithProviders(<PrivacyPolicyPage lang="en" />, { route: "/" })

    expect(
      await screen.findByRole("heading", { level: 1, name: "Privacy policy" }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(14)
    const contact = screen
      .getByRole("heading", { level: 2, name: "Contact" })
      .closest("section")
    expect(contact).toHaveAttribute("id", "contact")
    expect(
      within(contact as HTMLElement).getByRole("link", {
        name: "hello@timecalendar.app",
      }),
    ).toHaveAttribute("href", "mailto:hello@timecalendar.app")
    expect(
      screen.getByRole("link", { name: "Lire en français" }),
    ).toHaveAttribute("href", "/privacy-policy")
    expect(
      screen.getByRole("img", { name: "Download on the App Store" }),
    ).toBeInTheDocument()
  })
})
