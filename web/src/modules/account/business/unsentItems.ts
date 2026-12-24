import type { SubjectKey } from "@timecalendar/client-core/subjects"
import {
  getSubjectRecordId,
  isKnownKind,
  type KindName,
  type NotInAccount,
} from "@timecalendar/client-core/sync"
import { formatClassDate } from "@/modules/calendar/business/dateHelpers"
import type { WorkspaceStore } from "@/modules/calendar/store/calendarStore"

/** An item of this browser that the account does not have, as it is read. */
export type UnsentItem = { id: string; name: string; text: string }

type Workspace = Pick<
  WorkspaceStore,
  "calendars" | "subjects" | "classMarks" | "personalEvents" | "tasks"
>
type Read = Omit<UnsentItem, "id">

const lines = (...texts: (string | null | undefined)[]) =>
  texts.filter(Boolean).join("\n")

const READERS: Record<
  KindName,
  (workspace: Workspace, record: string) => Read | undefined
> = {
  calendar: ({ calendars }, record) => {
    const calendar = calendars.find(({ id }) => id === record)
    return calendar && { name: calendar.name, text: "" }
  },
  subject: ({ subjects }, record) => {
    const found = Object.entries(subjects).find(
      ([key]) => getSubjectRecordId(key as SubjectKey) === record,
    )
    if (!found) return undefined
    const [, { customTitle, rawTitle, note }] = found
    return { name: customTitle || rawTitle, text: note ?? "" }
  },
  classMark: ({ classMarks }, record) => {
    const marked = classMarks.find(({ key }) => key === record)?.class
    return marked && { name: marked.title, text: formatClassDate(marked) }
  },
  personalEvent: ({ personalEvents }, record) => {
    const event = personalEvents.find(({ id }) => id === record)
    return (
      event && {
        name: event.title,
        text: lines(
          formatClassDate(event.time),
          event.location,
          event.description,
        ),
      }
    )
  },
  task: ({ tasks }, record) => {
    const task = tasks.find(({ id }) => id === record)
    return task && { name: task.text, text: "" }
  },
}

/**
 * What would be lost, so that the student can copy it. An item that was deleted
 * here has nothing left to copy.
 */
export const readUnsentItems = (
  workspace: Workspace,
  { waiting, refused }: NotInAccount,
): UnsentItem[] => {
  const items = [...waiting, ...refused].flatMap(({ kind, record }) => {
    const read = isKnownKind(kind) && READERS[kind](workspace, record)
    return read ? [{ id: `${kind} ${record}`, ...read }] : []
  })
  return [...new Map(items.map((item) => [item.id, item])).values()]
}

export const toCopy = (items: readonly UnsentItem[]) =>
  items.map(({ name, text }) => lines(name, text)).join("\n\n")
