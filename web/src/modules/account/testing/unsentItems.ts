import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { NOT_IN_ACCOUNT } from "@timecalendar/client-core/sync/testing"
import type { StoredEvents } from "@/modules/calendar/business/eventDates"
import {
  closeWorkspace,
  openWorkspace,
} from "@/modules/calendar/store/calendarStore"
import { createMemoryBackend } from "@/modules/calendar/store/workspaceBackend"
import type { WorkspaceRows } from "@/modules/calendar/store/workspaceRows"
import { storeSeries } from "@/modules/calendar/testing/weeklySeries"

const [subject, task] = NOT_IN_ACCOUNT.waiting
const [event] = NOT_IN_ACCOUNT.refused

const TASK: WorkspaceRows["tasks"] = {
  id: task!.record,
  owner: event!.record,
  text: "Apporter la carte Vitale",
  done: false,
  position: "V",
}

/** A browser that holds a series, with its changed and removed dates. */
export async function openStoredSeries(stored: Partial<StoredEvents>) {
  const backend = createMemoryBackend()
  await storeSeries(backend, stored)
  await closeWorkspace()
  await openWorkspace(() => Promise.resolve(backend))
  return closeWorkspace
}

/** The items of `NOT_IN_ACCOUNT`, in a browser that can show their texts. */
export async function openUnsentItems() {
  const backend = createMemoryBackend()
  await backend.transaction(async (tables) => {
    await tables.save(
      new Map([
        [
          "subjects",
          new Map([
            [
              subject!.record,
              {
                key: subject!.record as SubjectKey,
                rawTitle: "Anglais",
                note: "Oral le 12 mai, salle B204",
              },
            ],
          ]),
        ],
      ]),
    )
    await tables.save(new Map([["tasks", new Map([[TASK.id, TASK]])]]))
    await tables.save(
      new Map([
        [
          "personalEvents",
          new Map([
            [
              event!.record,
              {
                id: event!.record,
                title: "Dentiste",
                color: "#009688",
                time: {
                  start: "2026-03-20T13:00:00.000Z",
                  end: "2026-03-20T13:30:00.000Z",
                },
                location: "12 rue des Lilas",
                description: "Demander le devis",
              },
            ],
          ]),
        ],
      ]),
    )
  })
  await closeWorkspace()
  await openWorkspace(() => Promise.resolve(backend))
  return closeWorkspace
}
