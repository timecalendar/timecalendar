import { onlineManager } from "@tanstack/react-query"
import { act, cleanup, screen, waitFor, within } from "@testing-library/react"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLoaderData,
} from "@tanstack/react-router"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SignInNotice } from "@/lib/session/returnPath"
import { renderWithProviders } from "@/test/render"
import {
  cancelDeletionFn,
  deleteAccountFn,
  signOutFn,
} from "../data/accountDeletionServerFns"
import type { DeletionResult, DeletionState } from "../types/deletion"
import { AccountDeletionPage } from "./AccountDeletionPage"

vi.mock("../data/accountDeletionServerFns", () => ({
  cancelDeletionFn: vi.fn(),
  deleteAccountFn: vi.fn(),
  signOutFn: vi.fn(),
}))

const PERSON = "a".repeat(32)
const ACCOUNT = "0d521f3a-6f0e-4c1c-9d0a-3a7c1f0f8a11"

const signedIn = (
  account: Extract<DeletionState, { status: "signedIn" }>["account"] = {
    status: "open",
    id: ACCOUNT,
  },
  isAppleConfirmed = false,
  address: string | null = null,
): DeletionState => ({
  status: "signedIn",
  person: PERSON,
  address,
  session: "the-session",
  account,
  isAppleConfirmed,
})

const open = async (
  state: DeletionState,
  { lang = "fr", notice }: { lang?: "fr" | "en"; notice?: SignInNotice } = {},
) => {
  renderWithProviders(
    <AccountDeletionPage lang={lang} state={state} notice={notice} />,
    { route: "/" },
  )
  // The dialog, when it is open, hides the rest of the page.
  await screen.findByRole("heading", { level: 1, hidden: true })
  return userEvent.setup()
}

const button = (name: string) => screen.getByRole("button", { name })
const dialog = () => within(screen.getByRole("dialog"))

const afterDoublePress = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 550)))

beforeEach(() => {
  vi.mocked(cancelDeletionFn).mockReset().mockResolvedValue(undefined)
  vi.mocked(deleteAccountFn).mockReset()
  vi.mocked(signOutFn).mockReset()
})
afterEach(() => onlineManager.setOnline(true))

