import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { OFFERS, STATES } from "@timecalendar/client-core/sync/testing"
import type { NamedOffer } from "@timecalendar/client-core/sync"
import { beforeEach, describe, expect, it } from "vitest"
import {
  useWorkspaceStore,
  workspaceActions,
} from "@/modules/calendar/store/calendarStore"
import {
  makeEventData,
  openTestWorkspace,
} from "@/modules/calendar/testing/workspace"
import { dialog, open, openSheet, press, reload } from "../testing/accountTests"

const TEXT = "Rendre le TP avant midi"
const algo = { ...makeEventData({ title: "Algo TD" }), calendarId: "none" }

/** What waits: the tasks of this browser, by their real ids. */
const waiting = () => {
  const list = useWorkspaceStore
    .getState()
    .tasks.map(({ id }) => ({ kind: "task", record: id }))
  return { waiting: list, refused: [], count: list.length }
}

const mustUpdate = (keeps: "nothing" | "device") =>
  open({
    state: { ...STATES.updateRequired, keeps },
    notInAccount: waiting(),
  })

const reloadButton = (question: HTMLElement) =>
  within(question).getByRole("button", { name: "Recharger" })
const bin = (question: HTMLElement) =>
  within(question).queryByTestId("DeleteOutlineRoundedIcon")

beforeEach(async () => {
  await openTestWorkspace()
  await workspaceActions.addTask(algo, TEXT)
})

describe("reloading for a new version", () => {
  it("says first what a temporary session would lose, and copies its texts", async () => {
    mustUpdate("nothing")
    await openSheet()
    await press("Recharger")
    const question = await dialog("Recharger")
    expect(await within(question).findByRole("alert")).toHaveTextContent(
      "1 modification n’est pas dans votre compte. Si vous continuez, elle sera perdue.",
    )
    expect(question).toHaveTextContent(TEXT)
    expect(reloadButton(question)).toContainElement(bin(question))
    // It gives a clipboard to the page.
    userEvent.setup()
    await press("Copier les textes")
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toBe(TEXT),
    )
    expect(reload).not.toHaveBeenCalled()

    await press("Recharger")
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })

  it("shows no bin when nothing is left to lose", async () => {
    const account = mustUpdate("nothing")
    account.client.prepareSignOut = () =>
      Promise.resolve({
        ...waiting(),
        waiting: [],
        count: 0,
        offered: [],
        revision: 1,
      })
    await openSheet()
    await press("Recharger")
    const question = await dialog("Recharger")
    await waitFor(() => expect(reloadButton(question)).toBeEnabled())
    expect(bin(question)).not.toBeInTheDocument()
  })

  it("asks again when an edit was made meanwhile", async () => {
    const account = mustUpdate("nothing")
    await openSheet()
    await press("Recharger")
    const question = within(await dialog("Recharger"))
    await question.findByText(/^1 modification/)
    await workspaceActions.addTask(algo, "Relire le cours")
    account.client.show({ notInAccount: waiting() })
    await press("Recharger")
    await question.findByText(/^2 modifications/)
    await waitFor(() => expect(question.getByRole("alert")).toHaveFocus())
    await userEvent.keyboard("{Enter}")
    expect(reload).not.toHaveBeenCalled()
  })

  it.each([
    ["offline, with an edit that waits", waiting],
    [
      "with an edit that the account refused",
      () => ({ ...waiting(), waiting: [], refused: waiting().waiting }),
    ],
  ])("asks once when only a sync ran meanwhile, %s", async (_, left) => {
    const account = open({
      state: { ...STATES.updateRequired, keeps: "nothing" },
      notInAccount: left(),
    })
    // Like the real client: it sends first, which changes the revision.
    const { prepareSignOut } = account.client
    account.client.prepareSignOut = () => {
      account.client.show({ notInAccount: left() })
      return prepareSignOut()
    }
    await openSheet()
    await press("Recharger")
    await within(await dialog("Recharger")).findByText(/^1 modification/)
    await press("Recharger")
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })

  const offering = (offers: readonly NamedOffer[] = OFFERS) =>
    open({
      state: {
        ...STATES.updateRequired,
        keeps: "nothing",
        waiting: 0,
        refused: 0,
      },
      offers,
    })

  it("asks once for the texts still offered, when nothing else is left", async () => {
    const account = offering()
    const { prepareSignOut } = account.client
    account.client.prepareSignOut = () => {
      account.client.show({ offers: OFFERS })
      return prepareSignOut()
    }
    await openSheet()
    await press("Recharger")
    const question = await dialog("Recharger")
    await within(question).findByText(/^2 modifications/)
    expect(question).toHaveTextContent("Rendre le TP avant midi")
    expect(reload).not.toHaveBeenCalled()
    await press("Recharger")
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })

  it("asks again for a text offered since", async () => {
    const account = offering(OFFERS.slice(0, 1))
    await openSheet()
    await press("Recharger")
    const question = within(await dialog("Recharger"))
    await question.findByText(/^1 modification/)
    account.client.show({ offers: OFFERS })
    await press("Recharger")
    await question.findByText(/^2 modifications/)
    expect(reload).not.toHaveBeenCalled()
    await press("Recharger")
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })

  it("asks nothing when nothing is left", async () => {
    offering([])
    await openSheet()
    await press("Recharger")
    expect(reload).toHaveBeenCalledOnce()
    expect(screen.getAllByRole("dialog")).toHaveLength(1)
  })

  it("asks nothing when this browser keeps the edits", async () => {
    mustUpdate("device")
    await openSheet()
    await press("Recharger")
    expect(reload).toHaveBeenCalledOnce()
    expect(screen.getAllByRole("dialog")).toHaveLength(1)
  })
})
