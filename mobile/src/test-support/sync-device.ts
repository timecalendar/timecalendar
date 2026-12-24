import type {
  LocalRecord,
  QueueRow,
  Snapshot,
} from "@timecalendar/client-core/sync"

import {
  asc,
  db,
  offeredTexts,
  syncQueue,
  syncState,
  syncUnknown,
  userCalendars,
} from "@/db"
import { KIND_TABLES, readFields, type RecordKind } from "@/db/record-kinds"

// What the engine reads of this phone, for the tests of what it writes there.

const EXAM: Record<string, string> = { forced: "yes", dismissed: "no" }

const toAccount = (value: unknown): unknown => {
  if (typeof value === "string") return EXAM[value] ?? value
  if (value === null || typeof value !== "object") return value
  const time = value as { startsAt?: string; endsAt?: string }
  return time.startsAt && time.endsAt
    ? {
        startsAt: time.startsAt.replace(".000Z", "Z"),
        endsAt: time.endsAt.replace(".000Z", "Z"),
      }
    : value
}

function readRecords(): LocalRecord[] {
  const unknown = new Map(
    db
      .select()
      .from(syncUnknown)
      .all()
      .map((row) => [`${row.kind} ${row.record}`, row]),
  )
  const events = new Set(
    db
      .select()
      .from(KIND_TABLES.personalEvent.table)
      .all()
      .map((row) => (row as { uid: string }).uid.trim()),
  )
  const records: LocalRecord[] = []
  for (const kind of Object.keys(KIND_TABLES) as RecordKind[]) {
    const { table, idColumn } = KIND_TABLES[kind]
    for (const row of db.select().from(table).all() as Record<
      string,
      unknown
    >[]) {
      const id = String(row[idColumn])
      // An id imported with blanks around it names the same event.
      const record = kind === "personalEvent" ? id.trim() : id
      const fields = readFields(kind, row, (uid) => events.has(uid))
      const others = unknown.get(`${kind} ${record}`)
      const server = row as typeof userCalendars.$inferSelect
      records.push({
        kind,
        record,
        fields: {
          ...Object.fromEntries(
            Object.entries(fields).map(([name, value]) => [
              name,
              name === "exam" || name === "time" ? toAccount(value) : value,
            ]),
          ),
          ...(others && JSON.parse(others.fields)),
        },
        ...(kind === "calendar" && {
          calendar: server.unavailableSince
            ? null
            : {
                id: server.id,
                token: server.token,
                name: server.serverName ?? server.name,
                schoolName: server.schoolName,
                schoolId: server.schoolId,
                lastUpdatedAt: server.lastUpdatedAt,
                createdAt: server.createdAt,
              },
        }),
      } as LocalRecord)
    }
  }
  for (const { kind, record, fields, whole } of unknown.values())
    if (whole) records.push({ kind, record, fields: JSON.parse(fields) })
  return records
}

export function readDevice(): Snapshot {
  const state = db.select().from(syncState).get()
  return {
    revision: 0,
    memory: state?.memory ? JSON.parse(state.memory) : null,
    download: state?.download ? JSON.parse(state.download) : null,
    setAside: state?.setAsideAt ? { savedAt: state.setAsideAt } : null,
    records: readRecords(),
    offers: db
      .select()
      .from(offeredTexts)
      .all()
      .map((row) => ({
        ...row,
        fields: JSON.parse(row.fields),
        tasks: JSON.parse(row.tasks),
      })),
    queue: db
      .select()
      .from(syncQueue)
      .orderBy(asc(syncQueue.sequence))
      .all()
      .map(
        ({ sequence: _, changeId, ...row }) =>
          ({
            ...row,
            id: changeId,
            fields: JSON.parse(row.fields),
            replaces: JSON.parse(row.replaces),
            refused: JSON.parse(row.refused),
          }) as QueueRow,
      ),
  }
}
