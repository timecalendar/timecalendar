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
Add 1 to SYNC_FORMAT (src/sync/format/index.ts), then add the new list here under the new
number. Never correct the list of a format that is on main: phones may have it. The new
number is a new runtime version, so it needs a new store build (mobile/RELEASES.md).`

it("has another number for another list of kinds and fields", () => {
  const known = Object.fromEntries(
    Object.entries(KINDS).map(([kind, { fields }]) => [kind, fields]),
  )
  expect(known, WHAT_TO_DO).toEqual(FORMATS[SYNC_FORMAT])
  const last = Math.max(...Object.keys(FORMATS).map(Number))
  expect(last, WHAT_TO_DO).toBe(SYNC_FORMAT)
})
