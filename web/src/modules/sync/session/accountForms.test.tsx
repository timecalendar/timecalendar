import "fake-indexeddb/auto"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { usePersonalEventForm } from "../../calendar/business/usePersonalEventForm"
import { PersonalEventEditor } from "../../calendar/components/PersonalEvents/PersonalEventEditor"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../../calendar/store/calendarStore"
import { engine } from "../engine"
import { JOINED } from "../testing/memory"
import { installBrowserLocks } from "../testing/browserLocks"
import { queueEdit } from "../testing/queueEdit"
import { openAccount, useAccountSession } from "./accountSession"

const events = () => useWorkspaceStore.getState().personalEvents

function Page({ eventId }: { eventId: string }) {
  const { form, openEdit, close } = usePersonalEventForm()
  return (
    <>
      <button onClick={() => openEdit(eventId)}>edit</button>
      {form && (
        <PersonalEventEditor form={form} onClose={close} onPlaced={vi.fn()} />
      )}
    </>
  )
}

afterEach(closeWorkspace)

it("keeps what is typed in the form of an event when the account sends another version", async () => {
  installBrowserLocks()
  engine.queueEdit = queueEdit
  await openWorkspace()
  await openAccount({ keep: true, person: "student" })
  const storage = useAccountSession.getState().account!.storage
  const event = await workspaceActions.addPersonalEvent({
    title: "Dentiste",
    color: "#E91E63",
    time: {
      startsAt: new Date("2026-12-14T08:30:00.000Z"),
      endsAt: new Date("2026-12-14T09:00:00.000Z"),
    },
    location: "Centre-ville",
    description: null,
  })
  const before = await storage.read([])
  await storage.apply([{ do: "remember", memory: JOINED }], before.revision)

  renderWithProviders(<Page eventId={event!.value} />)
  await userEvent.click(screen.getByRole("button", { name: "edit" }))
  const title = await screen.findByLabelText("Titre")
  fireEvent.change(title, { target: { value: "Orthodontiste" } })

  const { revision } = await storage.read([])
  await act(async () => {
    await storage.apply(
      [
        {
          do: "put",
          kind: "personalEvent",
          record: event!.value,
          fields: { title: "Médecin", location: "Hôpital" },
        },
      ],
      revision,
    )
    await vi.waitFor(() =>
      expect(events()).toMatchObject([{ title: "Médecin" }]),
    )
  })
  expect(title).toHaveValue("Orthodontiste")

  await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }))
  await waitFor(() =>
    expect(events()).toMatchObject([
      { title: "Orthodontiste", location: "Hôpital" },
    ]),
  )
  // Only what was typed is sent: the place stays as the account has it.
  expect((await storage.read([])).queue).toMatchObject([
    { record: event!.value, action: "set", fields: ["title"] },
  ])
})
