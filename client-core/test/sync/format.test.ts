import { KINDS } from "@timecalendar/client-core/sync"
import { SYNC_FORMAT } from "@timecalendar/client-core/sync/format"
import { expect, it } from "vitest"

// What each format knows. The runtime version of the phone app carries the number, and
// nothing else keeps an older version away from fields that it would not understand.

const FORMATS: Readonly<
  Record<number, Readonly<Record<string, readonly string[]>>>
> = {
  1: {
    calendar: ["name", "visible", "color"],
    subject: ["rawTitle", "title", "color", "emoji", "note", "exam", "hidden"],
    classMark: ["class", "hidden", "exam"],
    personalEvent: [
      "title",
      "color",
      "time",
      "location",
      "description",
      "exam",
    ],
    task: ["owner", "text", "done", "position"],
  },
}

const WHAT_TO_DO = `The kinds and fields of the sync are not those of format ${SYNC_FORMAT}.
A new field or kind goes out in this order:
1. The server that knows it, alone, and in production before the rest. Its test
   sync-limits.test.ts wants the list of client-core: let the server know more there.
2. One pull request with the field in client-core, 1 more in SYNC_FORMAT
   (src/sync/format/index.ts), the new list here under the new number, and the migration
   of the phone. Never correct the list of a format that is on main: phones may have it.
3. A new store build: the new number is a new runtime version (mobile/RELEASES.md).`

it("has another number for another list of kinds and fields", () => {
  const known = Object.fromEntries(
    Object.entries(KINDS).map(([kind, { fields }]) => [kind, fields]),
  )
  expect(known, WHAT_TO_DO).toEqual(FORMATS[SYNC_FORMAT])
  const last = Math.max(...Object.keys(FORMATS).map(Number))
  expect(last, WHAT_TO_DO).toBe(SYNC_FORMAT)
})
