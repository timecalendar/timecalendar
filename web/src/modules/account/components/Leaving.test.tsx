import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  IDENTITIES,
  NOT_IN_ACCOUNT,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"
import {
  dialog,
  gonePage,
  leaveWithEscape,
  menuItem,
  names,
  open,
  openSheet,
  press,
} from "../testing/accountTests"

const tooMany = (waiting: number) => ({
  ...NOT_IN_ACCOUNT,
  waiting: Array.from({ length: waiting }, (_, index) => ({
    kind: "task" as const,
    record: String(index),
  })),
  count: waiting + NOT_IN_ACCOUNT.refused.length,
})

describe("a session that has ended", () => {
  it.each([
    ["google", "avec Google : lea.m@example.fr"],
    ["email", "avec une adresse e-mail : lea.m@example.fr"],
    ["appleHidden", "avec Apple (adresse masquée)"],
  ] as const)("says who was signed in with %s", async (method, text) => {
    const { client } = open(
      { state: STATES.upToDate },
      { identity: IDENTITIES[method] },
    )
    const sheet = await openSheet()
    expect(sheet).toHaveTextContent(`Vous êtes connecté ${text}`)
    client.show({ state: STATES.sessionEnded })
    await waitFor(() =>
      expect(sheet).toHaveTextContent(`Vous étiez connecté ${text}`),
    )
    expect(sheet).not.toHaveTextContent("Vous êtes connecté")
  })
})

