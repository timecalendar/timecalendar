import { describe, expect, it } from "vitest"
import type { Fields, QueueRow } from "../../../src/sync/contract"
import { mergeCalendar } from "../../../src/sync/engine/calendars"
import { getDerivedId } from "../../../src/sync/engine/derivedIds"
import { Draft } from "../../../src/sync/engine/draft"

const [COPY, KEPT] = ["copy", "kept"]
const [EARLIER, LATER] = [
  "2026-10-01T08:00:00.000Z",
  "2026-10-01T09:00:00.000Z",
]

const row = (
  record: string,
  id: string,
  fields: readonly string[],
  more: Partial<QueueRow> = {},
): QueueRow => ({
  kind: "calendar",
  record,
  id,
  action: "set",
  fields,
  at: LATER,
  seen: 7,
  replaces: [],
  accepted: null,
  refused: [],
  ...more,
})
const calendar = (record: string, fields: Fields) => ({
  kind: "calendar",
  record,
  fields,
})

/** The account merges the calendar COPY of this device into KEPT. */
function merge(copy: Fields, kept: Fields, queue: readonly QueueRow[]) {
  const draft = new Draft({
    records: [calendar(COPY, copy), calendar(KEPT, kept)],
    queue,
    offers: [],
  })
  mergeCalendar({ draft, newId: () => "new", comes: new Set() }, COPY, KEPT)
  return {
    queue: draft.queue,
    fields: draft.record({ kind: "calendar", record: KEPT })?.fields,
  }
}
const movedId = (id: string) => getDerivedId("moved", id, KEPT)

describe("a page that merges a calendar", () => {
  it("names all that the moved edit replaced on both calendars", () => {
    const creation = { action: "create", accepted: 3 } as const
    const { queue } = merge({ name: "Later" }, { name: "Earlier" }, [
      row(COPY, "creation", ["name", "visible"], creation),
      row(KEPT, "there", ["name"], { at: EARLIER, replaces: ["sent"] }),
      row(COPY, "here", ["name"], { replaces: ["former"] }),
    ])
    expect(queue).toEqual([
      row(KEPT, movedId("here"), ["name"], {
        replaces: ["creation", "sent", "there", "former"],
      }),
    ])
  })

  const refused = [{ field: "color", reason: "invalid" }] as const

  it("keeps a valid edit over a later one that was refused", () => {
    const valid = row(KEPT, "there", ["color"], { at: EARLIER })
    const { queue, fields } = merge({ color: "red" }, { color: "#112233" }, [
      valid,
      row(COPY, "here", ["color"], { refused }),
    ])
    expect(queue).toEqual([valid])
    expect(fields).toEqual({ color: "#112233" })
  })

  it("replaces a refused edit by an earlier valid one", () => {
    const { queue, fields } = merge({ color: "#112233" }, { color: "red" }, [
      row(KEPT, "there", ["color"], { refused }),
      row(COPY, "here", ["color"], { at: EARLIER }),
    ])
    expect(queue).toMatchObject([{ id: movedId("here"), refused: [] }])
    expect(fields).toEqual({ color: "#112233" })
  })

  it("fills with a repair only what is missing, and says it saw nothing", () => {
    const { queue, fields } = merge(
      { name: "Copy", color: "#112233" },
      { name: "Kept" },
      [row(COPY, "repair", ["name", "color"], { at: null })],
    )
    expect(queue).toEqual([
      row(KEPT, movedId("repair color"), ["color"], { at: null, seen: 0 }),
    ])
    expect(fields).toEqual({ name: "Kept", color: "#112233" })
  })

  it("says of a repair that it replaces nothing", () => {
    const creation = { action: "create", accepted: 3 } as const
    const { queue } = merge({ color: "#112233" }, {}, [
      row(COPY, "creation", ["name"], creation),
      row(COPY, "repair", ["color"], { at: null, replaces: ["former"] }),
    ])
    expect(queue).toEqual([
      row(KEPT, movedId("repair"), ["color"], { at: null, seen: 0 }),
    ])
  })

  it("names no edit that came after the one that moves", () => {
    const { queue } = merge({ color: "#112233" }, { color: "red" }, [
      row(KEPT, "there", ["color"], { refused, replaces: ["accepted"] }),
      row(COPY, "here", ["color"], { at: EARLIER, replaces: ["former"] }),
    ])
    expect(queue).toEqual([
      row(KEPT, movedId("here"), ["color"], {
        at: EARLIER,
        replaces: ["former"],
      }),
    ])
  })

  it("takes the field of an edit out of a waiting repair", () => {
    const { queue } = merge({ name: "Copy" }, { name: "Kept" }, [
      row(KEPT, "repair", ["name", "color"], { at: null }),
      row(KEPT, "alone", ["name"], { at: null }),
      row(COPY, "here", ["name"]),
    ])
    expect(queue).toEqual([
      row(KEPT, "repair", ["color"], { at: null }),
      row(KEPT, movedId("here"), ["name"]),
    ])
  })

  it("fills with a repair no field that an edit waits for", () => {
    const edit = row(KEPT, "there", ["color"], { accepted: 3 })
    const repair = row(COPY, "repair", ["color"], { at: null })
    expect(merge({ color: "#112233" }, {}, [edit, repair]).queue).toEqual([
      edit,
    ])
  })
})
