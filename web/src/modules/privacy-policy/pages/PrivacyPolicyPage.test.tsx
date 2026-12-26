import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { renderWithProviders } from "@/test/render"
import { PrivacyPolicyPage } from "./PrivacyPolicyPage"

describe("PrivacyPolicyPage", () => {
  it("renders the French policy with its sections and a link to the English one", async () => {
    renderWithProviders(<PrivacyPolicyPage lang="fr" accountTextsDate="" />, {
      route: "/",
    })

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
    expect(
      screen.getByText("Dernière mise à jour : 25 décembre 2026"),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/^Aucun compte : l’application ne vous demande/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/avec un compte/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/synchronis/i)).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "CNIL" })).toHaveAttribute(
      "href",
      "https://www.cnil.fr/fr/plaintes",
    )
  })

  it("renders the English policy with the contact address", async () => {
    renderWithProviders(<PrivacyPolicyPage lang="en" accountTextsDate="" />, {
      route: "/",
    })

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
    const retention = screen
      .getByRole("heading", { level: 2, name: "Retention" })
      .closest("section")
    expect(
      within(retention as HTMLElement).getByRole("link", {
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

  it.each([
    {
      lang: "fr" as const,
      updated: "Dernière mise à jour : 31 janvier 2027",
      without: "Sans compte : données stockées sur votre appareil",
      account: "Avec un compte : données enregistrées sur nos serveurs",
      noAccount: /^Aucun compte/,
      groups: ["Avec ou sans compte", "Avec un compte"],
    },
    {
      lang: "en" as const,
      updated: "Last updated: January 31, 2027",
      without: "Without an account: data stored on your device",
      account: "With an account: data stored on our servers",
      noAccount: /^No account/,
      groups: ["With or without an account", "With an account"],
    },
  ])(
    "separates the $lang policy without and with an account once the date is set",
    async ({ lang, updated, without, account, noAccount, groups }) => {
      renderWithProviders(
        <PrivacyPolicyPage lang={lang} accountTextsDate="2027-01-31" />,
        { route: "/" },
      )

      expect(await screen.findByText(updated)).toBeInTheDocument()
      expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(15)
      expect(
        screen.getByRole("heading", { level: 2, name: without }),
      ).toBeInTheDocument()
      const section = screen
        .getByRole("heading", { level: 2, name: account })
        .closest("section") as HTMLElement
      expect(
        within(section).getAllByRole("heading", { level: 3 }),
      ).toHaveLength(5)
      expect(
        within(section).getByRole("link", {
          name: "timecalendar.app/account-deletion",
        }),
      ).toHaveAttribute("href", "https://timecalendar.app/account-deletion")
      for (const name of groups)
        expect(
          screen.getByRole("heading", { level: 3, name }),
        ).toBeInTheDocument()
      expect(screen.queryByText(noAccount)).not.toBeInTheDocument()
    },
  )
})
