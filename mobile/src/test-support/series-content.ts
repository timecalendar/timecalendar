import type { SeriesContent } from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"

import { dateToIso, db, personalEvents, writeDeviceData } from "@/db"
import { withMarks } from "@/features/personal-events/data"
import { seriesContentOf } from "@/features/personal-events/data/series-edits"

// Series in the real database, as the shared rules read them.

const EXAMS = { yes: "forced", no: "dismissed" } as const

/** An account sent these events, marks and tasks: nothing of them waits to be sent. */
export function storeContent({ events, marks, tasks }: SeriesContent): void {
  writeDeviceData([
    ...events.map(({ id, time, exam, repeat, partOf, ...texts }) => ({
      do: "create" as const,
      kind: "personalEvent" as const,
      record: id,
      fields: {
        ...texts,
        time: {
          startsAt: dateToIso(time.startsAt),
          endsAt: dateToIso(time.endsAt),
        },
        ...(exam !== undefined && { exam: exam && EXAMS[exam] }),
        repeat: repeat as null,
        partOf: partOf as null,
      },
    })),
    ...marks.map(({ date, hidden }) => ({
      do: "change" as const,
      kind: "dateMark" as const,
      record: getDerivedId("dateMark", date.event, date.day),
      fields: { date, hidden },
    })),
    ...tasks.map(({ id, ...fields }) => ({
      do: "create" as const,
      kind: "task" as const,
      record: id,
      fields,
    })),
  ])
}

/** Every event of the student, with its marks and its tasks. */
export const readContent = (): SeriesContent =>
  db.transaction((tx) =>
    seriesContentOf(tx, withMarks(tx.select().from(personalEvents).all(), tx)),
  )
