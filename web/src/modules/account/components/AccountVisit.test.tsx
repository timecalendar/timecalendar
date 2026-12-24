import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import TextField from "@mui/material/TextField"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  SHEETS,
  STATES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { Toaster } from "@timecalendar/design/components"
import { useState } from "react"
import { toast } from "sonner"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useToast } from "@/lib/useToast"
import { createTestQueryClient, renderWithProviders } from "@/test/render"
import { AccountPlaces } from "../testing/AccountPlaces"
import { dialog, gonePage, press } from "../testing/accountTests"
import { type FakeAccount, makeAccount } from "../testing/fakeAccount"

const NAME = "Calendrier renommé en « Alpha »"
const LATE = "Calendrier renommé en « Beta »"

/** What a person can leave on the page: a text, a menu, answers on their way. */
function Calendar({ answer }: { answer: Promise<void> }) {
  const messages = useToast()
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  return (
    <>
      <TextField label="Rechercher" />
      <button
        type="button"
        onClick={() => {
          messages.success(NAME)
          void answer.then(() => messages.success(LATE))
        }}
      >
        Renommer
      </button>
      <button type="button" onClick={(event) => setMenu(event.currentTarget)}>
        Options
      </button>
      <Menu open={menu !== null} anchorEl={menu}>
        <MenuItem>Options de Alpha</MenuItem>
      </Menu>
    </>
  )
}

const setUp = (scene: Partial<StandInScene>) => {
  const account = makeAccount(scene)
  const answer = Promise.withResolvers<void>()
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(["calendars"], "Alpha")
  renderWithProviders(
    <>
      <AccountPlaces account={account}>
        <Calendar answer={answer.promise} />
      </AccountPlaces>
      <Toaster />
    </>,
    { queryClient },
  )
  return { account, answer, queryClient }
}
const search = () => screen.findByRole("textbox", { name: "Rechercher" })

const leaveTraces = async () => {
  await userEvent.type(await search(), "dentiste")
  await userEvent.click(screen.getByRole("button", { name: "Renommer" }))
  await screen.findByText(NAME)
  await userEvent.click(screen.getByRole("button", { name: "Options" }))
  await screen.findByRole("menuitem", { name: "Options de Alpha" })
}

const alphaMenu = () =>
  screen.queryByRole("menuitem", { name: "Options de Alpha" })

beforeEach(() => {
  vi.restoreAllMocks()
  toast.dismiss()
})

describe("what a person leaves on the page", () => {
  it.each([
    [
      "somebody else signs in",
      ({ client }: FakeAccount) =>
        client.show({ state: { status: "otherAccount" } }),
      "Un autre compte est connecté",
      "Ouvrir le calendrier",
    ],
    [
      "another tab signs out",
      ({ client }: FakeAccount) => client.show({ state: STATES.signedOut }),
      "Vous êtes déconnecté.",
      "Terminé",
    ],
  ])("goes when %s", async (_, leave, title, button) => {
    const { account, answer, queryClient } = setUp({ state: STATES.upToDate })
    await leaveTraces()
    leave(account)
    await gonePage(title)
    await waitFor(() => expect(screen.queryByText(NAME)).toBeNull())
    expect(alphaMenu()).toBeNull()
    expect(queryClient.getQueryData(["calendars"])).toBeUndefined()

    const shown = vi.spyOn(toast, "success")
    answer.resolve()
    await answer.promise
    await press(button)
    expect(await search()).toHaveValue("")
    expect(shown).not.toHaveBeenCalled()
    expect(screen.queryByText(LATE)).toBeNull()
  })

  it("goes when the page of somebody else follows at once", async () => {
    const { account } = setUp({ state: STATES.upToDate })
    await leaveTraces()
    // Both before a render: only the subscription sees the first one.
    account.client.show({ state: STATES.signedOut })
    account.client.show({ state: STATES.upToDate })
    await waitFor(() => expect(screen.queryByText(NAME)).toBeNull())
    expect(await search()).toHaveValue("")
    expect(alphaMenu()).toBeNull()
  })

  it("stays while the same person signs in, or signs in again", async () => {
    const { account } = setUp({
      state: STATES.signedOut,
      joinStep: { step: "ask", sheet: SHEETS.full },
    })
    await userEvent.type(await search(), "dentiste")
    for (const state of [
      STATES.joining,
      STATES.upToDate,
      STATES.sessionEnded,
      STATES.upToDate,
    ])
      account.client.show({ state })
    await screen.findAllByText(/^Enregistré dans votre compte/)
    expect(await search()).toHaveValue("dentiste")
  })

  it("closes the dialogs of the account too", async () => {
    const { account } = setUp({ state: STATES.upToDate })
    await press(/^Compte et synchronisation/, "menuitem")
    await press("Supprimer mon compte")
    await dialog("Supprimer votre compte ?")
    account.client.show({ state: { status: "otherAccount" } })
    await gonePage("Un autre compte est connecté")
    account.client.show({ state: STATES.signedOut })
    await press("Ouvrir le calendrier")
    await search()
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
