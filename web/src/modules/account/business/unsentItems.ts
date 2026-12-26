import type { SubjectKey } from "@timecalendar/client-core/subjects"
import {
  type FieldsByKind,
  getSubjectRecordId,
  type KindName,
  type NamedOffer,
  type SignOutList,
} from "@timecalendar/client-core/sync"
import { formatClassDate } from "@/modules/calendar/business/dateHelpers"
import type { RepeatWords } from "@/modules/calendar/business/useRepeatWords"
import type { WorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { markLabel, openMarks } from "./markedDates"

/** An item of this browser that the account does not have, as it is read. */
export type UnsentItem = {
  id: string
  /** What it is. Null for a kind that this version does not know. */
  label: Label | null
  /** Empty for a date whose event is gone. */
  name: string
  text: string
}

type DateLabel = ReturnType<typeof markLabel>
type Label = Exclude<KindName, "dateMark"> | DateLabel

type Workspace = Pick<
  WorkspaceStore,
  | "calendars"
  | "subjects"
  | "classMarks"
  | "personalEvents"
  | "tasks"
  | "dateMarks"
>
/** What the readers share: the dates of the series are opened once for a whole list. */
type Context = {
  repeatWords: RepeatWords
  language: string
  readMark: ReturnType<typeof openMarks>
}
type Read = Pick<UnsentItem, "name" | "text"> & { label?: DateLabel }

const lines = (...texts: (string | null | undefined)[]) =>
  texts.filter(Boolean).join("\n")

const READERS: Record<
  KindName,
  (workspace: Workspace, record: string, context: Context) => Read | undefined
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
  classMark: ({ classMarks }, record, { language }) => {
    const marked = classMarks.find(({ key }) => key === record)?.class
    return (
      marked && {
        name: marked.title,
        text: formatClassDate(marked, language),
      }
    )
  },
  personalEvent: ({ personalEvents }, record, { repeatWords, language }) => {
    const event = personalEvents.find(({ id }) => id === record)
    return (
      event && {
        name: event.title,
        text: lines(
          formatClassDate(event.time, language),
          repeatWords(event.repeat),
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
  dateMark: ({ dateMarks }, record, { readMark, language }) => {
    const mark = dateMarks.find(({ id }) => id === record)
    // A date that is back is only counted: it shows like the others.
    if (!mark?.hidden) return undefined
    const { event, date, isReplaced } = readMark(mark.date)
    return {
      label: markLabel({ isReplaced }),
      name: event?.row.title ?? "",
      text: date
        ? formatClassDate(
            {
              start: date.startsAt.toISOString(),
              end: date.endsAt.toISOString(),
            },
            language,
          )
        : "",
    }
  },
}

const isRead = (kind: string): kind is KindName => Object.hasOwn(READERS, kind)

const labelOf = (kind: string) =>
  isRead(kind) && kind !== "dateMark" ? kind : null

/** The workspace has it no more: the offer itself holds an event or a task. */
export const readOffer = (
  { name, fields, tasks }: NamedOffer,
  { repeatWords, language }: Omit<Context, "readMark">,
): Read => {
  const { time, repeat, location, description } = fields as Partial<
    FieldsByKind["personalEvent"]
  >
  return {
    name,
    text: lines(
      time &&
        formatClassDate({ start: time.startsAt, end: time.endsAt }, language),
      repeatWords(repeat),
      location,
      description,
      ...tasks.map((task) => task.fields.text as string | undefined),
    ),
  }
}

/**
 * What would be lost, so that the student can copy it. An item that was deleted
 * here has nothing left to copy, unless its texts are still offered.
 */
export const readUnsentItems = (
  workspace: Workspace,
  { waiting, refused, offered }: SignOutList,
  words: Omit<Context, "readMark">,
): UnsentItem[] => {
  const context = { ...words, readMark: openMarks(workspace.personalEvents) }
  const items = [
    ...[...waiting, ...refused].flatMap(({ kind, record }) => {
      const read = isRead(kind) && READERS[kind](workspace, record, context)
      return read
        ? [{ id: `${kind} ${record}`, label: labelOf(kind), ...read }]
        : []
    }),
    ...offered.map((offer) => ({
      id: `${offer.kind} ${offer.record}`,
      label: labelOf(offer.kind),
      ...readOffer(offer, words),
    })),
  ]
  return [...new Map(items.map((item) => [item.id, item])).values()]
}

/** The student typed nothing on a date that is removed or changed. */
export const toCopy = (items: readonly UnsentItem[]) =>
  items
    .filter(({ label }) => label !== "removedDate" && label !== "changedDate")
    .map(({ name, text }) => lines(name, text))
    .join("\n\n")
