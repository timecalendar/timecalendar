import { screen, waitFor, within } from "@testing-library/react"
import type { RefusedItem } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { describe, expect, it, vi } from "vitest"
import { TaskRow } from "@/modules/calendar/components/Tasks/TaskRow"
import { renderWithProviders } from "@/test/render"
import { AccountPlaces } from "../testing/AccountPlaces"
import { dialog, open, openSheet, press } from "../testing/accountTests"
import { makeAccount } from "../testing/fakeAccount"

const refusedFor = (
  reason: RefusedItem["refused"][number]["reason"],
  name: string = reason,
): RefusedItem => ({
  kind: "task",
  record: name,
  name,
  refused: [{ field: null, reason }],
})
const stateOf = (refused: readonly RefusedItem[]) => ({
  state: { ...STATES.itemsRefused, refused: refused.length },
  refused,
})

describe("the items that the account refused", () => {
  it("says of each one what helps", async () => {
    open(
      stateOf([
        refusedFor("too_long"),
        refusedFor("account_full"),
        refusedFor("too_many_calendars"),
        refusedFor("invalid"),
      ]),
    )
    const sheet = await openSheet()
    await waitFor(() =>
      expect(sheet).toHaveTextContent("4 éléments ne sont pas synchronisés."),
    )
    await press("Voir")
    const list = await dialog(/ne sont pas synchronisés/)
    const texts = within(list)
      .getAllByRole("listitem")
      .map((item) => item.textContent)
    expect(texts).toEqual([
      expect.stringMatching(/^too_longTrop long pour être synchronisé\./),
      expect.stringMatching(/^account_fullVotre compte est plein\./),
      expect.stringMatching(/^too_many_calendars.*déjà 30 calendriers\./),
      "invalidNon synchronisé. Modifiez-le pour réessayer.",
    ])
  })

  it("still says that they are too long when all of them are", async () => {
    open(stateOf([refusedFor("too_long")]))
    await waitFor(async () =>
      expect(await openSheet()).toHaveTextContent(
        "1 élément est trop long pour être synchronisé.",
      ),
    )
  })

  it("says it on a task of the list, and on no other", async () => {
    const account = makeAccount(stateOf([refusedFor("too_long", "long")]))
    const row = (id: string) => (
      <TaskRow
        task={
          { id, text: id, done: false, position: "V", owner: null } as never
        }
        editing={{ edited: [] } as never}
        place="page"
        onRemoved={vi.fn()}
      />
    )
    renderWithProviders(
      <AccountPlaces account={account}>
        <ul>
          {row("long")}
          {row("short")}
        </ul>
      </AccountPlaces>,
    )
    const [long, short] = await screen.findAllByRole("listitem")
    await waitFor(() =>
      expect(long).toHaveTextContent("Trop long pour être synchronisé."),
    )
    expect(short).not.toHaveTextContent("Trop long")
  })
})
