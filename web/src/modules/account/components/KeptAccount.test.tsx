import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { SHEETS, STATES } from "@timecalendar/client-core/sync/testing"
import { describe, expect, it, vi } from "vitest"
import type { KeptAccountAnswer } from "@/modules/sync/session/accountSession"
import type { KeptAccountQuestion } from "../data/accountSource"
import { gonePage, names, open, press, reload } from "../testing/accountTests"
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
      "Pour continuer, retirez d’abord de ce navigateur les données de l’autre compte. L’autre compte ne change pas.",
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

  it("shows a bin only on the answer that loses something", async () => {
    const { page } = await ask()
    expect(page.querySelector("button svg")).toBeNull()
  })

  it("shows a bin when edits would be lost", async () => {
    await ask({ unsent: 1 })
    expect(button(ANYWAY)).toContainElement(
      screen.getByTestId("DeleteOutlineRoundedIcon"),
    )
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
  ])("runs [%s] alone, then loads the page", async (pressed, other) => {
    const answer = Promise.withResolvers<{ status: "done" }>()
    const cancel = vi.fn(() => answer.promise.then(() => undefined))
    const remove = vi.fn(() => answer.promise)
    const { account } = await ask({ cancel, remove })
    await press(pressed)
    expect(button(other)).toBeDisabled()
    expect(reload).not.toHaveBeenCalled()
    await act(async () => {
      answer.resolve({ status: "done" })
      await answer.promise
    })
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    // The page is still here for a moment: nothing can be pressed in it.
    for (const one of screen.getAllByRole("button")) expect(one).toBeDisabled()
    expect(cancel.mock.calls.length + remove.mock.calls.length).toBe(1)
    expect(names(account)).toEqual([])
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

  it("says that nothing changed when [Retirer] did nothing", async () => {
    const remove = answers({ status: "failed" }, { status: "done" })
    await ask({ remove })
    await press(REMOVE)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cela n’a pas abouti. Rien n’a changé. Réessayez.",
    )
    expect(reload).not.toHaveBeenCalled()
    await press(REMOVE)
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })

  it("goes on with a removal that stopped halfway", async () => {
    const remove = answers({ status: "notCleaned" }, { status: "done" })
    await ask({ unsent: 2, remove })
    await press(ANYWAY)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Des données sont peut-être encore dans ce navigateur. Réessayez.",
    )
    // A part is gone: this is not true any more.
    expect(screen.queryByText(/^Rien n’est retiré/)).toBeNull()
    expect(button(CANCEL)).toBeEnabled()
    await press("Réessayer")
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    expect(remove.mock.calls).toEqual([[2], [2]])
  })
})
