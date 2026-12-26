import { screen, waitFor, within } from "@testing-library/react"
import type { RefusedItem } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { describe, expect, it, vi } from "vitest"
import { TaskRow } from "@/modules/calendar/components/Tasks/TaskRow"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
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

  it("names a date that the student removed", async () => {
    const mark = { ...refusedFor("account_full"), kind: "dateMark", name: "" }
    open(stateOf([mark]))
    await openSheet()
    await press("Voir")
    const list = await dialog(/n’est pas synchronisé/)
    expect(within(list).getByRole("listitem")).toHaveTextContent(
      /^Date d’un événementVotre compte est plein\./,
    )
  })

  it.each([
    [
      "missing here too",
      "2026-03-12T08:00:00.000Z",
      "Ce calendrier n’est plus disponible",
    ],
    [
      "not missing here",
      undefined,
      "Non synchronisé. Modifiez-le pour réessayer.",
    ],
  ])(
    "says of a calendar that the account did not find, %s",
    async (_, missingAt, text) => {
      const calendar = {
        id: "l3",
        token: "l3-token",
        name: "L3 Info",
        color: "#2F6FED",
        visible: true,
        missingAt,
      }
      const before = useWorkspaceStore.getState()
      useWorkspaceStore.setState({ calendars: [calendar] })
      const item = {
        ...refusedFor("calendar_not_found", "L3 Info"),
        kind: "calendar" as const,
        record: calendar.id,
      }
      open(stateOf([item]))
      await openSheet()
      await press("Voir")
      const list = await dialog(/pas synchronisé/)
      expect(within(list).getByRole("listitem")).toHaveTextContent(
        `L3 Info${text}`,
      )
      useWorkspaceStore.setState(before)
    },
  )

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
