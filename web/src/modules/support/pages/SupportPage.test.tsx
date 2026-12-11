import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { SUPPORT_SECTIONS } from "@/modules/support/constants"
import { renderWithProviders } from "@/test/render"
import { SupportPage } from "./SupportPage"

describe("SupportPage", () => {
  it("renders the French help page with a table of contents", async () => {
    renderWithProviders(<SupportPage lang="fr" />, { route: "/" })

    expect(
      await screen.findByRole("heading", { level: 1, name: "Aide et support" }),
    ).toBeInTheDocument()

    const contents = screen.getByRole("navigation", { name: "Sommaire" })
    const entries = within(contents).getAllByRole("link")
    expect(entries).toHaveLength(SUPPORT_SECTIONS.fr.length)
    for (const [index, { id, title }] of SUPPORT_SECTIONS.fr.entries()) {
      expect(entries[index]).toHaveAccessibleName(title)
      expect(entries[index]).toHaveAttribute("href", `#${id}`)
      expect(
        screen
          .getByRole("heading", { level: 2, name: title })
          .closest("section"),
      ).toHaveAttribute("id", id)
    }

    expect(
      screen.getByRole("link", { name: "politique de confidentialité" }),
    ).toHaveAttribute("href", "/privacy-policy")
    expect(
      screen.getByRole("link", { name: "Read in English" }),
    ).toHaveAttribute("href", "/support/en")
  })

  it("renders the English help page with its steps and links", async () => {
    renderWithProviders(<SupportPage lang="en" />, { route: "/" })

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Help and support",
      }),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole("navigation", { name: "Contents" })).getAllByRole(
        "link",
      ),
    ).toHaveLength(SUPPORT_SECTIONS.en.length)

    const importSection = screen
      .getByRole("heading", { level: 2, name: "Import your school timetable" })
      .closest("section") as HTMLElement
    expect(within(importSection).getAllByRole("list")).toHaveLength(2)

    expect(screen.getByRole("link", { name: "status page" })).toHaveAttribute(
      "href",
      "https://status.timecalendar.app/",
    )
    expect(
      screen.getByRole("link", { name: "privacy policy" }),
    ).toHaveAttribute("href", "/privacy-policy/en")
    expect(
      screen.getByRole("link", { name: "Lire en français" }),
    ).toHaveAttribute("href", "/support")
  })
})
