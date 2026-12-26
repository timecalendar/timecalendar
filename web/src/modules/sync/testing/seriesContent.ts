import type { SeriesContent } from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { seriesContentOf } from "../../calendar/store/seriesEdits"
import type { WorkspaceTransaction } from "../../calendar/store/workspaceWriter"
import type { openServer } from "./oneServer"

type Browser = Awaited<ReturnType<ReturnType<typeof openServer>["openBrowser"]>>

const MARKS = { yes: "forced", no: "dismissed" } as const

/** Another version wrote these events, marks and tasks, with all that it knows. */
export const storeContent =
  ({ events, marks, tasks }: SeriesContent) =>
  async (tx: WorkspaceTransaction) => {
    for (const { time, exam, ...event } of events)
      await tx.add("personalEvents", {
        ...event,
        ...(exam === undefined ? {} : { exam: exam && MARKS[exam] }),
        time: {
          start: time.startsAt.toISOString(),
          end: time.endsAt.toISOString(),
        },
      })
    for (const mark of marks) {
      const { event, day } = mark.date
      await tx.add("dateMarks", {
        ...mark,
        id: getDerivedId("dateMark", event, day),
      })
    }
    for (const { owner, ...task } of tasks)
      if ("personalEvent" in owner)
        await tx.add("tasks", { ...task, owner: owner.personalEvent })
  }

export const readRows = async (tx: WorkspaceTransaction) =>
  seriesContentOf({
    personalEvents: await tx.all("personalEvents"),
    dateMarks: await tx.all("dateMarks"),
    tasks: await tx.all("tasks"),
  })

export const readContent = async ({ write }: Browser) =>
  (await write(readRows)).value
