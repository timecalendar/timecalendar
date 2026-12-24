import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SignInNotice } from "@/lib/session/returnPath"
import { renderWithProviders } from "@/test/render"
import { deleteAccountFn, signOutFn } from "../data/accountDeletionServerFns"
import type { DeletionState } from "../types/deletion"
import { AccountDeletionPage } from "./AccountDeletionPage"

vi.mock("../data/accountDeletionServerFns", () => ({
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
): DeletionState => ({
  status: "signedIn",
  person: PERSON,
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
  vi.mocked(deleteAccountFn).mockReset()
  vi.mocked(signOutFn).mockReset()
})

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
      "/auth/sign-in?to=%2Faccount-deletion&lang=fr&with=apple",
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

  it("says that Apple answered for somebody else, and still lets delete", async () => {
    await open(signedIn(), { notice: "otherPerson" })
    expect(dialog().getByText(/pour un autre compte/)).toBeInTheDocument()
    expect(dialog().getByText("Supprimer sans cette étape")).toBeEnabled()
  })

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

describe("The step about Apple", () => {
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
