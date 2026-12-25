import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { FieldDifference } from "@timecalendar/client-core/sync"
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
  gonePage,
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

const arriving = (
  joinStep: StandInScene["joinStep"],
  differences: readonly FieldDifference[] = DIFFERENCES,
) =>
  open(
    {
      state: STATES.joining,
      joinStep,
      joinResult: { contents: SHEETS.full.inAccount, differences },
    },
    { arrival: "signedIn" },
  )

describe("joining", () => {
  it("adds the data, then shows what was not kept", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    const question = await dialog(
      "Ajouter les données de ce navigateur à votre compte ?",
    )
    expect(question).toHaveTextContent(
      "Dans ce navigateur : L3 Info · 4 événements personnels, 7 tâches",
    )
    await press("Ajouter")
    // The button is gone with the question: the result is read out instead.
    const result = await screen.findByRole("status")
    expect(result).toHaveFocus()
    expect(result).toHaveTextContent("L3 Info, Anglais B2")
    expect(result).toHaveTextContent("Vos calendriers et vos modifications")
    // It can be another person than the one who has just typed a password.
    expect(result).toHaveTextContent(IDENTITIES.google.address!)
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(values).toHaveTextContent("Algèbre linéaire · Nom")
    expect(values).toHaveTextContent("Maths")
    // A colour is a dot with a name. Its code means nothing to a student.
    expect(within(values).getAllByRole("img")).toHaveLength(2)
    expect(values).not.toHaveTextContent("#")
    await leaveWithEscape("Comparer")
    expect(screen.getByRole("button", { name: "Comparer" })).toHaveFocus()
    expect(account.client.calls).toEqual([
      ["beginJoin", IDENTITIES.google],
      ["answerJoin", "add"],
    ])
  })

  it("gives the focus to the calendar once the student has read the end", async () => {
    arriving({ step: "ask", sheet: SHEETS.full }, [])
    await press("Ajouter")
    await press("Terminé")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(screen.getByRole("main")).toHaveFocus())
  })

  // An older copy can hold values that the question did not name.
  it("shows what was not kept after [Do not add] too", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    await press("Ne pas ajouter")
    expect(await screen.findByRole("status")).toHaveTextContent(
      /Ceux de votre compte ont été gardés\.$/,
    )
    await press("Comparer")
    expect(await dialog("Comparer")).toHaveTextContent("Algèbre linéaire · Nom")
    expect(account.client.calls.at(-1)).toEqual(["answerJoin", "doNotAdd"])
  })

  it("starts again with an account that has data by now", async () => {
    const account = open({
      state: STATES.notStarted,
      joinStep: { step: "ask", sheet: SHEETS.full },
      joinResult: { contents: SHEETS.full.inAccount, differences: [] },
    })
    const sheet = await openSheet()
    expect(
      within(sheet).getByRole("heading", {
        name: "Votre compte n’a plus vos données",
      }),
    ).toBeVisible()
    expect(sheet).toHaveTextContent(
      "Elles sont toujours ici. Reprenez la synchronisation pour les y remettre.",
    )
    expect(
      within(sheet).queryByRole("button", { name: "Utiliser ce compte" }),
    ).toBeNull()
    await press("Reprendre la synchronisation")
    account.client.show({ state: STATES.joining })
    expect(await dialog(/^Ajouter les données/)).toHaveTextContent(
      "L3 Info, Anglais B2",
    )
    await press("Ajouter")
    await screen.findByText(/^Vos calendriers et vos modifications/)
    expect(names(account)).toEqual(["beginJoin", "answerJoin"])
  })

  it("leaves the words of a student as they are written", async () => {
    const [subject] = DIFFERENCES
    arriving({ step: "ask", sheet: SHEETS.full }, [
      { ...subject!, field: "note", onDevice: "yes", inAccount: "no" },
      { ...subject!, field: "exam", onDevice: "yes", inAccount: "no" },
    ])
    await press("Ajouter")
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(within(values).getByText("yes")).toBeVisible()
    expect(within(values).getByText("no")).toBeVisible()
    expect(within(values).getByText("Oui")).toBeVisible()
    expect(within(values).getByText("Non")).toBeVisible()
  })

  it.each([
    [{ classMarks: 2 }, "2 événements marqués ou masqués"],
    [{ subjects: 1, classMarks: 1 }, "1 matière"],
  ])("says what is here when it is only %o", async (only, text) => {
    const onDevice = { ...SHEETS.bothEmpty.onDevice, ...only }
    arriving({ step: "ask", sheet: { ...SHEETS.full, onDevice } })
    expect(await dialog(/^Ajouter les données/)).toHaveTextContent(
      `Dans ce navigateur : ${text}`,
    )
  })

  it("forgets the question once somebody else is signed in", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    await dialog(/^Ajouter les données/)
    account.leave({ because: "otherAccount" })
    const page = await gonePage("Un autre compte est connecté")
    expect(page).not.toHaveTextContent("L3 Info")
    expect(page).not.toHaveTextContent(IDENTITIES.google.address!)
    expect(names(account)).toEqual(["beginJoin"])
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
      const account = arriving({ step: "ask", sheet: SHEETS.full })
      await dialog(/^Ajouter les données/)
      if (how === "button") await press("Annuler")
      else await userEvent.keyboard("{Escape}")
      await gonePage("Vous êtes déconnecté.")
      expect(names(account)).toEqual(["beginJoin", "cancelJoin"])
    },
  )

  it("does not promise a sign-out to a student who had the account here", async () => {
    const account = open({
      state: STATES.notStarted,
      joinStep: {
        step: "ask",
        sheet: { ...SHEETS.full, account: "notStarted" },
      },
    })
    await openSheet()
    await press("Reprendre la synchronisation")
    account.client.show({ state: STATES.joining })
    expect(
      await screen.findByRole("button", { name: "Annuler" }),
    ).toHaveAccessibleDescription("Rien ne change.")
  })

  it.each([
    ["offline", "Hors ligne. Rien n’a changé. Réessayez une fois en ligne."],
    ["noSpace", "Le stockage de ce navigateur est plein. Rien n’a changé."],
    ["unavailable", "La connexion est indisponible pour le moment."],
    ["newAccountsPaused", "La création de comptes est en pause."],
  ] as const)(
    "says what happened when it fails with %s, and tries again",
    async (reason, text) => {
      const account = arriving({ step: "failed", reason })
      expect(await screen.findByRole("alert")).toHaveTextContent(text)
      expect(
        screen.getByText(new RegExp(IDENTITIES.google.address!)),
      ).toBeVisible()
      await press("Réessayer")
      expect(names(account)).toEqual(["beginJoin", "beginJoin"])
    },
  )

  it("says that the browser is full only when it is", async () => {
    open(
      {
        state: STATES.joining,
        joinStep: { step: "failed", reason: "noSpace" },
      },
      { arrival: "signedIn", isFull: () => false },
    )
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La connexion n’a pas abouti.",
    )
  })

  it("lets another account sign in while new ones are paused", async () => {
    const account = arriving({ step: "failed", reason: "newAccountsPaused" })
    await press("Essayer une autre connexion")
    await gonePage("Vous êtes déconnecté.")
    expect(names(account)).toEqual(["beginJoin", "cancelJoin"])
  })

  it("ends without a word on a page that was only loaded again", async () => {
    const account = open(
      {
        state: STATES.signedOut,
        joinStep: {
          step: "done",
          result: { contents: SHEETS.full.inAccount, differences: [] },
        },
      },
      { arrival: "back" },
    )
    await waitFor(() => expect(names(account)).toEqual(["beginJoin"]))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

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

describe("an older copy set aside in this browser", () => {
  it("is erased by [Do not add], which says so first", async () => {
    arriving({ step: "ask", sheet: SHEETS.replacesCopy })
    expect(
      await screen.findByRole("button", { name: "Ne pas ajouter" }),
    ).toHaveAccessibleDescription(
      "Ces données sont mises de côté dans ce navigateur pendant 30 jours, puis effacées. Elles y remplacent vos données d’avant le 12 mars, qui seront effacées tout de suite.",
    )
  })
})
