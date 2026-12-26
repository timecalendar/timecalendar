import "fake-indexeddb/auto"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sessionFixtures } from "@/lib/session/testing/sessionFixtures"
import {
  deleteElsewhere,
  identityOf,
  newWorld,
  openJoined,
  openPage,
  personOf,
  server,
  signInBrowser,
  world,
} from "@/modules/account/testing/accountBrowser"
import { readSignedIn } from "@/modules/sync/session/accountMarker"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import { readBrowserStorage } from "@/modules/sync/testing/browserStorage"
import { renderWithProviders } from "@/test/render"
import { signOut } from "../data/accountDeletion.server"
import { deleteAccountFn, signOutFn } from "../data/accountDeletionServerFns"
import * as thisBrowser from "../data/thisBrowser"
import { AccountDeletionPage } from "./AccountDeletionPage"

// The page of a deletion, in a browser that keeps an account: it shows nothing of
// it, and must not leave it to the next student.

vi.mock("../data/accountDeletionServerFns", () => ({
  cancelDeletionFn: vi.fn(),
  deleteAccountFn: vi.fn(),
  signOutFn: vi.fn(),
}))

const ID = "0d521f3a-6f0e-4c1c-9d0a-3a7c1f0f8a11"
/** Our server did its work, and its answer is on its way. */
let answering = Promise.resolve()
const openSignOut = vi.spyOn(thisBrowser, "openSignOut")

/** The page for A, whom Apple confirmed when they come to delete. */
async function open(name: string, isAppleConfirmed: boolean, session?: string) {
  const { sessions, signedIn } = sessionFixtures()
  const person = personOf(name)
  const id = await sessions.start(signedIn(person), true, null)
  vi.mocked(signOutFn).mockImplementation(async ({ data }) => {
    const result = await signOut(sessions, id, data.person)
    if (result === "signedOut") server.session = null
    await answering
    return result
  })
  vi.mocked(deleteAccountFn).mockImplementation(async () => {
    deleteElsewhere(name)
    server.session = null
    await answering
    return { status: "deleted", apple: "withdrawn" }
  })
  renderWithProviders(
    <AccountDeletionPage
      lang="en"
      state={{
        status: "signedIn",
        person,
        session: session ?? readSignedIn()?.signIn ?? "the-session",
        address: identityOf(name).address,
        isAppleConfirmed,
        account: { status: "open", id: ID },
      }}
    />,
    { route: "/" },
  )
  return userEvent.setup()
}
const pressSignOut = async (name = "A", session?: string) => {
  const user = await open(name, false, session)
  await user.click(await screen.findByRole("button", { name: "Sign out" }))
}
const pressDelete = async (name = "A", session?: string) => {
  const user = await open(name, true, session)
  const dialog = within(await screen.findByRole("dialog"))
  await user.click(dialog.getByText("Delete my account"))
  return user
}
const openWithNote = async (keep = true) => {
  const page = await openJoined("A", { keep })
  await page.note("Algo", "Of A")
  await page.client.syncNow()
  return page
}

beforeEach(async () => {
  installBrowserLocks()
  openSignOut.mockReset()
  vi.mocked(signOutFn).mockReset()
  await newWorld()
})
afterEach(newWorld)

describe.each([
  ["a sign-out", pressSignOut, /You are signed out/],
  ["a deletion", pressDelete, /Account deleted/],
] as const)("the answer to %s", (_, ask, said) => {
  beforeEach(async () => {
    await (await openWithNote(false)).close()
  })

  it("takes the sign-in that it was about out of this browser", async () => {
    await ask()
    await screen.findByText(said)
    expect(readSignedIn()).toBeNull()
  })

  it("takes out the sign-in of now when the page is from an older one", async () => {
    const old = readSignedIn()!.signIn
    signInBrowser("A", false)
    const tab = await openPage()
    await tab.account.session.join()
    await tab.client.syncNow()
    expect(tab.notes()).toEqual(["Of A"])
    await ask("A", old)
    await screen.findByText(said)
    expect(readSignedIn()).toBeNull()
    // The next person looks at the calendar, without network.
    server.isOnline = false
    await tab.state().account?.check()
    expect(tab.notes()).toEqual([])
  })

  it.each([
    ["the next student", "B"],
    ["the same student", "A"],
  ])("leaves %s signed in when it comes late", async (_who, next) => {
    const answer = Promise.withResolvers<void>()
    answering = answer.promise
    await ask()
    await waitFor(() => expect(server.session).toBeNull())
    signInBrowser(next)
    const later = readSignedIn()
    answer.resolve()
    await screen.findByText(said)
    expect(later?.person).toBe(personOf(next))
    expect(readSignedIn()).toEqual(later)
  })
})