describe("signing out", () => {
  const ask = async () => {
    await openSheet()
    await press("Se déconnecter")
    return dialog("Se déconnecter de ce navigateur ?")
  }

  it("counts everything that is not in the account, refused items included", async () => {
    open({ state: STATES.waiting, notInAccount: NOT_IN_ACCOUNT })
    const warning = within(await ask()).findByRole("alert")
    expect(await warning).toHaveTextContent(
      "3 modifications ne sont pas dans votre compte. Si vous continuez, elles seront perdues.",
    )
    await leaveWithEscape("Se déconnecter de ce navigateur ?")
    expect(screen.getByRole("button", { name: "Se déconnecter" })).toHaveFocus()
  })

  it("asks again with the new number, and erases only what was shown", async () => {
    const end = vi.fn(() => Promise.resolve())
    const account = open(
      { state: STATES.waiting, notInAccount: NOT_IN_ACCOUNT },
      { end },
    )
    const question = within(await ask())
    await question.findByText(/^3 modifications/)
    account.client.show({ notInAccount: tooMany(3) })

    await press("Retirer quand même")
    await question.findByText(/^4 modifications/)
    // The same key pressed twice does not confirm the new number.
    await waitFor(() => expect(question.getByRole("alert")).toHaveFocus())
    await userEvent.keyboard("{Enter}")
    expect(names(account)).toEqual(["prepareSignOut", "signOut"])
    expect(end).not.toHaveBeenCalled()

    await press("Retirer quand même")
    expect(await gonePage("Vous êtes déconnecté.")).toHaveTextContent(
      "Google reste peut-être connecté sur cet ordinateur",
    )
    expect(end).toHaveBeenCalledOnce()
    await press("Terminé")
    expect(await menuItem()).toBeVisible()
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("shows the items instead of trying again when only refused ones are left", async () => {
    open({
      state: STATES.itemsRefused,
      refused: REFUSED,
      notInAccount: { ...NOT_IN_ACCOUNT, waiting: [], count: 1 },
    })
    const question = within(await ask())
    await question.findByText(/^1 modification /)
    expect(question.queryByRole("button", { name: "Réessayer" })).toBeNull()
    await press("Voir")
    expect(
      await dialog("1 élément est trop long pour être synchronisé."),
    ).toHaveTextContent("Dentiste")
  })

  it("tries again to send what waits", async () => {
    const account = open({
      state: STATES.offline,
      notInAccount: NOT_IN_ACCOUNT,
    })
    const question = within(await ask())
    await question.findByRole("alert")
    account.client.show({
      notInAccount: { waiting: [], refused: [], count: 0 },
    })
    await press("Réessayer")
    await waitFor(() => expect(question.queryByRole("alert")).toBeNull())
    expect(
      question.getByRole("button", { name: "Se déconnecter" }),
    ).toBeEnabled()
  })

  it("puts back the data set aside, with the same warning", async () => {
    const account = open({
      state: {
        ...STATES.waiting,
        setAside: {
          savedAt: "2026-03-12T07:30:00Z",
        },
      },
      notInAccount: NOT_IN_ACCOUNT,
    })
    const question = within(await ask())
    await question.findByText(/^3 modifications/)
    account.client.show({ notInAccount: tooMany(4) })
    await press("Remettre les données d’avant le 12 mars")
    await question.findByText(/^5 modifications/)
    await press("Remettre les données d’avant le 12 mars")
    await gonePage("Vous êtes déconnecté.")
    expect(names(account)).toEqual(["prepareSignOut", "putBack", "putBack"])
  })

  it("empties the page when another tab signs out, or somebody else signs in", async () => {
    const end = vi.fn(() => Promise.resolve())
    const account = open({ state: STATES.upToDate }, { end })
    await openSheet()
    account.client.show({ state: { status: "otherAccount" } })
    const page = await gonePage("Un autre compte est connecté")
    expect(page).toHaveTextContent(
      "Cette page ne montre plus le compte précédent. Pour le retrouver, reconnectez-vous avec ce compte.",
    )
    expect(page).not.toHaveTextContent("Google")
    await press("Ouvrir le calendrier")
    await menuItem()

    account.client.show({ state: STATES.upToDate })
    account.client.show({ state: STATES.signedOut })
    expect(await gonePage("Vous êtes déconnecté.")).toHaveTextContent("Google")
    // The session is the other person's, or already over: nothing ends it here.
    expect(end).not.toHaveBeenCalled()
    expect(names(account)).toEqual([])
  })
})

describe("signing out the other devices", () => {
  it("signs out the other devices, and the focus comes back", async () => {
    const signOutOthers = vi.fn(() => Promise.resolve())
    const said = vi.spyOn(toast, "success")
    open({ state: STATES.upToDate }, { signOutOthers })
    await openSheet()
    await press("Déconnecter mes autres appareils")
    await dialog("Déconnecter mes autres appareils")
    await press("Déconnecter mes autres appareils")
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Déconnecter mes autres appareils",
        }),
      ).toBeNull(),
    )
    expect(signOutOthers).toHaveBeenCalledOnce()
    expect(said.mock.calls).toEqual([
      ["Vos autres appareils seront déconnectés dans 5 minutes au plus."],
    ])
    expect(
      screen.getByRole("button", { name: "Déconnecter mes autres appareils" }),
    ).toHaveFocus()
  })

  it("says that the other devices may still be signed in, and tries again", async () => {
    const name = "Déconnecter mes autres appareils"
    const signOutOthers = vi
      .fn(() => Promise.resolve())
      .mockRejectedValueOnce(new Error("offline"))
    const failed = vi.spyOn(toast, "error")
    open({ state: STATES.upToDate }, { signOutOthers })
    await openSheet()
    await press(name)
    const question = await dialog(name)
    await press(name)
    expect(await within(question).findByRole("alert")).toHaveTextContent(
      "Vos autres appareils sont peut-être encore connectés. Réessayez.",
    )
    expect(question).toBeVisible()
    expect(failed).not.toHaveBeenCalled()

    // Closed, it is read. The next time, the question starts again.
    await leaveWithEscape(name)
    await press(name)
    expect(within(await dialog(name)).queryByRole("alert")).toBeNull()
    await press(name)
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name })).toBeNull(),
    )
    expect(signOutOthers).toHaveBeenCalledTimes(2)
  })
})

