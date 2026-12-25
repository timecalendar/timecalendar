import { fireEvent, screen, waitFor } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { nameProviders } from "../lib/providerName"
import { rememberReturnAddress } from "../lib/returnToApp"
import { recall } from "../lib/tabMemory"
import { renderPage } from "../testing/renderPage"
import { states, type StateName } from "../testing/states"
import * as stories from "../testing/pages.stories"

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, "", "/")
})

const submitted = () => {
  const onSubmit = vi.fn((event: Event) => event.preventDefault())
  // After React, which is on the root of the test.
  window.addEventListener("submit", onSubmit, { once: true })
  return onSubmit
}

describe("every page", () => {
  it("has a story in French and in English for each state", () => {
    const shown = Object.values(stories).flatMap((story) =>
      "args" in story ? [`${story.args.state} ${story.args.language}`] : [],
    )
    expect(shown.toSorted()).toEqual(
      Object.keys(states)
        .flatMap((state) => [`${state} fr`, `${state} en`])
        .toSorted(),
    )
  })

  it.each(Object.keys(states) as StateName[])(
    "%s speaks French to a French student",
    async (state) => {
      const title = await renderPage(state, "fr")
      const french = document.body.textContent
      expect(title).not.toBeEmptyDOMElement()
      await waitFor(() =>
        expect(document.title).toBe(`${title.textContent} · TimeCalendar`),
      )
      expect(french).not.toMatch(
        /keycloak|administrat|courriel|\b(the|your|you|password|sign)\b|\{\d\}/i,
      )
    },
  )
})

/** The last colour that a rule gives to an element under the pointer. */
const colorOnHover = (element: Element) =>
  [...document.styleSheets]
    .flatMap(({ cssRules }) => [...cssRules])
    .filter((rule) => rule instanceof CSSStyleRule)
    .filter(({ selectorText }) =>
      selectorText
        .split(",")
        .some(
          (selector) =>
            selector.includes(":hover") &&
            element.matches(selector.replace(":hover", "")),
        ),
    )
    .map(({ style }) => style.color)
    .findLast(Boolean)

