import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  DIFFERENCES,
  IDENTITIES,
  SHEETS,
  STATES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { describe, expect, it, vi } from "vitest"
import {
  dialog,
  leaveWithEscape,
  menuItem,
  names,
  open,
  openSheet,
  press,
} from "../testing/accountTests"

describe("signing in", () => {
  it("leads to the sign-in page with links, the box unticked", async () => {
    open()
    const sheet = within(await openSheet())
    const links = sheet
      .getAllByRole("link", { name: /^Continuer avec/ })
      .map((link) => link.getAttribute("href"))
    expect(links).toEqual(["#google-leave", "#apple-leave", "#email-leave"])

    const box = sheet.getByRole("checkbox", { name: /^Rester connecté/ })
    expect(box).not.toBeChecked()
    while (document.activeElement !== box) await userEvent.tab()
    await userEvent.keyboard(" ")
    expect(
      sheet.getByRole("link", { name: "Continuer avec Google" }),
    ).toHaveAttribute("href", "#google-stay")

    await leaveWithEscape("Compte et synchronisation")
    expect(await menuItem()).toHaveFocus()
  })

  it("says that a sign-in did not finish, until the sheet is closed", async () => {
    open({}, { arrival: "signInFailed" })
    const sheet = await dialog("Compte et synchronisation")
    expect(sheet).toHaveTextContent("La connexion n’a pas abouti.")
    await leaveWithEscape("Compte et synchronisation")
    expect(await openSheet()).not.toHaveTextContent("n’a pas abouti")
  })
})

describe("joining", () => {
  const arriving = (joinStep: StandInScene["joinStep"]) =>
    open(
      {
        state: STATES.joining,
        joinStep,
        joinResult: {
          contents: SHEETS.full.inAccount,
          differences: DIFFERENCES,
        },
      },
      { arrival: "signedIn" },
    )

  it("adds the data, then shows what was not kept", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    const question = await dialog(
      "Ajouter les données de ce navigateur à votre compte ?",
    )
    expect(question).toHaveTextContent(
      "Dans ce navigateur : L3 Info · 4 événements personnels, 7 tâches",
    )
    await press("Ajouter")
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(values).toHaveTextContent("Algèbre linéaire · Nom")
    expect(values).toHaveTextContent("Maths")
    await leaveWithEscape("Comparer")
    expect(screen.getByRole("button", { name: "Comparer" })).toHaveFocus()
    expect(account.client.calls).toEqual([
      ["beginJoin", IDENTITIES.google],
      ["answerJoin", "add"],
    ])
  })

  it("asks what each button does before it is pressed", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    expect(
      await screen.findByRole("button", { name: "Ne pas ajouter" }),
    ).toHaveAccessibleDescription(
      "Ces données sont mises de côté dans ce navigateur pendant 30 jours, puis effacées.",
    )
    await press("Ne pas ajouter")
    await screen.findByText(/^Vos calendriers et vos modifications sont/)
    expect(account.client.calls.at(-1)).toEqual(["answerJoin", "doNotAdd"])
  })

  it.each(["button", "Escape"])(
    "changes nothing and signs out when it is cancelled with %s",
    async (how) => {
      const end = vi.fn(() => Promise.resolve())
      const account = open(
        {
          state: STATES.joining,
          joinStep: { step: "ask", sheet: SHEETS.full },
        },
        { arrival: "signedIn", end },
      )
      await dialog(/^Ajouter les données/)
      if (how === "button") await press("Annuler")
      else await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(names(account)).toEqual(["beginJoin", "cancelJoin"])
      expect(end).toHaveBeenCalledOnce()
    },
  )

  it.each([
    ["offline", "La connexion n’a pas abouti."],
    ["noSpace", "La connexion n’a pas abouti."],
    ["unavailable", "La connexion est indisponible pour le moment."],
    ["newAccountsPaused", "La connexion est indisponible pour le moment."],
  ] as const)(
    "says what happened when it fails with %s, and tries again",
    async (reason, text) => {
      const account = arriving({ step: "failed", reason })
      expect(await screen.findByRole("alert")).toHaveTextContent(text)
      await press("Réessayer")
      expect(names(account)).toEqual(["beginJoin", "beginJoin"])
    },
  )

  it("erases nothing and ends no session when somebody else signed in", async () => {
    const end = vi.fn(() => Promise.resolve())
    const account = open(
      {
        state: STATES.joining,
        joinStep: { step: "failed", reason: "otherAccount" },
      },
      { arrival: "signedIn", end },
    )
    const sheet = await dialog("Compte et synchronisation")
    await waitFor(() =>
      expect(sheet).toHaveTextContent("La connexion n’a pas abouti."),
    )
    await leaveWithEscape("Compte et synchronisation")
    expect(names(account)).toEqual(["beginJoin"])
    expect(end).not.toHaveBeenCalled()
  })
})