describe("deleting the account", () => {
  const ask = async () => {
    await openSheet()
    await press("Supprimer mon compte")
    return dialog("Supprimer votre compte ?")
  }

  it("removes the data of this browser once the server has deleted", async () => {
    const end = vi.fn(() => Promise.resolve())
    const account = open({ state: STATES.upToDate }, { end })
    await ask()
    await press("Supprimer mon compte")
    await screen.findByText(/^Compte supprimé\./)
    expect(screen.queryByText(/identifiant Apple/)).toBeNull()
    await gonePage("Compte et synchronisation")
    await waitFor(() => expect(end).toHaveBeenCalledOnce())
    await press("Terminé")
    await menuItem()
    await waitFor(() =>
      expect(names(account)).toEqual(["accountDeleted", "closeAccountDeleted"]),
    )
  })

  it.each([
    [
      "says that the account exists when the server still knows it",
      STATES.upToDate,
      "La suppression n’a pas abouti. Votre compte existe toujours. Réessayez.",
    ],
    [
      "claims nothing when the server does not answer",
      STATES.offline,
      "Nous ne savons pas si votre compte a été supprimé. Réessayez.",
    ],
  ])("after a lost answer, %s", async (_, state, text) => {
    const account = open(
      { state },
      { deleteAccount: () => Promise.reject(new Error("offline")) },
    )
    const question = within(await ask())
    await press("Supprimer mon compte")
    expect(await question.findByRole("alert")).toHaveTextContent(text)
    expect(names(account)).toEqual(["syncNow"])
  })

  it("goes on after a lost answer when the account is gone", async () => {
    const end = vi.fn(() => Promise.resolve())
    const account = open(
      { state: STATES.upToDate },
      {
        end,
        deleteAccount: () => {
          account.client.show({ state: STATES.accountDeleted })
          return Promise.reject(new Error("offline"))
        },
      },
    )
    await ask()
    await press("Supprimer mon compte")
    await screen.findByText(/^Compte supprimé\. Vos données ont été retirées/)
    expect(end).toHaveBeenCalledOnce()
  })

  it("says that the data is still here when it is, ends the session, and tries again", async () => {
    const end = vi.fn(() => Promise.resolve())
    const account = open({ state: STATES.upToDate }, { end })
    const remove = vi
      .spyOn(account.client, "accountDeleted")
      .mockRejectedValueOnce(new Error("blocked"))
    await ask()
    await press("Supprimer mon compte")
    const page = await gonePage("Compte et synchronisation")
    await waitFor(() =>
      expect(within(page).getByRole("status")).toHaveTextContent(
        "Compte supprimé. Des données sont peut-être encore dans ce navigateur. Réessayez.",
      ),
    )
    expect(screen.queryByRole("button", { name: "Terminé" })).toBeNull()
    expect(end).toHaveBeenCalledOnce()

    await press("Réessayer")
    await waitFor(() =>
      expect(within(page).getByRole("status")).toHaveTextContent(
        /^Compte supprimé\. Vos données ont été retirées/,
      ),
    )
    expect(remove).toHaveBeenCalledTimes(2)
    await press("Terminé")
    await menuItem()
  })

  it("cannot be dismissed once it has started", async () => {
    const answer = Promise.withResolvers<{ apple: "skipped" }>()
    open({ state: STATES.upToDate }, { deleteAccount: () => answer.promise })
    const question = await ask()
    const layer = question.closest<HTMLElement>(".MuiDialog-root")!
    await press("Supprimer mon compte")
    for (const key of ["{Escape}", "{Tab}{Escape}", "{Tab}{Enter}"]) {
      await userEvent.keyboard(key)
      expect(layer).toContainElement(document.activeElement as HTMLElement)
    }
    // Around the dialog.
    await userEvent.click(question.parentElement!)
    expect(question).toBeVisible()
    expect(
      within(question).queryByRole("button", { name: "Fermer" }),
    ).toBeNull()

    answer.resolve({ apple: "skipped" })
    await gonePage("Compte et synchronisation")
  })

  it("passes by Apple, or tells how to finish without it", async () => {
    const deleteAccount = vi.fn(() =>
      Promise.resolve({ apple: "skipped" } as const),
    )
    open(
      { state: STATES.upToDate },
      { identity: IDENTITIES.apple, deleteAccount },
    )
    const question = within(await ask())
    await press("Supprimer mon compte")
    expect(
      await question.findByRole("link", { name: "Continuer avec Apple" }),
    ).toHaveAttribute("href", "#confirm-with-apple")
    // The same key pressed twice does not skip the step.
    expect(document.activeElement).toHaveTextContent(/^Confirmez avec Apple/)
    await userEvent.keyboard("{Enter}")
    expect(deleteAccount).not.toHaveBeenCalled()
    await press("Supprimer sans cette étape")
    expect(await screen.findByText(/ouvrez Réglages/)).toBeVisible()
  })

  it("asks once more after Apple", async () => {
    const deleteAccount = vi.fn(() =>
      Promise.resolve({ apple: "withdrawn" } as const),
    )
    open(
      { state: STATES.upToDate },
      {
        identity: IDENTITIES.apple,
        arrival: "appleConfirmed",
        deleteAccount,
      },
    )
    await dialog("Supprimer votre compte ?")
    expect(deleteAccount).not.toHaveBeenCalled()
    await press("Supprimer mon compte")
    await screen.findByText(/^Compte supprimé\./)
    expect(screen.queryByText(/ouvrez Réglages/)).toBeNull()
  })
})