describe("sign-in", () => {
  it.each(["Google", "Apple"])(
    "keeps the colour of the label of %s under the pointer",
    async (name) => {
      await renderPage("signIn")
      const link = screen.getByRole("link", { name: `Continuer avec ${name}` })
      expect(link).toHaveStyle({ color: colorOnHover(link) })
    },
  )

  it("offers Google, then Apple, then the email address", async () => {
    await renderPage("signIn")
    const order = [
      screen.getByRole("link", { name: "Continuer avec Google" }),
      screen.getByRole("link", { name: "Continuer avec Apple" }),
      screen.getByLabelText("Adresse e-mail"),
    ]
    const sorted = order.toSorted((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    expect(sorted).toEqual(order)
  })

  it("says what is wrong and puts the cursor in the password", async () => {
    await renderPage("signInRefused")
    const password = screen.getByLabelText("Mot de passe")
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Adresse ou mot de passe incorrect. Déjà venu avec Google ou Apple ? Utilisez le même bouton.",
    )
    expect(password).toHaveFocus()
    expect(password).toBeInvalid()
    expect(password).toHaveAccessibleDescription(/Adresse ou mot de passe/)
  })

  it("asks for the new password after the email, not for a page too old", async () => {
    const title = await renderPage("signInAfterEmail")
    expect(title).toHaveTextContent(
      "Entrez le mot de passe que vous venez de choisir.",
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Choisir un mot de passe" }),
    ).toHaveAttribute("href", "#reset")
  })

  it("shows a visible way to use another account", async () => {
    await renderPage("signInAgain")
    expect(
      screen.getByRole("link", { name: "Utiliser un autre compte" }),
    ).toHaveAttribute("href", "#restart")
  })

  it("asks no password from a student who has none", async () => {
    await renderPage("signInAgainWithoutPassword")
    expect(screen.queryByLabelText("Mot de passe")).not.toBeInTheDocument()
  })

  it("sends the form once", async () => {
    await renderPage("signIn")
    const send = screen.getByRole("button", { name: "Se connecter" })
    const first = submitted()
    fireEvent.click(send)
    expect(first).toHaveBeenCalledOnce()
    const second = vi.fn((event: Event) => event.defaultPrevented)
    window.addEventListener("submit", second, { once: true })
    fireEvent.click(send)
    expect(second).toHaveReturnedWith(true)
  })

  it("leaves the other buttons usable when one is opened in another tab", async () => {
    await renderPage("signIn")
    const google = screen.getByRole("link", { name: /Google/ })
    const apple = screen.getByRole("link", { name: /Apple/ })
    // False when the page stops the click.
    expect(fireEvent.click(google, { ctrlKey: true })).toBe(true)
    expect(fireEvent.click(apple)).toBe(true)
    expect(fireEvent.click(google)).toBe(false)
  })

  it("shows and hides the password", async () => {
    await renderPage("signIn")
    const password = screen.getByLabelText("Mot de passe")
    expect(password).toHaveAttribute("type", "password")
    await userEvent.click(
      screen.getByRole("button", { name: "Afficher le mot de passe" }),
    )
    expect(password).toHaveAttribute("type", "text")
  })
})

describe("sign-up", () => {
  it.each([
    ["fr", "Politique de confidentialité", "/privacy-policy"],
    ["en", "Privacy policy", "/privacy-policy/en"],
  ] as const)(
    "links to the privacy policy (%s)",
    async (language, name, path) => {
      await renderPage("register", language)
      expect(screen.getByRole("link", { name })).toHaveAttribute(
        "href",
        `https://timecalendar.app${path}`,
      )
    },
  )

  it("offers a new link and the buttons when the address is taken", async () => {
    await renderPage("registerTaken")
    expect(
      screen.getByRole("link", { name: "Recevoir un nouveau lien" }),
    ).toHaveAttribute("href", "#reset")
    expect(
      screen.getByRole("link", { name: "Continuer avec Google" }),
    ).toBeVisible()
    expect(screen.getByLabelText("Votre adresse e-mail")).toBeInvalid()
  })
})

describe("the address that Google did not give", () => {
  it("says once that the field is empty", async () => {
    await renderPage("addressStillMissing")
    expect(
      screen.getByRole("textbox", { name: "Adresse e-mail" }),
    ).toHaveAccessibleDescription("Entrez votre adresse e-mail.")
  })
})

describe("adding Google to an account that exists", () => {
  it("writes the name of Google, and never touches an address", async () => {
    const title = await renderPage("confirmLink")
    expect(title).toHaveTextContent("Google")
    expect(nameProviders("lea@google.test, google.")).toBe(
      "lea@google.test, Google.",
    )
  })

  it("offers another account and no sign-up", async () => {
    await renderPage("linkWithPassword")
    expect(
      screen.getByRole("link", { name: "Utiliser un autre compte" }),
    ).toBeVisible()
    expect(screen.queryByRole("link", { name: /Première fois/ })).toBeNull()
  })
})

describe("the page that waits for the email", () => {
  it("remembers the address for the next pages", async () => {
    await renderPage("waitForEmail")
    expect(recall("email")).toBe("lea.martin@example.test")
    expect(recall("waitingForEmail")).toBeDefined()
  })
})

describe("the new password", () => {
  it("ends with a title that Keycloak only gives by name", async () => {
    expect(await renderPage("allSet")).toHaveTextContent("C’est prêt.")
  })

  it("does not sign out the other devices unless asked", async () => {
    await renderPage("newPasswordAgain")
    const others = screen.getByRole("checkbox", {
      name: "Déconnecter mes autres appareils. À cocher si un téléphone a été perdu ou volé.",
    })
    expect(others).not.toBeChecked()
    // What Keycloak reads.
    expect(others).toHaveAttribute("name", "logout-sessions")
    expect(others).toHaveAttribute("value", "on")
  })

  it("does not speak of a change to a student who has no password yet", async () => {
    await renderPage("newPassword")
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Mot de passe")).toBeVisible()
    expect(screen.queryByLabelText("Nouveau mot de passe")).toBeNull()
  })
})

describe("an error", () => {
  it("leads back to the app that opened the sign-in", async () => {
    const heading = renderPage("alreadyLinked")
    rememberReturnAddress(
      "http://localhost/auth?state=abc&redirect_uri=fr.samuelprak.timecalendar%3A%2F%2Foauth%2Fcallback",
    )
    await heading
    expect(
      screen.getByRole("link", { name: "Revenir dans TimeCalendar" }),
    ).toHaveAttribute(
      "href",
      "fr.samuelprak.timecalendar://oauth/callback?error=access_denied&state=abc",
    )
  })

  const clientData = btoa(
    JSON.stringify({ ru: "https://timecalendar.app/auth/callback", st: "s3" }),
  )

  it("leads back when the sign-in started at Apple, without a page before", async () => {
    window.history.replaceState(
      null,
      "",
      `/realms/x/login-actions/first-broker-login?client_data=${clientData}`,
    )
    await renderPage("otherStudent")
    expect(screen.getByText(/^Déconnectez-le, puis recommencez/)).toBeVisible()
    expect(
      screen.getByRole("link", { name: "Revenir dans TimeCalendar" }),
    ).toHaveAttribute(
      "href",
      expect.stringContaining(
        "https://timecalendar.app/auth/callback?error=access_denied&state=s3",
      ),
    )
  })

  it("does not promise the app after a dead link of an email", async () => {
    window.history.replaceState(
      null,
      "",
      `/realms/x/login-actions/action-token?client_data=${clientData}`,
    )
    await renderPage("linkExpired")
    expect(screen.queryByRole("link", { name: /TimeCalendar/ })).toBeNull()
  })

  // Apple answers with a form, so the address of the page says nothing.
  it("leads to the website when only Keycloak knows the app", async () => {
    const title = await renderPage("failedAtProvider")
    expect(title).toHaveTextContent("La connexion n’a pas abouti.")
    // A student who confirms a deletion has an account: no word about that.
    expect(screen.getByText("Réessayez.")).toBeVisible()
    expect(
      screen.getByRole("link", { name: "Revenir dans TimeCalendar" }),
    ).toHaveAttribute("href", "https://timecalendar.app")
  })

  it("says what to do when it does not know the app", async () => {
    await renderPage("failed")
    expect(screen.queryByRole("link", { name: /TimeCalendar/ })).toBeNull()
    expect(screen.getByText(/^Fermez cette page/)).toBeVisible()
  })
})
