import "fake-indexeddb/auto"
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it } from "vitest"
import {
  gonePage,
  open,
  press,
  reload,
} from "../../account/testing/accountTests"
import { makeQuestion } from "../../account/testing/fakeAccount"
import {
  closeWorkspace,
  openWorkspace,
} from "../../calendar/store/calendarStore"
import { installBrowserLocks } from "../testing/browserLocks"
import { join } from "../testing/memory"
import {
  emptyBrowser,
  personOf,
  signInBrowser,
  tellTabs,
  wakeTabs,
} from "../testing/tabs"
import { readSignedIn } from "./accountMarker"
import { cleanLeft, useAccountSession } from "./accountSession"

const ADDRESS = "student-b@example.org"
const { getState, subscribe } = useAccountSession

beforeEach(() => {
  installBrowserLocks()
  window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "on" }
})
afterEach(async () => {
  cleanup()
  await closeWorkspace()
  await emptyBrowser()
})

it.each([
  ["hears the signal", tellTabs],
  ["wakes", wakeTabs],
  ["gets the focus", () => window.dispatchEvent(new Event("focus"))],
])(
  "takes the question and the address away once the page %s",
  async (_, notice) => {
    signInBrowser("A")
    await openWorkspace()
    await join(getState().account!.storage)
    await closeWorkspace()
    signInBrowser("B", false)
    await openWorkspace()
    const asked = getState().question!
    const shown = makeQuestion({
      ...asked,
      identity: { person: personOf("B"), method: "email", address: ADDRESS },
    })
    open(
      {},
      {
        question: {
          get: () => (getState().question === asked ? shown : null),
          subscribe,
        },
        left: { get: () => getState().left, subscribe, clean: cleanLeft },
      },
    )
    expect(
      await gonePage("Ce navigateur garde déjà un autre compte"),
    ).toHaveTextContent(ADDRESS)

    signInBrowser("A")
    act(() => void notice())
    await gonePage("Un autre compte est connecté")
    expect(document.body).not.toHaveTextContent(ADDRESS)
    await press("Ouvrir le calendrier")
    expect(reload).toHaveBeenCalledOnce()
    expect(readSignedIn()?.person).toBe(personOf("A"))
  },
)
