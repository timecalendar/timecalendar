import TextField from "@mui/material/TextField"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  IDENTITIES,
  NOT_IN_ACCOUNT,
  SHEETS,
  STATES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { Toaster } from "@timecalendar/design/components"
import { useEffect } from "react"
import { toast } from "sonner"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useToast } from "@/lib/useToast"
import { renderWithProviders } from "@/test/render"
import type { AccountSession } from "../data/accountSource"
import { AccountPlaces } from "../testing/AccountPlaces"
import {
  dialog,
  gonePage,
  names,
  openSheet,
  press,
} from "../testing/accountTests"
import { type FakeAccount, makeAccount } from "../testing/fakeAccount"

// Lea signs out and Noe signs in, both in another tab, before this one draws:
// the account is another one, with no empty page between them.

const end = vi.fn(() => Promise.resolve())
const LEA = "lea.m@example.fr"
const NOE = "noe.b@example.fr"
const noe = (
  scene: Partial<StandInScene> = { state: STATES.upToDate },
  session: Partial<AccountSession> = {},
) =>
  makeAccount(scene, {
    id: "session-of-noe",
    identity: { ...IDENTITIES.google, person: "noe", address: NOE },
    end,
    ...session,
  })

/** The messages of the visit on screen. */
const said: { by: ReturnType<typeof useToast> | null } = { by: null }
function Calendar() {
  const toasts = useToast()
  useEffect(() => {
    said.by = toasts
  }, [toasts])
  return <TextField label="Rechercher" />
}
const show = (first: FakeAccount) => {
  const page = (account: FakeAccount) => (
    <>
      <AccountPlaces account={account}>
        <Calendar />
      </AccountPlaces>
      <Toaster />
    </>
  )
  const { rerender } = renderWithProviders(page(first))
  return (next: FakeAccount) => rerender(page(next))
}
const search = () => screen.findByRole("textbox", { name: "Rechercher" })

/** Nothing of the first session acts on the second one, or ends it. */
const expectUntouched = (account: FakeAccount) => {
  expect(names(account)).toEqual([])
  expect(end).not.toHaveBeenCalled()
  expect(screen.queryByRole("dialog")).toBeNull()
}

beforeEach(() => {
  vi.restoreAllMocks()
  end.mockClear()
  toast.dismiss()
})

describe("another session in the place of the first one", () => {
  it("takes the question of joining, its names and its messages away", async () => {
    const replace = show(
      makeAccount(
        {
          state: STATES.joining,
          joinStep: { step: "ask", sheet: SHEETS.full },
        },
        { arrival: "signedIn" },
      ),
    )
    expect(await dialog(/^Ajouter les données/)).toHaveTextContent("L3 Info")
    const ofLea = said.by!
    const second = noe()
    replace(second)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    act(() => ofLea.success("L3 Info renommé"))

    const sheet = await openSheet()
    expect(sheet).toHaveTextContent(NOE)
    expect(document.body).not.toHaveTextContent(LEA)
    expect(document.body).not.toHaveTextContent("L3 Info")
    expect(names(second)).toEqual([])
  })

  it("asks the second person their own question, once they join", async () => {
    const replace = show(
      makeAccount(
        {
          state: STATES.joining,
          joinStep: { step: "ask", sheet: SHEETS.full },
        },
        { arrival: "signedIn" },
      ),
    )
    await dialog(/^Ajouter les données/)
    const second = noe(
      {
        state: STATES.joining,
        joinStep: { step: "ask", sheet: SHEETS.bothEmpty },
      },
      { arrival: "signedIn" },
    )
    replace(second)
    await waitFor(() => expect(names(second)).toEqual(["beginJoin"]))
    const question = await screen.findByRole("dialog")
    await waitFor(() => expect(question).toHaveTextContent(NOE))
    expect(question).not.toHaveTextContent("L3 Info")
  })

  it("takes the messages, and what was typed", async () => {
    const replace = show(makeAccount({ state: STATES.upToDate }))
    await userEvent.type(await search(), "dentiste")
    act(() => said.by!.success("Alpha renommé"))
    await screen.findByText("Alpha renommé")
    replace(noe())
    await waitFor(() => expect(screen.queryByText("Alpha renommé")).toBeNull())
    expect(await search()).toHaveValue("")
  })

  it("is not ended by the late cancellation of the first one", async () => {
    const first = makeAccount(
      { state: STATES.joining, joinStep: { step: "ask", sheet: SHEETS.full } },
      { arrival: "signedIn", end },
    )
    const answer = Promise.withResolvers<void>()
    vi.spyOn(first.client, "cancelJoin").mockReturnValue(answer.promise)
    const replace = show(first)
    await dialog(/^Ajouter les données/)
    await press("Annuler")
    const second = noe()
    replace(second)
    await act(async () => {
      answer.resolve()
      await answer.promise
    })
    expectUntouched(second)
  })

  it("is not ended by the late sign-out of the first one", async () => {
    const first = makeAccount({ state: STATES.upToDate }, { end })
    const answer = Promise.withResolvers<{ step: "done" }>()
    vi.spyOn(first.client, "signOut").mockReturnValue(answer.promise)
    const replace = show(first)
    await openSheet()
    await press("Se déconnecter")
    await dialog("Se déconnecter de ce navigateur ?")
    await press("Se déconnecter")
    const second = noe()
    replace(second)
    await act(async () => {
      answer.resolve({ step: "done" })
      await answer.promise
    })
    expectUntouched(second)
  })
})