describe("AccountDeletionPage", () => {
  it.each([
    ["fr", "Supprimer votre compte TimeCalendar", "Read in English"],
    ["en", "Delete your TimeCalendar account", "Lire en français"],
  ] as const)(
    "only says where to write, in %s, on a website without sign-in",
    async (lang, title, otherLanguage) => {
      await open({ status: "notOffered" }, { lang })
      expect(
        screen.getByRole("heading", { level: 1, name: title }),
      ).toBeInTheDocument()
      expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1)
      expect(
        screen.getByRole("link", { name: "hello@timecalendar.app" }),
      ).toHaveAttribute("href", "mailto:hello@timecalendar.app")
      expect(
        screen.getByRole("link", { name: otherLanguage }),
      ).toBeInTheDocument()
      expect(screen.queryByRole("button")).not.toBeInTheDocument()
      expect(
        screen.queryByRole("link", { name: /connecte|sign in/i }),
      ).not.toBeInTheDocument()
    },
  )

  it.each([
    [
      "fr",
      "Ce qui est supprimé",
      "Votre compte et tout ce qu’il contient sont effacés de nos serveurs : votre liste de calendriers, vos matières, événements, tâches et examens.",
      "Notre copie de l’emploi du temps (lien, nom et cours) n’est pas effacée avec le compte : elle est supprimée après 1 an sans utilisation, si aucun autre compte ne la garde. Pour l’effacer plus tôt, écrivez-nous avec l’adresse e-mail du compte, et attendez notre réponse avant de supprimer le compte. Ensuite, seule une application qui a encore ce calendrier nous permet de retrouver cette copie.",
    ],
    [
      "en",
      "What is deleted",
      "Your account and everything in it are erased from our servers: your list of calendars, your subjects, events, tasks and exams.",
      "Our copy of the timetable (link, name and classes) is not erased with the account: it is deleted after 1 year without use, if no other account holds it. To have it deleted sooner, write to us with the account’s email address, and wait for our answer before you delete the account. After that, only an app that still has this calendar lets us find this copy.",
    ],
  ] as const)(
    "says in %s what is erased and what stays, only where the website has a sign-in",
    async (lang, title, erased, stays) => {
      await open({ status: "signedOut" }, { lang })
      const section = screen
        .getByRole("heading", { level: 2, name: title })
        .closest("section")!
      const items = within(section)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
      expect(items).toHaveLength(5)
      expect([items[0], items[2]]).toEqual([erased, stays])
      cleanup()

      await open({ status: "notOffered" }, { lang })
      expect(screen.queryByText(title)).not.toBeInTheDocument()
      expect(screen.queryByText(stays)).not.toBeInTheDocument()
    },
  )

  it("offers a sign-in that returns to the page, in the language of the page", async () => {
    await open({ status: "signedOut" }, { lang: "en" })
    expect(
      screen.getByRole("link", { name: "Sign in and delete" }),
    ).toHaveAttribute(
      "href",
      "/auth/sign-in?to=%2Faccount-deletion%2Fen&lang=en",
    )
  })

  it("asks twice, then deletes the account that it shows", async () => {
    vi.mocked(deleteAccountFn).mockResolvedValue({
      status: "deleted",
      apple: "skipped",
    })
    const user = await open(signedIn())
    await user.click(button("Supprimer mon compte"))
    expect(deleteAccountFn).not.toHaveBeenCalled()
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(deleteAccountFn).not.toHaveBeenCalled()
    expect(dialog().getByText("Continuer avec Apple")).toHaveAttribute(
      "href",
      "/auth/sign-in?to=%2Faccount-deletion&lang=fr&with=apple&session=the-session",
    )
    await afterDoublePress()
    await user.click(dialog().getByText("Supprimer sans cette étape"))
    expect(deleteAccountFn).toHaveBeenCalledExactlyOnceWith({
      data: { person: PERSON, account: ACCOUNT, withApple: false },
    })
    const done = (await screen.findByText("Compte supprimé.")).closest(
      "[role=alert]",
    )
    expect(done).toHaveTextContent("Si vous avez utilisé Apple")
    await waitFor(() => expect(done).toHaveFocus())
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    expect(
      screen.queryByRole("button", { name: "Supprimer mon compte" }),
    ).not.toBeInTheDocument()
  })

  it("deletes nothing by itself when the student returns from Apple", async () => {
    vi.mocked(deleteAccountFn).mockResolvedValue({
      status: "deleted",
      apple: "withdrawn",
    })
    const user = await open(signedIn(undefined, true))
    expect(dialog().getByText(/Apple a confirmé/)).toBeInTheDocument()
    expect(deleteAccountFn).not.toHaveBeenCalled()
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(deleteAccountFn).toHaveBeenCalledWith({
      data: { person: PERSON, account: ACCOUNT, withApple: true },
    })
    expect(await screen.findByText("Compte supprimé.")).toBeInTheDocument()
    expect(screen.queryByText(/Si vous avez utilisé Apple/)).toBeNull()
  })

  it.each([
    ["otherPerson", "Apple a répondu pour un autre compte"],
    ["changed", "ou une autre personne s’est connectée"],
    ["failed", "La connexion n’a pas abouti"],
  ] as const)(
    "opens no dialog after %s, even for a student whom Apple confirmed",
    async (notice, text) => {
      // Another student can have signed in since: the page shows that one.
      await open(signedIn(undefined, true), { notice })
      expect(screen.getByRole("alert")).toHaveTextContent(text)
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      expect(button("Supprimer mon compte")).toBeEnabled()
    },
  )

  it("keeps the dialog open when the deletion fails", async () => {
    vi.mocked(deleteAccountFn).mockResolvedValue({ status: "failed" })
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(
      await dialog().findByText(/Votre compte existe toujours/),
    ).toBeInTheDocument()
  })

  it.each([
    ["notOffered", "La suppression n’est pas encore possible"],
    ["changed", "Votre session est terminée"],
    ["unknown", "Nous ne savons pas si la suppression a abouti"],
  ] as const)("never says deleted after %s", async (status, text) => {
    vi.mocked(deleteAccountFn).mockResolvedValue({ status })
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument()
    expect(screen.queryByText("Compte supprimé.")).not.toBeInTheDocument()
  })

  it("closes the question when there is no account to delete", async () => {
    vi.mocked(deleteAccountFn).mockResolvedValue({ status: "none" })
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Supprimer mon compte"))
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    expect(screen.queryByText("Compte supprimé.")).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it.each([
    ["a page of a proxy", new Response("<html>Sign in to the Wi-Fi</html>")],
    ["a deletion without a word on Apple", { status: "deleted" }],
    ["words of a proxy", { status: "ok" }],
  ])("does not know the outcome after %s", async (_, answer) => {
    vi.mocked(deleteAccountFn).mockResolvedValue(answer as DeletionResult)
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(await screen.findByText(/Nous ne savons pas/)).toBeInTheDocument()
    expect(screen.queryByText("Compte supprimé.")).not.toBeInTheDocument()
  })

  it("does not know the outcome when the answer is lost", async () => {
    vi.mocked(deleteAccountFn).mockRejectedValue(new Error("network"))
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(await screen.findByText(/Nous ne savons pas/)).toBeInTheDocument()
  })

  it.each([
    [{ status: "none" }, "vous n’avez pas de compte TimeCalendar"],
    [{ status: "closed" }, "a déjà été supprimé"],
    [{ status: "notOffered" }, "n’est pas encore possible"],
    [{ status: "unreadable" }, "ne peut pas être affiché"],
  ] as const)("offers no deletion for %o", async (account, text) => {
    await open(signedIn(account))
    expect(screen.getByText(new RegExp(text))).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Supprimer mon compte" }),
    ).not.toBeInTheDocument()
    expect(button("Se déconnecter")).toBeEnabled()
  })

  it.each([
    ["signedOut", "Vous êtes déconnecté."],
    ["changed", "Cette session était déjà terminée"],
    ["unavailable", "La déconnexion n’a pas abouti"],
  ] as const)("signs out the person it shows: %s", async (result, text) => {
    vi.mocked(signOutFn).mockResolvedValue(result)
    const user = await open(signedIn())
    await user.click(button("Se déconnecter"))
    expect(signOutFn).toHaveBeenCalledWith({ data: { person: PERSON } })
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument()
  })

  it("says when the sign-in did not finish or is away", async () => {
    await open({ status: "signedOut" }, { notice: "failed" })
    expect(screen.getByRole("alert")).toHaveTextContent(
      "La connexion n’a pas abouti. Réessayez.",
    )
  })

  it("offers to try again while the sessions are away", async () => {
    await open({ status: "unavailable" })
    expect(
      screen.getByText(/La connexion est indisponible/),
    ).toBeInTheDocument()
    expect(button("Réessayer")).toBeEnabled()
  })
})

