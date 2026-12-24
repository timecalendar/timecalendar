import { screen, waitFor } from "@testing-library/react"
import { OFFERS, STATES } from "@timecalendar/client-core/sync/testing"
import { describe, expect, it } from "vitest"
import { names, open, openSheet, press } from "../testing/accountTests"

describe("one line above the calendar", () => {
  it("restores the text, then the next line comes", async () => {
    const account = open({ state: STATES.upToDate, offers: OFFERS })
    await screen.findByText(
      "« Dentiste » a été supprimé, mais vous l’aviez modifié sur un autre appareil.",
    )
    await press("Restaurer")
    await screen.findByText(
      "« Rendre le TP avant midi » a été supprimé sur un autre appareil.",
    )
    expect(screen.getByRole("main")).toHaveFocus()
    await press("Fermer")
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(names(account)).toEqual(["restoreOffer", "closeOffer"])
    // Closed is not lost: the account screen still offers it.
    expect(await openSheet()).toHaveTextContent("Rendre le TP avant midi")
  })

  it("says once that the account was deleted elsewhere", async () => {
    const account = open({
      state: { status: "accountDeleted", isDataKept: false, setAside: null },
    })
    await screen.findByText(
      "Ce compte a été supprimé. Ses données ont été retirées de ce navigateur.",
    )
    await press("Fermer")
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(names(account)).toEqual(["closeAccountDeleted"])
  })
})

describe("closing the tab", () => {
  const asks = () => {
    const event = new Event("beforeunload", { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }

  it.each([
    ["nothing", STATES.waiting, true],
    ["blocked", STATES.waiting, true],
    ["nothing", STATES.itemsRefused, true],
    ["nothing", STATES.sessionEnded, true],
    ["nothing", STATES.upToDate, false],
    ["device", STATES.waiting, false],
    ["device", STATES.upToDate, false],
  ] as const)(
    "with %s kept and %o, asks first: %s",
    (keeps, state, expected) => {
      open({ state: { ...state, keeps } })
      expect(asks()).toBe(expected)
    },
  )

  it("stops asking once everything is sent", async () => {
    const { client } = open({ state: { ...STATES.waiting, keeps: "nothing" } })
    client.show({ state: { ...STATES.upToDate, keeps: "nothing" } })
    await screen.findAllByText(/^Session temporaire\./)
    expect(asks()).toBe(false)
  })
})
