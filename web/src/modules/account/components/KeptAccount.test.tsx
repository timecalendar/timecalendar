import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { SHEETS, STATES } from "@timecalendar/client-core/sync/testing"
import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"
import type { KeptAccountAnswer } from "@/modules/sync/session/accountSession"
import type { KeptAccountQuestion } from "../data/accountSource"
import {
  dialog,
  gonePage,
  menuItem,
  names,
  open,
  press,
} from "../testing/accountTests"
import { makeQuestion } from "../testing/fakeAccount"

const TITLE = "Ce navigateur garde déjà un autre compte"
const CANCEL = "Annuler"
const REMOVE = "Retirer et continuer"
const ANYWAY = "Retirer quand même"

const ask = async (question: Partial<KeptAccountQuestion> = {}) => {
  const account = open(
    {
      state: STATES.joining,
      joinStep: { step: "ask", sheet: SHEETS.full },
    },
    { arrival: "signedIn" },
    { question: makeQuestion(question) },
  )
  const page = await gonePage(TITLE)
  return { account, page }
}
const button = (name: string) => screen.getByRole("button", { name })
const answers = (...list: KeptAccountAnswer[]) => {
  const answer = vi.fn<KeptAccountQuestion["remove"]>()
  for (const one of list) answer.mockResolvedValueOnce(one)
  return answer
}

describe("a browser that keeps another account", () => {
  it("says who has just signed in, and nothing of the other person", async () => {
    const { account, page } = await ask()
    expect(page).toHaveTextContent(
      "Vous êtes connecté avec Google : noe.b@example.fr",
    )
    expect(page).toHaveTextContent(
      "Pour continuer, retirez d’abord ses données de ce navigateur. Elles restent dans l’autre compte.",
    )
    expect(screen.queryByRole("alert")).toBeNull()
    expect(document.body).not.toHaveTextContent("lea.m@example.fr")
    expect(document.body).not.toHaveTextContent("L3 Info")
    expect(names(account)).toEqual([])
  })

  it("hides the address that Apple hides", async () => {
    const { page } = await ask({
      identity: { method: "apple", person: "noe", address: null },
    })
    expect(page).toHaveTextContent("avec Apple (adresse masquée)")
  })

  it("offers to cancel first, and says what that does", async () => {
    await ask()
    const buttons = screen.getAllByRole("button")
    expect(buttons.map(({ textContent }) => textContent)).toEqual([
      CANCEL,
      REMOVE,
    ])
    expect(buttons[0]).toHaveAccessibleDescription(
      "Rien n’est retiré, et vous êtes déconnecté.",
    )
    await userEvent.tab()
    expect(buttons[0]).toHaveFocus()
  })

  it.each([
    [1, "1 modification n’est pas dans l’autre compte."],
    [3, "3 modifications ne sont pas dans l’autre compte."],
    [null, "Nous ne savons pas si toutes ses modifications"],
  ])("warns when %s edits would be lost", async (unsent, text) => {
    const remove = answers({ status: "done" })
    await ask({ unsent, remove })
    expect(screen.getByRole("alert")).toHaveTextContent(text)
    expect(screen.queryByRole("button", { name: REMOVE })).toBeNull()
    await press(ANYWAY)
    expect(remove.mock.calls).toEqual([[unsent]])
  })

  it.each([
    [CANCEL, REMOVE],
    [REMOVE, CANCEL],
  ])("runs [%s] alone, until the page goes", async (pressed, other) => {
    const answer = Promise.withResolvers<KeptAccountAnswer>()
    const run = vi.fn(() => answer.promise)
    const { account } = await ask({ cancel: run, remove: run })
    await press(pressed)
    expect(button(other)).toBeDisabled()
    await act(async () => {
      answer.resolve({ status: "done" })
      await answer.promise
    })
    // The page is still here for a moment: nothing can be pressed in it.
    for (const one of screen.getAllByRole("button")) expect(one).toBeDisabled()
    expect(run).toHaveBeenCalledOnce()

    act(() => account.ask(null))
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull())
  })

  it("then goes on with the sign-in, as if it had not asked", async () => {
    const { account } = await ask()
    act(() => account.ask(null))
    await dialog(/^Ajouter les données/)
    expect(names(account)).toEqual(["beginJoin"])
  })

  it("asks again with the new number, which a second press does not confirm", async () => {
    const remove = answers(
      { status: "ask", unsent: 2 },
      { status: "ask", unsent: null },
      { status: "done" },
    )
    await ask({ remove })
    await press(REMOVE)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /^2 modifications/,
    )
    await waitFor(() =>
      expect(document.activeElement).toContainElement(
        screen.getByRole("alert"),
      ),
    )
    await userEvent.keyboard("{Enter}")
    expect(remove).toHaveBeenCalledOnce()

    await press(ANYWAY)
    await screen.findByText(/^Nous ne savons pas/)
    await press(ANYWAY)
    expect(remove.mock.calls).toEqual([[0], [2], [null]])
  })

  it.each([CANCEL, REMOVE])(
    "says that nothing changed when [%s] did nothing",
    async (name) => {
      const answer = answers({ status: "failed" }, { status: "done" })
      await ask({ cancel: () => answer(0), remove: answer })
      await press(name)
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Cela n’a pas abouti. Rien n’a changé. Réessayez.",
      )
      await press(name)
      expect(answer).toHaveBeenCalledTimes(2)
    },
  )

  it("goes on with a removal that stopped halfway", async () => {
    const remove = answers({ status: "notCleaned" }, { status: "done" })
    const cancel = answers({ status: "failed" })
    await ask({ unsent: 2, remove, cancel: () => cancel(0) })
    await press(ANYWAY)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Des données sont peut-être encore dans ce navigateur. Réessayez.",
    )
    expect(button("Réessayer")).toBeEnabled()
    await press(CANCEL)
    await screen.findByText(/^Cela n’a pas abouti/)
    // A part is gone: this is not true any more, whatever comes next.
    expect(screen.queryByText(/^Rien n’est retiré/)).toBeNull()
    await press(ANYWAY)
    expect(remove.mock.calls).toEqual([[2], [2]])
  })

  it("can be used again after something broke", async () => {
    const failed = vi.spyOn(toast, "error")
    const remove = answers()
    remove.mockRejectedValueOnce(new Error("blocked"))
    await ask({ remove })
    await press(REMOVE)
    await waitFor(() => expect(failed).toHaveBeenCalledOnce())
    await waitFor(() => expect(button(REMOVE)).toBeEnabled())
    expect(button(CANCEL)).toBeEnabled()
    // Nobody knows how far the removal went.
    expect(screen.queryByText(/^Rien n’est retiré/)).toBeNull()
  })

  it("takes the place of a calendar that was on screen", async () => {
    const account = open({ state: STATES.upToDate })
    await press(/^Compte et synchronisation/, "menuitem")
    await dialog("Compte et synchronisation")
    act(() => account.ask(makeQuestion()))
    const page = within(await gonePage(TITLE))
    expect(page.getAllByRole("button")).toHaveLength(2)
    act(() => account.ask(null))
    await menuItem()
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
