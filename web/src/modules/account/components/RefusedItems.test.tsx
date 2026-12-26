import { screen, waitFor, within } from "@testing-library/react"
import type { RefusedItem } from "@timecalendar/client-core/sync"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { describe, expect, it, vi } from "vitest"
import { TaskRow } from "@/modules/calendar/components/Tasks/TaskRow"
import type { StoredEvents } from "@/modules/calendar/business/eventDates"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
} from "@/modules/calendar/testing/weeklySeries"
import { renderWithProviders } from "@/test/render"
import { AccountPlaces } from "../testing/AccountPlaces"
import { dialog, open, openSheet, press } from "../testing/accountTests"
import { makeAccount } from "../testing/fakeAccount"
import { openStoredSeries } from "../testing/unsentItems"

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

  describe("a date of an event, once the account is full", () => {
    const DAY = "2026-11-05"
    const FULL = "Votre compte est plein. Supprimez d’autres éléments, puis "
    // Nothing here sends its mark again, and another device can show other days.
    const ELSEWHERE =
      "Votre compte est plein. Cette date peut rester sur vos autres appareils."
    // Another change of it sends its event again, never its mark.
    const NOWHERE =
      "Votre compte est plein. Cette date peut rester différente sur vos autres appareils."
    const HERE = `${FULL}modifiez celui-ci pour réessayer.`

    it.each<[string, Partial<StoredEvents>, string, string]>([
      [
        "deleted",
        { rows: [BASKET], marks: [hideDate(DAY)] },
        "Basket · Date supprimée : jeu. 5 nov. 2026",
        ELSEWHERE,
      ],
      [
        "deleted, with a rule of a later version",
        {
          rows: [{ ...BASKET, repeat: { pattern: "laterPattern" } }],
          marks: [hideDate(DAY)],
        },
        "Date d’un événement",
        ELSEWHERE,
      ],
      [
        "of an event that is gone",
        { marks: [hideDate(DAY)] },
        "Date d’un événement",
        ELSEWHERE,
      ],
      [
        "changed",
        {
          rows: [
            BASKET,
            { ...ON_FRIDAY, partOf: { event: BASKET.id, day: DAY } },
          ],
          marks: [hideDate(DAY)],
        },
        "Basket · Date modifiée : jeu. 5 nov. 2026",
        NOWHERE,
      ],
      [
        // It shows again, and a change of it sends the mark.
        "back",
        { rows: [BASKET], marks: [{ ...hideDate(DAY), hidden: false }] },
        "Date d’un événement",
        HERE,
      ],
    ])("says what to do about one %s", async (_, stored, name, text) => {
      const close = await openStoredSeries(stored)
      const mark = {
        ...refusedFor("account_full"),
        kind: "dateMark",
        record: getDerivedId("dateMark", BASKET.id, DAY),
        name: "",
      }
      open(stateOf([mark]))
      await openSheet()
      await press("Voir")
      const list = await dialog(/n’est pas synchronisé/)
      expect(within(list).getByRole("listitem").textContent).toBe(
        `${name}${text}`,
      )
      await close()
    })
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