describe("Whose account it is", () => {
  it.each([
    [
      "fr",
      "lea@example.test",
      "Vous êtes connecté avec l’adresse lea@example.test.",
      "Compte : lea@example.test",
    ],
    [
      "en",
      "lea@example.test",
      "You are signed in with the address lea@example.test.",
      "Account: lea@example.test",
    ],
    [
      "fr",
      "noreply@privaterelay.appleid.com",
      "Vous êtes connecté avec Apple (adresse masquée).",
      "Compte : Apple (adresse masquée)",
    ],
    [
      "en",
      "noreply@privaterelay.appleid.com",
      "You are signed in with Apple (hidden address).",
      "Account: Apple (hidden address)",
    ],
    ["fr", null, "Vous êtes connecté.", null],
    ["en", null, "You are signed in.", null],
  ] as const)("is said in %s for %s", async (lang, address, page, line) => {
    const user = await open(signedIn(undefined, false, address), { lang })
    expect(screen.getByText(page)).toBeInTheDocument()
    await user.click(
      button(lang === "fr" ? "Supprimer mon compte" : "Delete my account"),
    )
    if (line) expect(dialog().getByText(line)).toBeInTheDocument()
    else expect(dialog().queryByText(/^(Compte|Account)/)).toBeNull()
  })
})

