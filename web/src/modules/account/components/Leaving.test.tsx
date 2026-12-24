import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  IDENTITIES,
  NOT_IN_ACCOUNT,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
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
          erasedAt: "2026-04-11T07:30:00Z",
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
    const page = await gonePage("Vous êtes déconnecté.")
    expect(page).not.toHaveTextContent("Google")
    await press("Terminé")
    await menuItem()

    account.client.show({ state: STATES.upToDate })
    account.client.show({ state: STATES.signedOut })
    expect(await gonePage("Vous êtes déconnecté.")).toHaveTextContent("Google")
    // The session is the other person's, or already over: nothing ends it here.
    expect(end).not.toHaveBeenCalled()
    expect(names(account)).toEqual([])
  })

  it("signs out the other devices, and the focus comes back", async () => {
    const signOutOthers = vi.fn(() => Promise.resolve())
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
    expect(
      screen.getByRole("button", { name: "Déconnecter mes autres appareils" }),
    ).toHaveFocus()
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

  it("keeps everything when it fails", async () => {
    const account = open(
      { state: STATES.upToDate },
      { deleteAccount: () => Promise.reject(new Error("offline")) },
    )
    const question = within(await ask())
    await press("Supprimer mon compte")
    expect(await question.findByRole("alert")).toHaveTextContent(
      "La suppression n’a pas abouti. Votre compte existe toujours. Réessayez.",
    )
    expect(names(account)).toEqual([])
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
    expect(question.getByText(/^Confirmez avec Apple/)).toHaveFocus()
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
