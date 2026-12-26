import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import calendarEn from "@/locales/en/calendar.json"
import supportEn from "@/locales/en/support.json"
import repeatEn from "@/locales/en/repeat.json"
import calendarFr from "@/locales/fr/calendar.json"
import repeatFr from "@/locales/fr/repeat.json"
import supportFr from "@/locales/fr/support.json"
import {
  ACCOUNT_SECTION_KEYS,
  supportSections,
} from "@/modules/support/constants"
import { renderWithProviders } from "@/test/render"
import { SupportPage } from "./SupportPage"

const NO_TOPIC = { withAccount: false, withRepeat: false }
const ACCOUNT = { ...NO_TOPIC, withAccount: true }

describe("SupportPage", () => {
  it("says nothing about the account while its texts are not public", async () => {
    renderWithProviders(<SupportPage lang="fr" withAccount={false} />, {
      route: "/",
    })

    expect(
      await screen.findByText(/^TimeCalendar ne demande ni compte/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/synchronis/i)).not.toBeInTheDocument()
    for (const { title } of supportSections("fr", ACCOUNT).slice(4, 7))
      expect(
        screen.queryByRole("heading", { level: 2, name: title }),
      ).not.toBeInTheDocument()
  })

  it.each(["fr", "en"] as const)(
    "adds the three answers about the account to the %s page",
    async (lang) => {
      renderWithProviders(<SupportPage lang={lang} withAccount />, {
        route: "/",
      })

      const sections = supportSections(lang, ACCOUNT)
      expect(sections).toHaveLength(
        supportSections(lang, NO_TOPIC).length + ACCOUNT_SECTION_KEYS.length,
      )
      const contents = await screen.findByRole("navigation", {
        name: lang === "fr" ? "Sommaire" : "Contents",
      })
      expect(
        within(contents)
          .getAllByRole("link")
          .map((link) => link.getAttribute("href")),
      ).toEqual(sections.map(({ id }) => `#${id}`))
      for (const { id, title } of sections)
        expect(
          screen
            .getByRole("heading", { level: 2, name: title })
            .closest("section"),
        ).toHaveAttribute("id", id)
      expect(
        screen.getByRole("link", { name: "timecalendar.app/account-deletion" }),
      ).toHaveAttribute("href", "https://timecalendar.app/account-deletion")
      expect(
        screen.queryByText(/ne demande ni compte|needs no account/),
      ).not.toBeInTheDocument()
    },
  )

  it.each([
    ["fr", supportFr, calendarFr.calendarList],
    ["en", supportEn, calendarEn.calendarList],
  ] as const)(
    "names the menu of the website as it is, in %s",
    (_, support, { title, menu, idSheet }) => {
      const labels = [
        ...support.deletion.items.noAccount.matchAll(/<app>(.+?)<\/app>/g),
      ].map(([, label]) => label)
      expect(labels.slice(1)).toEqual(["…", title, menu.id, idSheet.copy])
    },
  )

  it("tells of events that repeat only where the website offers them", async () => {
    renderWithProviders(<SupportPage lang="fr" />, { route: "/" })
    await screen.findByRole("heading", { level: 1 })
    expect(screen.queryByText(/répét|se répète/i)).not.toBeInTheDocument()
  })

  it.each([
    ["fr", "Répéter un événement personnel", calendarFr, repeatFr],
    ["en", "Repeat a personal event", calendarEn, repeatEn],
  ] as const)(
    "says how to repeat an event with the words of the form, in %s",
    async (lang, title, { personalEvents }, repeat) => {
      renderWithProviders(
        <SupportPage lang={lang} withAccount={false} withRepeat />,
        { route: "/" },
      )

      const heading = await screen.findByRole("heading", {
        level: 2,
        name: title,
      })
      const section = heading.closest("section") as HTMLElement
      expect(screen.getByRole("link", { name: title })).toHaveAttribute(
        "href",
        `#${section.id}`,
      )
      const { this: only, following, all } = personalEvents.scope
      expect(
        [...section.querySelectorAll("li strong")].map((label) =>
          label.textContent?.trim(),
        ),
      ).toEqual([
        personalEvents.new,
        repeat.label,
        repeat.custom,
        repeat.end.label,
        only,
        following,
        all,
        personalEvents.edit,
        repeat.never,
        repeat.label,
      ])
    },
  )

  it("renders the French help page with a table of contents", async () => {
    renderWithProviders(<SupportPage lang="fr" withAccount={false} />, {
      route: "/",
    })

    expect(
      await screen.findByRole("heading", { level: 1, name: "Aide et support" }),
    ).toBeInTheDocument()

    const contents = screen.getByRole("navigation", { name: "Sommaire" })
    const entries = within(contents).getAllByRole("link")
    expect(entries).toHaveLength(supportSections("fr", NO_TOPIC).length)
    for (const [index, { id, title }] of supportSections(
      "fr",
      NO_TOPIC,
    ).entries()) {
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
    renderWithProviders(<SupportPage lang="en" withAccount={false} />, {
      route: "/",
    })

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
    ).toHaveLength(supportSections("en", NO_TOPIC).length)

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
