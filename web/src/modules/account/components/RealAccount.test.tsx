import "fake-indexeddb/auto"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "@/lib/i18n"
import { LEGACY_STORAGE_KEY } from "@/modules/calendar/store/legacyWorkspace"
import { readBrowserStorage } from "@/modules/sync/testing/browserStorage"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import { renderWithProviders } from "@/test/render"
import { AccountPlaces } from "../testing/AccountPlaces"
import {
  newWorld,
  openJoined,
  openPage,
  type Page,
  personOf,
  server,
  signIn,
  world,
} from "../testing/accountBrowser"

// What the dialogs promise, on the real storage and engine of the website.

const TEXTS = {
  fr: {
    menu: /^Compte et synchronisation/,
    resume: "Reprendre la synchronisation",
    doNotAdd: "Ne pas ajouter",
    kept: "Ces données sont mises de côté dans ce navigateur pendant 30 jours, puis effacées.",
    erased:
      "Rien n’est gardé dans ce navigateur : ces données seront effacées.",
    staysHere:
      "Elles restent dans ce navigateur. Vous les retrouverez après votre déconnexion.",
    done: "Terminé",
    signOut: "Se déconnecter",
    signOutAnyway: "Retirer quand même",
    question: /^Se déconnecter de ce navigateur/,
    oneLost: /^1 modification n’est pas dans votre compte/,
    putBack: /^Remettre les données d’avant/,
    signedOut: /^Vous êtes déconnecté/,
  },
  en: {
    menu: /^Account and sync/,
    resume: "Resume syncing",
    doNotAdd: "Do not add",
    kept: "This data is set aside in this browser for 30 days, then erased.",
    erased: "Nothing is kept in this browser: this data will be deleted.",
    staysHere: "It stays in this browser. You get it back after you sign out.",
    done: "Done",
    signOut: "Sign out",
    signOutAnyway: "Remove anyway",
    question: /^Sign out of this browser/,
    oneLost: /^1 change is not in your account/,
    putBack: /^Put back the data from before/,
    signedOut: /^You are signed out/,
  },
}
type Language = keyof typeof TEXTS

vi.setConfig({ testTimeout: 60_000 })

beforeEach(async () => {
  installBrowserLocks()
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => server.isOnline)
  await newWorld()
})
afterEach(async () => {
  await newWorld()
  vi.restoreAllMocks()
  await act(() => i18n.changeLanguage("fr"))
})

/** Null for a page where the student has already read the end of joining. */
const show = async (
  { account }: Page,
  language: Language = "fr",
  arrival: "signedIn" | null = null,
) => {
  await act(() => i18n.changeLanguage(language))
  const session = { ...account.session, arrival }
  renderWithProviders(<AccountPlaces account={{ ...account, session }} />)
  return TEXTS[language]
}
const press = async (name: string | RegExp, role = "button") =>
  userEvent.click(await screen.findByRole(role, { name }))
const askToSignOut = async (t: (typeof TEXTS)[Language]) => {
  await press(t.menu, "menuitem")
  await press(t.signOut)
  return screen.findByRole("dialog", { name: t.question })
}
/** Whether the browser asks before the tab closes. */
const isLeavingAsked = () =>
  !window.dispatchEvent(new Event("beforeunload", { cancelable: true }))

/** Our server lost the account: this browser alone still has the note. */
async function openLost(keep: boolean) {
  world.model.backUp()
  const page = await openJoined("A", { keep })
  await page.note("Réseaux", "Only here")
  await page.client.syncNow()
  expect(world.model.restore(0)).toBe(true)
  await page.client.syncNow()
  expect(page.status()).toBe("notStarted")
  return page
}

