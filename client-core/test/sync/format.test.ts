import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { type FieldsByKind, KINDS } from "@timecalendar/client-core/sync"
import { SYNC_FORMAT } from "@timecalendar/client-core/sync/format"
import { expect, it } from "vitest"

// What each format knows. The runtime version of the phone app carries the number, and
// nothing else keeps an older version away from fields that it would not understand.
//
// The types are written here a second time, whole, so that they do not follow a change
// in `src`. A format that is on main is never edited: phones have it for years. The next
// one is the one before and something more:
//
//     type Format2 = Format1 & {
//       personalEvent: { repeat: { every: "week" } | null }
//     }

type Exam = "yes" | "no"

type ClassCopy = {
  uid: string
  title: string
  titleKey: SubjectKey
  start: string
  end: string | null
  location: string | null
  calendarId: string | null
  hadTwin: boolean
}

type Format1 = {
  calendar: { name: string; visible: boolean; color: string | null }
  subject: {
    rawTitle: string
    title: string | null
    color: string | null
    emoji: string | null
    note: string | null
    exam: Exam | null
    hidden: boolean | null
  }
  classMark: {
    class: ClassCopy
    hidden: boolean | null
    exam: Exam | null
  }
  personalEvent: {
    title: string
    color: string
    time: { readonly startsAt: string; readonly endsAt: string }
    location: string | null
    description: string | null
    exam: Exam | null
  }
  task: {
    owner:
      | { readonly class: ClassCopy }
      | { readonly personalEvent: string }
      | { readonly classId: string }
    text: string
    done: boolean
    position: string
  }
}

/** The types of each format, by its number. */
type Formats = { 1: Format1 }

type KindOfFormat = {
  fields: readonly string[]
  /** What a creation needs. */
  required: readonly string[]
}

const FORMATS: Readonly<
  Record<number, Readonly<Record<string, KindOfFormat>>>
> = {
  1: {
    calendar: {
      fields: ["name", "visible", "color"],
      required: ["name", "visible"],
    },
    subject: {
      fields: ["rawTitle", "title", "color", "emoji", "note", "exam", "hidden"],
      required: ["rawTitle"],
    },
    classMark: { fields: ["class", "hidden", "exam"], required: [] },
    personalEvent: {
      fields: ["title", "color", "time", "location", "description", "exam"],
      required: ["title", "color", "time"],
    },
    task: {
      fields: ["owner", "text", "done", "position"],
      required: ["owner", "text"],
    },
  },
}

const WHAT_TO_DO = `The kinds and fields of the sync are not those of format ${SYNC_FORMAT}.
A field that exists never changes: not its type, its parts, its words, whether it can be
emptied, or whether a creation needs it. Another shape is a new optional field, or a new kind.
A new field or kind goes out in this order:
1. The server that knows it, alone, and in production before the rest. Its test
   sync-limits.test.ts wants the list of client-core: let the server know more there.
2. One pull request with the field in client-core, 1 more in SYNC_FORMAT
   (src/sync/format/index.ts), the new list and types here under the new number,
   and the migration of the phone. Never correct a format that is on main: phones may
   have it.
3. A new store build: the new number is a new runtime version (mobile/RELEASES.md).`

it("has another number for another list of kinds and fields", () => {
  const known = Object.fromEntries(
    Object.entries(KINDS).map(([kind, { fields, required }]) => [
      kind,
      { fields, required },
    ]),
  )
  expect(known, WHAT_TO_DO).toEqual(FORMATS[SYNC_FORMAT])
  const last = Math.max(...Object.keys(FORMATS).map(Number))
  expect(last, WHAT_TO_DO).toBe(SYNC_FORMAT)
})

it("only adds to the format before, and nothing that a creation needs", () => {
  for (let format = 2; format <= SYNC_FORMAT; format += 1)
    for (const [kind, before] of Object.entries(FORMATS[format - 1] ?? {})) {
      const after = FORMATS[format]?.[kind]
      expect(after?.fields, WHAT_TO_DO).toEqual(
        expect.arrayContaining([...before.fields]),
      )
      expect(after?.required, WHAT_TO_DO).toEqual(before.required)
    }
})

type IsSame<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false

/** The names, as "kind.field", of the fields whose type is not the same in both. */
type Changed<A, B> = {
  [K in keyof A | keyof B]: K extends keyof A & keyof B
    ? {
        [F in keyof A[K] | keyof B[K]]: F extends keyof A[K] & keyof B[K]
          ? IsSame<A[K][F], B[K][F]> extends true
            ? never
            : `${K & string}.${F & string}`
          : `${K & string}.${F & string}`
      }[keyof A[K] | keyof B[K]]
    : K
}[keyof A | keyof B]

/** An error here, from the typecheck, names what is not as in `Formats`: see WHAT_TO_DO. */
const changed: Record<
  Changed<Formats[typeof SYNC_FORMAT], FieldsByKind>,
  "changed"
> = {}

it("keeps the type of each field, which only the typecheck compares", () => {
  expect(changed).toEqual({})
})