describe("a deletion of the first session", () => {
  const erase = async (first: FakeAccount) => {
    const replace = show(first)
    await openSheet()
    await press("Supprimer mon compte")
    await dialog("Supprimer votre compte ?")
    await press("Supprimer mon compte")
    return replace
  }

  it("takes its page and its retry with it", async () => {
    const first = makeAccount({ state: STATES.upToDate })
    vi.spyOn(first.client, "accountDeleted").mockRejectedValue(
      new Error("blocked"),
    )
    const replace = await erase(first)
    await screen.findByText(/Des données sont peut-être encore/)
    const second = noe()
    replace(second)
    await search()
    expect(screen.queryByText(/Des données sont peut-être encore/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull()
    expectUntouched(second)
  })

  it("does not end the second one when the removal ends late", async () => {
    const first = makeAccount({ state: STATES.upToDate }, { end })
    const removed = Promise.withResolvers<void>()
    vi.spyOn(first.client, "accountDeleted").mockReturnValue(removed.promise)
    const replace = await erase(first)
    await gonePage("Compte et synchronisation")
    const second = noe()
    replace(second)
    await act(async () => {
      removed.resolve()
      await removed.promise
    })
    expectUntouched(second)
    expect(await search()).toBeVisible()
  })

  it.each([
    ["answers", { apple: "skipped" } as const],
    ["fails", new Error("offline")],
  ])("does nothing when our server %s late", async (_, result) => {
    const answer = Promise.withResolvers<{ apple: "skipped" }>()
    const first = makeAccount(
      { state: STATES.upToDate },
      { end, deleteAccount: () => answer.promise },
    )
    const replace = await erase(first)
    const second = noe()
    replace(second)
    await act(async () => {
      if (result instanceof Error) answer.reject(result)
      else answer.resolve(result)
      await answer.promise.catch(() => undefined)
    })
    expectUntouched(second)
    expect(names(first)).toEqual([])
  })
})

describe("the visit goes on", () => {
  it("when the same student signs in again", async () => {
    const replace = show(makeAccount({ state: STATES.sessionEnded }))
    await userEvent.type(await search(), "dentiste")
    replace(makeAccount({ state: STATES.upToDate }))
    await screen.findAllByText(/^Enregistré dans votre compte/)
    expect(await search()).toHaveValue("dentiste")
  })

  it("when a student signs in where nobody was", async () => {
    const replace = show(makeAccount({}, { id: null, identity: null }))
    await userEvent.type(await search(), "dentiste")
    replace(
      noe(
        {
          state: STATES.joining,
          joinStep: { step: "ask", sheet: SHEETS.full },
        },
        { arrival: "signedIn" },
      ),
    )
    await dialog(/^Ajouter les données/)
    expect(screen.getByLabelText("Rechercher")).toHaveValue("dentiste")
  })

  it("but not after a sign-out, when somebody else signs in", async () => {
    const replace = show(
      makeAccount({ state: STATES.upToDate, notInAccount: NOT_IN_ACCOUNT }),
    )
    await userEvent.type(await search(), "dentiste")
    replace(makeAccount({}, { id: null, identity: null }))
    replace(noe())
    const sheet = within(await openSheet())
    await sheet.findByText(new RegExp(NOE))
    await userEvent.keyboard("{Escape}")
    expect(await search()).toHaveValue("")
  })
})