describe("Without an answer", () => {
  it.each(["fr", "en"] as const)(
    "never says in %s that nothing was deleted when nobody knows",
    async (lang) => {
      vi.mocked(deleteAccountFn).mockResolvedValue({ status: "unknown" })
      const user = userEvent.setup()
      let state = signedIn(undefined, true)
      const Page = () => (
        <AccountDeletionPage lang={lang} state={useLoaderData({ from: "/" })} />
      )
      const root = createRootRoute()
      const page = createRoute({
        getParentRoute: () => root,
        path: "/",
        loader: () => state,
        component: Page,
      })
      renderWithProviders(
        <RouterProvider
          router={createRouter({
            routeTree: root.addChildren([page]),
            history: createMemoryHistory(),
          })}
        />,
      )
      await screen.findByRole("dialog")
      // The reading after the deletion fails too.
      state = signedIn({ status: "unreadable" })
      await user.click(
        dialog().getByText(/^(Supprimer mon compte|Delete my account)$/),
      )
      expect(
        await screen.findByText(
          /^(Votre compte ne peut pas|Your account cannot)/,
        ),
      ).toBeInTheDocument()
      expect(
        screen.getByText(/^(Nous ne savons pas|We do not know)/),
      ).toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(
        /Rien n’a été supprimé|Nothing was deleted/,
      )
    },
  )

  it("sends a deletion or a sign-out without network at once, and never later", async () => {
    for (const send of [deleteAccountFn, signOutFn])
      vi.mocked(send).mockRejectedValue(new TypeError("Failed to fetch"))
    const user = await open(signedIn(undefined, true))
    act(() => onlineManager.setOnline(false))
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(await screen.findByText(/Nous ne savons pas/)).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    await user.click(button("Se déconnecter"))
    expect(
      await screen.findByText(/La déconnexion n’a pas abouti/),
    ).toBeInTheDocument()

    act(() => onlineManager.setOnline(true))
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))
    expect(deleteAccountFn).toHaveBeenCalledOnce()
    expect(signOutFn).toHaveBeenCalledOnce()
  })
})

describe("The step about Apple", () => {
  it("asks Apple again after a confirmation that is used or cancelled", async () => {
    vi.mocked(deleteAccountFn).mockResolvedValue({ status: "failed" })
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Supprimer mon compte"))
    await dialog().findByText(/Votre compte existe toujours/)
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(dialog().getByText("Continuer avec Apple")).toBeInTheDocument()
    expect(deleteAccountFn).toHaveBeenCalledOnce()
    // Its use already made the server forget it.
    await user.click(dialog().getByText("Annuler"))
    expect(cancelDeletionFn).not.toHaveBeenCalled()
  })

  it("after the answer of another Apple Account, asks Apple again or deletes without it", async () => {
    vi.mocked(deleteAccountFn).mockResolvedValueOnce({ status: "otherPerson" })
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(
      await dialog().findByText(/Apple a répondu pour un autre compte/),
    ).toBeInTheDocument()
    expect(dialog().getByText("Continuer avec Apple")).toBeInTheDocument()

    vi.mocked(deleteAccountFn).mockResolvedValue({
      status: "deleted",
      apple: "skipped",
    })
    await afterDoublePress()
    await user.click(dialog().getByText("Supprimer sans cette étape"))
    expect(await screen.findByText("Compte supprimé.")).toBeInTheDocument()
    expect(deleteAccountFn).toHaveBeenLastCalledWith({
      data: { person: PERSON, account: ACCOUNT, withApple: false },
    })
  })

  it("forgets the confirmation of Apple when the student cancels", async () => {
    const user = await open(signedIn(undefined, true))
    await user.click(dialog().getByText("Annuler"))
    expect(cancelDeletionFn).toHaveBeenCalledExactlyOnceWith({
      data: { person: PERSON },
    })
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    await user.click(button("Supprimer mon compte"))
    expect(dialog().queryByText(/Apple a confirmé/)).not.toBeInTheDocument()
    await user.click(dialog().getByText("Supprimer mon compte"))
    expect(dialog().getByText("Continuer avec Apple")).toBeInTheDocument()
    expect(deleteAccountFn).not.toHaveBeenCalled()
  })

  it("is not skipped by a key held down", async () => {
    const user = await open(signedIn())
    await user.click(button("Supprimer mon compte"))
    act(() => dialog().getByText("Supprimer mon compte").focus())
    await user.keyboard("{Enter>5/}")
    expect(dialog().getByText(/^Confirmez avec Apple/)).toHaveFocus()
    await afterDoublePress()
    await user.keyboard("{Enter>5/}")
    expect(deleteAccountFn).not.toHaveBeenCalled()
  })

  it("is not skipped by a double click", async () => {
    const user = await open(signedIn())
    await user.click(button("Supprimer mon compte"))
    await user.dblClick(dialog().getByText("Supprimer mon compte"))
    expect(dialog().getByText("Supprimer sans cette étape")).toBeEnabled()
    expect(deleteAccountFn).not.toHaveBeenCalled()
  })
})
