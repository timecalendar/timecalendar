import type { ClassCopy } from "../../classes"
import { sha256Hex, utf8Bytes } from "../../classes/sha256"
import type { DateOf, Repeat } from "../../events"
import { ACCOUNT_LIMITS } from "../../limits"
import type { SubjectKey } from "../../subjects"

export type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [name: string]: Json }

/**
 * The fields of a record, known or not. An absent field was never set, a null
 * one was cleared: the difference decides what may be filled when joining.
 */
export type Fields = { readonly [field: string]: Json }

/** An ISO instant in UTC: "2026-10-04T09:12:31Z", milliseconds allowed. */
export type Instant = string

/** `#RRGGBB`. */
export type Color = string

/** Marked as an exam or as not one. Null is automatic again. */
export type ExamChoice = "yes" | "no"

/** One field, so that an event never ends before it starts. */
export type EventTime = {
  readonly startsAt: Instant
  readonly endsAt: Instant
}

/** The class or the personal event a task belongs to. */
export type TaskOwner =
  | { readonly class: ClassCopy }
  | { readonly personalEvent: string }
  /**
   * A task from before copies existed, whose class was already gone: the id of
   * that class, cleaned as `getIdOnlyMarkKey` does, 1 to 512 bytes. It never
   * finds a class. Attaching the task replaces the whole owner.
   */
  | { readonly classId: string }

/** The value of each field, by kind. Only the fields with `null` can be cleared. */
export type FieldsByKind = {
  /** The student's own name, colour and visibility for a school calendar. */
  calendar: { name: string; visible: boolean; color: Color | null }
  subject: {
    /** The school's own title, whole. The key is found again from it. */
    rawTitle: string
    title: string | null
    color: Color | null
    emoji: string | null
    note: string | null
    exam: ExamChoice | null
    hidden: boolean | null
  }
  classMark: {
    /** Written once. Absent on a mark from before, known by its id only. */
    class: ClassCopy
    hidden: boolean | null
    exam: ExamChoice | null
  }
  personalEvent: {
    title: string
    color: Color
    time: EventTime
    location: string | null
    description: string | null
    exam: ExamChoice | null
    /** The rule of a series. `time` holds its first date. */
    repeat: Repeat | null
    /**
     * With a rule, this series goes on from that date. Without one, this event
     * replaces that date.
     */
    partOf: DateOf | null
  }
  task: {
    owner: TaskOwner
    text: string
    done: boolean
    /** 1 to 128 characters among 0-9A-Za-z, compared byte by byte, then by id. */
    position: string
  }
  /** A date of a series, hidden or shown again. */
  dateMark: {
    /** Written once. */
    date: DateOf
    hidden: boolean
  }
}

export type KindName = keyof FieldsByKind

/** Subjects and marks are emptied, never deleted. */
export type DeletableKind = "calendar" | "personalEvent" | "task"

type KindRules<K extends KindName> = {
  readonly fields: readonly (keyof FieldsByKind[K])[]
  /** Without one of them, the creation is refused as `incomplete`. */
  readonly required: readonly (keyof FieldsByKind[K])[]
  /**
   * What a student would miss. A deletion that had not seen the latest of one
   * of these fields carries the item along as `discarded`. For an event, its
   * own fields and those of its tasks count together.
   */
  readonly offeredBack: readonly (keyof FieldsByKind[K])[]
  readonly deletable: K extends DeletableKind ? true : false
}

export const KINDS: { readonly [K in KindName]: KindRules<K> } = {
  calendar: {
    fields: ["name", "visible", "color"],
    // And `link`, which travels beside the fields.
    required: ["name", "visible"],
    offeredBack: [],
    deletable: true,
  },
  subject: {
    fields: ["rawTitle", "title", "color", "emoji", "note", "exam", "hidden"],
    required: ["rawTitle"],
    offeredBack: [],
    deletable: false,
  },
  classMark: {
    fields: ["class", "hidden", "exam"],
    // `class` too, except for a mark known by its id only.
    required: [],
    offeredBack: [],
    deletable: false,
  },
  personalEvent: {
    fields: [
      "title",
      "color",
      "time",
      "location",
      "description",
      "exam",
      "repeat",
      "partOf",
    ],
    required: ["title", "color", "time"],
    offeredBack: ["title", "time", "location", "description", "repeat"],
    deletable: true,
  },
  task: {
    fields: ["owner", "text", "done", "position"],
    required: ["owner", "text"],
    offeredBack: ["text"],
    deletable: true,
  },
  dateMark: {
    fields: ["date", "hidden"],
    required: ["date", "hidden"],
    offeredBack: [],
    deletable: false,
  },
}

/** False for a kind of a newer version: keep the record, show nothing. */
export const isKnownKind = (kind: string): kind is KindName =>
  Object.hasOwn(KINDS, kind)

const LONG_KEY = "sha256:"

/**
 * The record id of a subject: its key, or a fingerprint of a key longer than
 * 512 bytes. The device finds the key again from `rawTitle`. Null for a blank
 * title, which has no subject.
 */
export function getSubjectRecordId(key: SubjectKey): string | null {
  if (key === "") return null
  return utf8Bytes(key).length <= ACCOUNT_LIMITS.recordIdBytes
    ? key
    : `${LONG_KEY}${sha256Hex(key)}`
}