describe("signing out", () => {
  it("goes to the question of the calendar, which removes the account", async () => {
    await (await openWithNote()).close()
    await pressSignOut()
    await waitFor(() => expect(openSignOut).toHaveBeenCalledOnce())
    expect(signOutFn).not.toHaveBeenCalled()
    expect(server.session?.person).toBe("A")
    expect(screen.queryByText(/You are signed out/)).toBeNull()
  })

  it("ends the session alone when the account kept is not theirs", async () => {
    await (await openWithNote()).close()
    signInBrowser("B")
    await pressSignOut("B")
    await screen.findByText(/You are signed out/)
    expect(openSignOut).not.toHaveBeenCalled()
    expect(server.session).toBeNull()
  })

  it("ends the session alone when this browser keeps nothing", async () => {
    await (await openWithNote(false)).close()
    await pressSignOut()
    await screen.findByText(/You are signed out/)
    expect(openSignOut).not.toHaveBeenCalled()
    expect((await openPage()).notes()).toEqual([])
  })

  it("does not say that it is done when it cannot tell", async () => {
    await (await openWithNote()).close()
    const opening = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("No database")
    })
    await pressSignOut()
    await screen.findByText(/Signing out did not go through/)
    expect(server.session?.person).toBe("A")
    opening.mockRestore()
  })
})

describe("a deletion", () => {
  it("takes the account out of this browser before it is said", async () => {
    await (await openWithNote()).close()
    await pressDelete()
    await screen.findByText("Account deleted.")
    expect(screen.queryByText(/may still be in this browser/)).toBeNull()
    const stored = await readBrowserStorage()
    expect(stored).not.toContain("Of A")
    expect(stored).not.toContain(personOf("A"))
    // Nobody has to ask our server about it any more.
    world.calls = []
    const next = await openPage()
    expect(next.notes()).toEqual([])
    expect(world.calls).not.toContain("wasAccountDeleted")
  })

  it("is said in the other pages, with their edits that are lost", async () => {
    const page = await openWithNote()
    world.losesEdits = true
    await page.note("Compta", "Not sent")
    // The page of the deletion is another one, with its own code.
    vi.resetModules()
    await pressDelete()
    await screen.findByText("Account deleted.")
    await waitFor(() =>
      expect(page.account.session.left.get()).toMatchObject({
        because: "deleted",
        lost: 1,
      }),
    )
    expect(page.notes()).toEqual([])
  })

  it("leaves the account of somebody else", async () => {
    await (await openWithNote()).close()
    world.model.startAccount(personOf("B"), { person: personOf("B") })
    signInBrowser("B")
    await pressDelete("B")
    await screen.findByText("Account deleted.")
    expect(await readBrowserStorage()).toContain("Of A")
  })

  it("says when some of it can still be here, and tries again", async () => {
    await (await openWithNote()).close()
    const opening = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("No database")
    })
    const user = await pressDelete()
    await screen.findByText("Account deleted.")
    screen.getByText("Some data of this account may still be in this browser.")
    opening.mockRestore()
    await user.click(await screen.findByRole("button", { name: "Try again" }))
    await waitFor(() =>
      expect(screen.queryByText(/may still be in this browser/)).toBeNull(),
    )
    expect(await readBrowserStorage()).not.toContain("Of A")
  })
})
