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

/** An item of this browser that the account does not have, as it is read. */
export type UnsentItem = {
  id: string
  /** One that this version may not know. */
  kind: string
  name: string
  text: string
}

type Workspace = Pick<
  WorkspaceStore,
  "calendars" | "subjects" | "classMarks" | "personalEvents" | "tasks"
>
type Read = Pick<UnsentItem, "name" | "text">

const lines = (...texts: (string | null | undefined)[]) =>
  texts.filter(Boolean).join("\n")

/** A removed date has no text to copy: it is only counted. */
type ReadKind = Exclude<KindName, "dateMark">

const READERS: Record<
  ReadKind,
  (
    workspace: Workspace,
    record: string,
    repeatWords: RepeatWords,
  ) => Read | undefined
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
  personalEvent: ({ personalEvents }, record, repeatWords) => {
    const event = personalEvents.find(({ id }) => id === record)
    return (
      event && {
        name: event.title,
        text: lines(
          formatClassDate(event.time),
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
}

/** What is not read here has nothing to copy. */
export const isRead = (kind: string): kind is ReadKind =>
  Object.hasOwn(READERS, kind)

/** The workspace has it no more: the offer itself holds an event or a task. */
export const readOffer = (
  { name, fields, tasks }: NamedOffer,
  repeatWords: RepeatWords,
): Read => {
  const { time, repeat, location, description } = fields as Partial<
    FieldsByKind["personalEvent"]
  >
  return {
    name,
    text: lines(
      time && formatClassDate({ start: time.startsAt, end: time.endsAt }),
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
  repeatWords: RepeatWords,
): UnsentItem[] => {
  const items = [
    ...[...waiting, ...refused].flatMap(({ kind, record }) => {
      const read = isRead(kind) && READERS[kind](workspace, record, repeatWords)
      return read ? [{ id: `${kind} ${record}`, kind, ...read }] : []
    }),
    ...offered.map((offer) => ({
      id: `${offer.kind} ${offer.record}`,
      kind: offer.kind,
      ...readOffer(offer, repeatWords),
    })),
  ]
  return [...new Map(items.map((item) => [item.id, item])).values()]
}

export const toCopy = (items: readonly UnsentItem[]) =>
  items.map(({ name, text }) => lines(name, text)).join("\n\n")
