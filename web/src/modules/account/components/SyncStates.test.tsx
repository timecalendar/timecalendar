import type { SyncState } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { menuItem, open, openSheet } from "../testing/accountTests"

// What the account screen and the sidebar say of each state.

const PAUSED =
  "Synchronisation en pause. Vos modifications restent dans ce navigateur."
const LIMIT =
  "Cette session dure 12 heures au plus. Ce qui n’est pas envoyé d’ici là sera perdu."
const { sessionEnded, notStarted, updateRequired, upToDate } = STATES

describe("the line of the sidebar", () => {
  it.each([
    ["the session ended", sessionEnded, PAUSED],
    ["nothing waits either", { ...sessionEnded, waiting: 0 }, PAUSED],
    ["our server lost the account", notStarted, PAUSED],
    ["the page is too old", updateRequired, PAUSED],
    [
      "nothing is kept here",
      { ...updateRequired, keeps: "nothing" },
      "Pas encore envoyé. Gardez cette page ouverte.",
    ],
    [
      "nothing is kept nor waits",
      { ...notStarted, keeps: "nothing" },
      "Session temporaire. Rien n’est gardé sur cet ordinateur.",
    ],
  ] as const)(
    "says that the sync is paused when %s",
    async (_, state, text) => {
      open({ state: state satisfies SyncState })
      await menuItem()
      expect(document.querySelector("main")).toHaveTextContent(text)
      expect(document.querySelector("main")).not.toHaveTextContent(
        /Enregistré dans/,
      )
    },
  )
})

describe("the 12 hours of a session, with the box unticked", () => {
  it.each([
    ["an edit waits", { ...STATES.offline, keeps: "nothing" }, true],
    ["an item was refused", { ...STATES.itemsRefused, keeps: "nothing" }, true],
    ["all is sent", { ...upToDate, keeps: "nothing" }, false],
    ["the box is ticked", STATES.offline, false],
    ["the browser blocks", { ...STATES.offline, keeps: "blocked" }, false],
  ] as const)("are said when %s: %s", async (_, state, isSaid) => {
    open({ state })
    const sheet = await openSheet()
    expect(sheet.textContent.includes(LIMIT)).toBe(isSaid)
  })
})

it.each([
  ["device", "Elles sont toujours ici. Reprenez la synchronisation"],
  [
    "nothing",
    "Elles sont toujours sur cette page. Gardez-la ouverte, et reprenez la synchronisation pour les remettre dans votre compte.",
  ],
] as const)(
  "says where the data is when our server lost the account: %s",
  async (keeps, text) => {
    open({ state: { ...notStarted, keeps } })
    expect(await openSheet()).toHaveTextContent(text)
  },
)

it("asks for the student of this browser again when the session ended", async () => {
  open({ state: sessionEnded })
  const link = within(await openSheet()).getByRole("link", {
    name: "Se reconnecter",
  })
  expect(link.getAttribute("href")).toMatch(/-again$/)
})