describe("[Do not add] after our server lost the account", () => {
  /** [Resume], [Do not add] and the end, with what the button said. */
  const refuse = async (page: Page, t: (typeof TEXTS)[Language]) => {
    await press(t.menu, "menuitem")
    await press(t.resume)
    const button = await screen.findByRole("button", { name: t.doNotAdd })
    const hint = document.getElementById(
      button.getAttribute("aria-describedby")!,
    )!.textContent
    await userEvent.click(button)
    await press(t.done)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(page.notes()).toEqual([])
    return hint
  }

  it.each(["fr", "en"] as const)(
    "says that nothing is kept with the box unticked, then counts it no more: %s",
    async (language) => {
      const page = await openLost(false)
      const t = await show(page, language)
      expect(await refuse(page, t)).toBe(t.erased)
      expect(await readBrowserStorage()).not.toContain("Only here")
      expect(isLeavingAsked()).toBe(false)

      const question = within(await askToSignOut(t))
      const leave = await question.findByRole("button", { name: t.signOut })
      await waitFor(() => expect(leave).toBeEnabled())
      expect(question.queryByRole("alert")).toBeNull()
      expect(question.queryByRole("button", { name: t.putBack })).toBeNull()
      await userEvent.click(leave)
      await screen.findByRole("heading", { name: t.signedOut })
      expect(page.account.session.left.get()).toMatchObject({ lost: 0 })
    },
  )

  it("still counts an edit that was not sent, with the box unticked", async () => {
    const page = await openLost(false)
    const t = await show(page)
    await refuse(page, t)
    world.losesEdits = true
    await act(() => page.note("Algo", "Not sent"))
    await waitFor(() => expect(isLeavingAsked()).toBe(true))
    const question = within(await askToSignOut(t))
    await question.findByText(t.oneLost)
    question.getByRole("button", { name: t.signOutAnyway })
  })

  it.each(["fr", "en"] as const)(
    "keeps it 30 days with the box ticked, counts it and puts it back: %s",
    async (language) => {
      const page = await openLost(true)
      const t = await show(page, language)
      expect(await refuse(page, t)).toBe(t.kept)
      expect(await readBrowserStorage()).toContain("Only here")

      const question = within(await askToSignOut(t))
      await question.findByText(t.oneLost)
      question.getByRole("button", { name: t.signOutAnyway })
      await press(t.putBack)
      await screen.findByRole("heading", { name: t.signedOut })
      await page.close()
      expect((await openPage()).notes()).toEqual(["Only here"])
    },
  )
})

describe("[Do not add] in a browser that blocks its database", () => {
  const BLOCK = JSON.stringify({
    subjects: { Algo: { rawTitle: "Algo", note: "Of before" } },
  })

  it.each(["fr", "en"] as const)(
    "says that the calendar of the old version comes back, and it does: %s",
    async (language) => {
      localStorage.setItem(LEGACY_STORAGE_KEY, BLOCK)
      vi.spyOn(indexedDB, "open").mockImplementation(() => {
        throw new DOMException("blocked", "InvalidStateError")
      })
      vi.spyOn(console, "error").mockImplementation(() => {})
      const page = await signIn("A")
      const t = await show(page, language, "signedIn")
      const button = await screen.findByRole("button", { name: t.doNotAdd })
      expect(button).toHaveAccessibleDescription(t.staysHere)
      await userEvent.click(button)
      await press(t.done)
      expect(page.notes()).toEqual([])
      const question = within(await askToSignOut(t))
      const leave = await question.findByRole("button", { name: t.signOut })
      await waitFor(() => expect(leave).toBeEnabled())
      await userEvent.click(leave)
      await screen.findByRole("heading", { name: t.signedOut })
      await page.close()
      expect((await openPage()).notes()).toEqual(["Of before"])
    },
  )
})

describe("signing out with an edit that was not sent", () => {
  const signInAgain = (question: HTMLElement) =>
    within(question).findByRole("link", { name: "Se reconnecter" })
  const expectNoRetry = async (question: HTMLElement) => {
    // The long session is for this student alone.
    expect((await signInAgain(question)).getAttribute("href")).toContain(
      `stay=${personOf("A")}`,
    )
    const buttons = within(question)
    expect(buttons.queryByRole("button", { name: "Réessayer" })).toBeNull()
    buttons.getByRole("button", { name: TEXTS.fr.signOutAnyway })
    buttons.getByRole("button", { name: "Annuler" })
  }

  it("offers to sign in again when the session has ended", async () => {
    const page = await openJoined("A")
    server.session = null
    await page.note("Réseaux", "Not sent")
    await page.client.syncNow()
    await waitFor(() => expect(page.status()).toBe("sessionEnded"))
    const question = await askToSignOut(await show(page))
    await within(question).findByText(TEXTS.fr.oneLost)
    await expectNoRetry(question)
  })

  it("offers it too when the session ends during the question", async () => {
    const page = await openJoined("A")
    world.losesEdits = true
    await page.note("Réseaux", "Not sent")
    const question = await askToSignOut(await show(page))
    const retry = await within(question).findByRole("button", {
      name: "Réessayer",
    })
    await waitFor(() => expect(retry).toBeEnabled())
    expect(within(question).queryByRole("link")).toBeNull()

    world.losesEdits = false
    server.session = null
    await userEvent.click(retry)
    await expectNoRetry(question)
    // The retry ends after the link is there, and must not outlive this file.
    const leave = within(question).getByRole("button", {
      name: TEXTS.fr.signOutAnyway,
    })
    await waitFor(() => expect(leave).toBeEnabled())
    within(question).getByText(TEXTS.fr.oneLost)
    expect(page.notes()).toEqual(["Not sent"])
  })
})
